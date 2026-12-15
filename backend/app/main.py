import asyncio
import logging
import time
from contextlib import asynccontextmanager
from collections import deque
from uuid import UUID, uuid4
import httpx
from fastapi import FastAPI, Depends, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.exceptions import RequestValidationError
from .auth import Principal, authenticate, admin
from .config import Settings
from .models import AgentConfig, Mapping, RunInput, Target, Key, TestInput
from .registry import Registry
from .runtime import Runtime, validate_graph, public_agent, frame, TOOLS, SKILLS, PROVIDERS

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("agents")

def create_app(settings=None):
    s = settings or Settings()
    registry = Registry(s.data_dir/"registry.db")
    active = {}
    busy = set()
    purging = set()
    quota = {}
    config_lock = asyncio.Lock()

    async def retention(runtime):
        while True:
            try:
                for row in await registry.expired(s.session_retention_days):
                    key=(row["user_id"],row["agent_id"],row["session_id"])
                    if key in busy or key[0] in purging:
                        continue
                    busy.add(key)
                    try:
                        await runtime.sessions.delete_session(app_name="agent_"+key[1],user_id=key[0],session_id=key[2])
                        await registry.expire_session(*key)
                    finally:
                        busy.discard(key)
            except Exception as exc:
                log.warning("session retention failed=%s", type(exc).__name__)
            await asyncio.sleep(3600)

    @asynccontextmanager
    async def lifespan(app):
        s.data_dir.mkdir(mode=0o700,parents=True,exist_ok=True)
        await registry.init()
        app.state.settings = s
        app.state.runtime = Runtime(s)
        async with httpx.AsyncClient(base_url=s.supabase_url,timeout=10) as client:
            app.state.http = client
            cleanup = asyncio.create_task(retention(app.state.runtime))
            try:
                yield
            finally:
                cleanup.cancel()
                await asyncio.gather(cleanup,return_exceptions=True)
        for _, task in list(active.values()):
            task.cancel()
        await asyncio.gather(*(task for _,task in active.values()),return_exceptions=True)

    app = FastAPI(title="MindScape Agents", version="0.1.0", lifespan=lifespan)
    app.add_middleware(CORSMiddleware,allow_origins=s.origins,allow_methods=["GET","POST","PUT","DELETE"],allow_headers=["Authorization","Content-Type"])

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, exc):
        return JSONResponse(status_code=422, content={"detail":"Invalid request payload"})

    @app.get("/health")
    async def health():
        await registry.query("SELECT 1")
        return {"status":"ok"}

    @app.get("/v1/admin/catalog")
    async def catalog(user: Principal=Depends(admin)):
        return {"models":list(s.models),"tools":list(TOOLS),"skills":list(SKILLS),"mcp":list(s.mcp)}

    @app.get("/v1/admin/agents")
    async def list_agents(user: Principal=Depends(admin)):
        return [{"id":aid,**c.model_dump(mode="json")} for aid,c in (await registry.agents()).items()]

    def validate_config(aid, c, configs):
        # Validate even disabled root definitions before storing; dependencies must be active.
        validate_graph(aid,{**configs,aid:c},s,admin=True,testing=True)
        if c.access == "authenticated":
            validate_graph(aid,{**configs,aid:c},s,admin=False,testing=True)

    @app.post("/v1/admin/agents",status_code=201)
    async def create(c: AgentConfig,user: Principal=Depends(admin)):
        async with config_lock:
            validate_config("new",c,await registry.agents())
            return {"id":await registry.save(c,user.id)}

    @app.put("/v1/admin/agents/{aid}")
    async def edit(aid: UUID,c: AgentConfig,user: Principal=Depends(admin)):
        aid=str(aid)
        async with config_lock:
            configs=await registry.agents()
            if aid not in configs:
                raise HTTPException(404,"Agent not found")
            validate_config(aid,c,configs)
            return {"id":await registry.save(c,user.id,aid)}

    @app.delete("/v1/admin/agents/{aid}",status_code=204)
    async def remove(aid: UUID,user: Principal=Depends(admin)):
        async with config_lock:
            if any(aid in c.sub_agents for c in (await registry.agents()).values()):
                raise HTTPException(409,"Remove sub-agent references first")
            if any(key[1] == str(aid) for key in busy):
                raise HTTPException(409,"Agent is executing")
            await registry.mutate("DELETE FROM agents WHERE id=?",(str(aid),),user.id,"agent.delete",str(aid))

    @app.get("/v1/admin/mappings")
    async def mappings(user: Principal=Depends(admin)):
        return await registry.query("SELECT * FROM mappings ORDER BY target_type,target_id,priority DESC")

    @app.post("/v1/admin/mappings")
    async def assign(mapping: Mapping,user: Principal=Depends(admin)):
        return {"id":await registry.mapping(mapping,user.id)}

    @app.delete("/v1/admin/mappings/{mid}",status_code=204)
    async def unassign(mid: UUID,user: Principal=Depends(admin)):
        await registry.mutate("DELETE FROM mappings WHERE id=?",(str(mid),),user.id,"mapping.delete",str(mid))

    @app.get("/v1/admin/logs")
    async def logs(user: Principal=Depends(admin)):
        return await registry.query("SELECT * FROM audit ORDER BY id DESC LIMIT 100")

    async def candidates(target_type,target_id,user,configs):
        result=[]
        for row in await registry.resolve(target_type,target_id):
            aid=row["agent_id"]
            try:
                validate_graph(aid,configs,s,admin=user.admin)
            except HTTPException:
                continue
            result.append(row)
        return result

    @app.get("/v1/agents/resolve")
    async def resolve(target_type: Target,target_id: Key,user: Principal=Depends(authenticate)):
        configs=await registry.agents()
        rows=await candidates(target_type,target_id,user,configs)
        return {"agents":[public_agent(r["agent_id"],configs[r["agent_id"]]) for r in rows],
                "default_agent_id": rows[0]["agent_id"] if rows else None}

    @app.get("/v1/sessions")
    async def sessions(user: Principal=Depends(authenticate)):
        return await registry.query("SELECT agent_id,session_id,created_at FROM sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 100",(user.id,))

    @app.delete("/v1/sessions/{aid}/{sid}",status_code=204)
    async def delete_session(aid: UUID,sid: str,request: Request,user: Principal=Depends(authenticate)):
        key=(user.id,str(aid),sid)
        if key in busy:
            raise HTTPException(409,"Session busy")
        busy.add(key)
        try:
            if not await registry.query("SELECT 1 FROM sessions WHERE user_id=? AND agent_id=? AND session_id=?",key):
                raise HTTPException(404,"Session not found")
            await request.app.state.runtime.sessions.delete_session(app_name="agent_"+str(aid),user_id=user.id,session_id=sid)
            await registry.mutate("DELETE FROM sessions WHERE user_id=? AND agent_id=? AND session_id=?",key,user.id,"session.delete",str(aid))
        finally:
            busy.discard(key)

    @app.delete("/v1/sessions",status_code=204)
    async def purge_sessions(request: Request,user: Principal=Depends(authenticate)):
        if user.id in purging or any(key[0] == user.id for key in busy):
            raise HTTPException(409,"Stop active executions before deleting sessions")
        purging.add(user.id)
        try:
            rows = await registry.query("SELECT agent_id,session_id FROM sessions WHERE user_id=?", (user.id,))
            for row in rows:
                await request.app.state.runtime.sessions.delete_session(app_name="agent_"+row["agent_id"],user_id=user.id,session_id=row["session_id"])
            await registry.purge_user(user.id)
        finally:
            purging.discard(user.id)

    @app.post("/v1/executions/{execution_id}/cancel")
    async def cancel(execution_id: UUID,user: Principal=Depends(authenticate)):
        item=active.get(str(execution_id))
        if not item or item[0] != user.id:
            raise HTTPException(404,"Execution not found")
        item[1].cancel()
        return {"status":"cancelling"}

    def stream(request,user,aid,configs,sid,prompt,context,testing=False,history="",ephemeral=False):
        key=(user.id,aid,sid)
        now=time.monotonic()
        for uid,timestamps in list(quota.items()):
            while timestamps and now-timestamps[0]>=60:
                timestamps.popleft()
            if not timestamps:
                del quota[uid]
        hits=quota.setdefault(user.id,deque())
        if len(hits)>=s.rpm or len(busy)>=s.max_concurrent:
            raise HTTPException(429,"Execution limit reached")
        if key in busy or user.id in purging:
            raise HTTPException(409,"Session unavailable")
        hits.append(now)
        eid=str(uuid4())
        queue=asyncio.Queue(maxsize=32)
        async def produce():
            outcome="failed"
            try:
                if not testing and not ephemeral:
                    await registry.session(user.id,aid,sid)
                await registry.audit(user.id,"execution.started",eid)
                def descendants(key):
                    yield configs[key]
                    for child in configs[key].sub_agents:
                        yield from descendants(str(child))
                user_keys = {}
                if any(c.credential_source == "user" for c in descendants(aid)):
                    columns = ",".join(p[0] for p in PROVIDERS.values())
                    result = await request.app.state.http.get("/rest/v1/user_settings",
                        params={"select": columns, "user_id": f"eq.{user.id}", "limit": 1},
                        headers={"apikey": s.service_key, "Authorization": f"Bearer {s.service_key}"})
                    result.raise_for_status()
                    rows = result.json()
                    user_keys = rows[0] if rows else {}
                async for event in request.app.state.runtime.events(aid,configs,user.id,sid,prompt,context,testing,history,user_keys,ephemeral):
                    await queue.put(event)
                outcome="complete"
                await queue.put(frame("complete",execution_id=eid))
            except asyncio.CancelledError:
                outcome="cancelled"
                raise
            except Exception as exc:
                log.warning("execution=%s failed=%s",eid,type(exc).__name__)
                await queue.put(frame("error",code="execution_failed",message="Agent execution failed",execution_id=eid))
            finally:
                await registry.audit(user.id,"execution."+outcome,eid)
        async def generate():
            if key in busy or user.id in purging or len(busy)>=s.max_concurrent:
                yield frame("error",code="busy",message="Execution limit reached",execution_id=eid)
                return
            busy.add(key)
            task=asyncio.create_task(produce())
            active[eid]=(user.id,task)
            try:
                yield frame("status",status="running",execution_id=eid)
                while not task.done() or not queue.empty():
                    try:
                        yield await asyncio.wait_for(queue.get(),timeout=1)
                    except TimeoutError:
                        if not task.done():
                            yield ": heartbeat\n\n"
                if task.cancelled():
                    yield frame("error",code="cancelled",message="Execution cancelled",execution_id=eid)
                elif task.exception() is not None:
                    yield frame("error",code="execution_failed",message="Agent execution failed",execution_id=eid)
            finally:
                task.cancel()
                await asyncio.gather(task,return_exceptions=True)
                active.pop(eid,None)
                busy.discard(key)
        return StreamingResponse(generate(),media_type="text/event-stream",headers={"Cache-Control":"no-cache, no-transform","X-Accel-Buffering":"no","X-Execution-ID":eid})

    @app.post("/v1/executions")
    async def execute(body: RunInput,request: Request,user: Principal=Depends(authenticate)):
        configs=await registry.agents()
        rows=await candidates(body.target_type,body.target_id,user,configs)
        match=next((r for r in rows if body.agent_id is None or r["agent_id"]==str(body.agent_id)),None)
        if not match:
            raise HTTPException(404,"No accessible mapped agent")
        return stream(request,user,match["agent_id"],configs,str(uuid4()) if body.target_type=="feature" else body.session_id,body.input,
                      "\n".join([match["context"],body.context]).strip(), history=body.history_context, ephemeral=body.target_type=="feature")

    @app.post("/v1/admin/agents/{aid}/test")
    async def test(aid: UUID,body: TestInput,request: Request,user: Principal=Depends(admin)):
        configs=await registry.agents()
        validate_graph(str(aid),configs,s,admin=True,testing=True)
        return stream(request,user,str(aid),configs,str(uuid4()),body.input,"",True)

    return app
