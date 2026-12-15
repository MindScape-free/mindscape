import json
from pathlib import Path
from uuid import uuid4
import aiosqlite
from fastapi import HTTPException
from .models import AgentConfig, Mapping

class Registry:
    def __init__(self, path: Path):
        self.path = path

    async def connect(self):
        db = await aiosqlite.connect(self.path)
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA foreign_keys=ON")
        await db.execute("PRAGMA busy_timeout=5000")
        return db

    async def init(self):
        db = await self.connect()
        try:
            await db.execute("PRAGMA journal_mode=WAL")
            await db.executescript((Path(__file__).resolve().parents[1]/"migrations/001_registry.sql").read_text())
            async with db.execute("PRAGMA table_info(sessions)") as cursor:
                columns = {row["name"] for row in await cursor.fetchall()}
            if "last_active" not in columns:
                await db.execute("ALTER TABLE sessions ADD COLUMN last_active TEXT")
                await db.execute("UPDATE sessions SET last_active=created_at")
            await db.execute("CREATE INDEX IF NOT EXISTS sessions_last_active ON sessions(last_active)")
            await db.commit()
        finally:
            await db.close()

    async def query(self, sql, args=()):
        db = await self.connect()
        try:
            async with db.execute(sql, args) as cursor:
                return [dict(row) for row in await cursor.fetchall()]
        finally:
            await db.close()

    async def mutate(self, sql, args, actor, action, object_id):
        db = await self.connect()
        try:
            async with db.execute(sql, args) as cursor:
                changed = cursor.rowcount
            if not changed:
                raise HTTPException(404, "Not found")
            await db.execute("INSERT INTO audit(actor,action,object_id) VALUES(?,?,?)", (actor,action,object_id))
            await db.commit()
        except aiosqlite.IntegrityError:
            await db.rollback()
            raise HTTPException(409, "Conflicting configuration") from None
        finally:
            await db.close()

    async def agents(self):
        return {r["id"]: AgentConfig.model_validate_json(r["config"]) for r in await self.query("SELECT * FROM agents")}

    async def save(self, config, actor, agent_id=None):
        if agent_id is None:
            agent_id = str(uuid4())
            sql = "INSERT INTO agents(config,id) VALUES(?,?)"
        else:
            sql = "UPDATE agents SET config=? WHERE id=?"
        await self.mutate(sql, (config.model_dump_json(),agent_id), actor,"agent.save",agent_id)
        return agent_id

    async def mapping(self, mapping: Mapping, actor):
        mid = str(uuid4())
        await self.mutate("""INSERT INTO mappings(id,agent_id,target_type,target_id,priority,enabled,context)
            VALUES(?,?,?,?,?,?,?) ON CONFLICT(agent_id,target_type,target_id) DO UPDATE SET
            priority=excluded.priority,enabled=excluded.enabled,context=excluded.context""",
            (mid,str(mapping.agent_id),mapping.target_type,mapping.target_id,mapping.priority,int(mapping.enabled),mapping.context),
            actor,"mapping.save",str(mapping.agent_id))
        return (await self.query("SELECT id FROM mappings WHERE agent_id=? AND target_type=? AND target_id=?",
            (str(mapping.agent_id),mapping.target_type,mapping.target_id)))[0]["id"]

    async def resolve(self, target_type, target_id):
        return await self.query("""SELECT m.*,a.config FROM mappings m JOIN agents a ON m.agent_id=a.id
            WHERE m.target_type=? AND m.target_id=? AND m.enabled=1
            ORDER BY m.priority DESC,m.id ASC""", (target_type,target_id))

    async def audit(self, actor, action, object_id):
        db = await self.connect()
        try:
            await db.execute("INSERT INTO audit(actor,action,object_id) VALUES(?,?,?)", (actor,action,object_id))
            await db.commit()
        finally:
            await db.close()

    async def session(self, uid, aid, sid):
        db = await self.connect()
        try:
            await db.execute("INSERT INTO sessions(user_id,agent_id,session_id,last_active) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,agent_id,session_id) DO UPDATE SET last_active=CURRENT_TIMESTAMP",(uid,aid,sid))
            await db.commit()
        finally:
            await db.close()

    async def purge_user(self, uid):
        db = await self.connect()
        try:
            await db.execute("DELETE FROM sessions WHERE user_id=?", (uid,))
            await db.execute("DELETE FROM audit WHERE actor=?", (uid,))
            await db.commit()
        finally:
            await db.close()

    async def expired(self, days):
        return await self.query("SELECT user_id,agent_id,session_id FROM sessions WHERE last_active < datetime('now', ?) ORDER BY last_active LIMIT 100", (f"-{days} days",))

    async def expire_session(self, uid, aid, sid):
        db = await self.connect()
        try:
            await db.execute("DELETE FROM sessions WHERE user_id=? AND agent_id=? AND session_id=?", (uid,aid,sid))
            await db.commit()
        finally:
            await db.close()
