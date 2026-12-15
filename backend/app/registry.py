from datetime import datetime, timezone
from fastapi import HTTPException
from postgrest.exceptions import APIError
import httpx
from .models import AgentConfig

class Registry:
    def __init__(self, client):
        self.client=client

    async def run(self, query):
        try:
            return (await query.execute()).data
        except APIError as e:
            if e.code in ("23505","23503","23514"):
                raise HTTPException(409,"Conflicting configuration") from None
            raise HTTPException(503,"Database operation failed") from None
        except (httpx.HTTPError, TimeoutError):
            raise HTTPException(503,"Database unavailable") from None

    def table(self,name):
        return self.client.table(name)

    async def agents(self):
        rows=await self.run(self.table("adk_agents").select("id,config"))
        return {r["id"]:AgentConfig.model_validate(r["config"]) for r in rows}

    async def audit(self,actor,action,object_id):
        await self.run(self.table("adk_audit").insert(dict(actor=actor,action=action,object_id=object_id)))

    async def save(self,config,actor,aid=None):
        payload=dict(config=config.model_dump(mode="json"),updated_at=datetime.now(timezone.utc).isoformat())
        q=self.table("adk_agents")
        rows=await self.run(q.update(payload).eq("id",aid) if aid else q.insert(payload))
        if not rows:
            raise HTTPException(404,"Agent not found")
        await self.audit(actor,"agent.save",rows[0]["id"])
        return rows[0]["id"]

    async def resolve(self,target_type,target_id):
        return await self.run(self.table("adk_mappings").select("*").eq("target_type",target_type).eq("target_id",target_id).eq("enabled",True).order("is_default",desc=True).order("priority",desc=True).order("id"))

    async def owner_thread(self,uid,tid):
        rows=await self.run(self.table("adk_threads").select("*").eq("user_id",uid).eq("id",tid).limit(1))
        if not rows:
            raise HTTPException(404,"Thread not found")
        return rows[0]

    async def rpc(self,name,args):
        return await self.run(self.client.rpc(name,args))
