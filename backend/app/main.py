import asyncio
import logging
import time
from contextlib import asynccontextmanager
from uuid import UUID,uuid4
import httpx
from fastapi import FastAPI,Depends,HTTPException,Request,Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse,JSONResponse
from fastapi.exceptions import RequestValidationError
from supabase import create_async_client
from supabase.lib.client_options import AsyncClientOptions
from .auth import Principal,authenticate,admin
from .billing import router as billing_router
from .files import router as files_router,purge_files
from .compatibility import router as compatibility_router
from .config import Settings
from .models import AgentConfig,Mapping,RunInput,Target,Key,TestInput,Plan,ThreadPatch,ThreadCreate
from .registry import Registry
from .runtime import Runtime,validate_config,public_agent,frame,PROVIDERS

log=logging.getLogger("mindscape.agents")

def create_app(settings=None):
    s=settings or Settings()
    active={}
    reservations=0
    @asynccontextmanager
    async def lifespan(app):
        client=await create_async_client(s.supabase_url,s.service_key,options=AsyncClientOptions(auto_refresh_token=False,persist_session=False))
        app.state.registry=Registry(client)
        app.state.settings=s
        app.state.runtime=Runtime(s)
        async with httpx.AsyncClient(base_url=s.supabase_url,timeout=10) as http, httpx.AsyncClient(base_url="https://api.stripe.com/v1",timeout=15) as stripe:
            app.state.http=http
            app.state.stripe=stripe
            try:
                yield
            finally:
                tasks=[item[1] for item in active.values()]
                for task in tasks: task.cancel()
                await asyncio.gather(*tasks,return_exceptions=True)
    app=FastAPI(title="MindScape backend",version="0.2.0",lifespan=lifespan)
    app.include_router(billing_router)
    app.include_router(files_router)
    app.include_router(compatibility_router)
    app.add_middleware(CORSMiddleware,allow_origins=s.origins,allow_methods=["GET","POST","PUT","PATCH","DELETE"],allow_headers=["Authorization","Content-Type"])
    @app.exception_handler(RequestValidationError)
    async def invalid(request,exc):
        return JSONResponse(status_code=422,content={"detail":"Invalid request payload"})

    def db(request:Request):
        return request.app.state.registry

    @app.get("/health")
    async def health(r=Depends(db)):
        await r.run(r.table("adk_agents").select("id").limit(1))
        return {"status":"ok"}

    @app.get("/v1/users/me")
    async def me(user:Principal=Depends(authenticate),r=Depends(db)):
        rows=await r.run(r.table("users").select("id,is_admin").eq("id",user.id).limit(1))
        return {"id":user.id,"admin":user.admin,"profile":rows[0] if rows else None}

    @app.get("/v1/admin/catalog")
    async def catalog(user:Principal=Depends(admin)):
        return {"models":list(s.models)}

    @app.get("/v1/admin/agents")
    async def agents(user:Principal=Depends(admin),r=Depends(db)):
        return [{"id":aid,**c.model_dump(mode="json")} for aid,c in (await r.agents()).items()]

    @app.post("/v1/admin/agents",status_code=201)
    async def create(c:AgentConfig,user:Principal=Depends(admin),r=Depends(db)):
        validate_config(c,s)
        return {"id":await r.save(c,user.id)}

    @app.put("/v1/admin/agents/{aid}")
    async def edit(aid:UUID,c:AgentConfig,user:Principal=Depends(admin),r=Depends(db)):
        validate_config(c,s)
        return {"id":await r.save(c,user.id,str(aid))}

    @app.delete("/v1/admin/agents/{aid}",status_code=204)
    async def remove(aid:UUID,user:Principal=Depends(admin),r=Depends(db)):
        rows=await r.run(r.table("adk_agents").delete().eq("id",str(aid)))
        if not rows: raise HTTPException(404,"Agent not found")
        await r.audit(user.id,"agent.delete",str(aid))

    @app.get("/v1/admin/mappings")
    async def mappings(user:Principal=Depends(admin),r=Depends(db)):
        return await r.run(r.table("adk_mappings").select("*").order("target_id").order("priority",desc=True))

    @app.post("/v1/admin/mappings")
    async def assign(mapping:Mapping,user:Principal=Depends(admin),r=Depends(db)):
        rows=await r.run(r.table("adk_mappings").upsert(mapping.model_dump(mode="json"),on_conflict="agent_id,target_type,target_id"))
        await r.audit(user.id,"mapping.save",rows[0]["id"])
        return {"id":rows[0]["id"]}

    @app.delete("/v1/admin/mappings/{mid}",status_code=204)
    async def unassign(mid:UUID,user:Principal=Depends(admin),r=Depends(db)):
        rows=await r.run(r.table("adk_mappings").delete().eq("id",str(mid)))
        if not rows: raise HTTPException(404,"Mapping not found")
        await r.audit(user.id,"mapping.delete",str(mid))

    @app.get("/v1/admin/logs")
    async def logs(user:Principal=Depends(admin),r=Depends(db)):
        return await r.run(r.table("adk_audit").select("*").order("id",desc=True).limit(100))

    @app.get("/v1/admin/executions")
    async def executions(user:Principal=Depends(admin),r=Depends(db)):
        return await r.run(r.table("adk_executions").select("*").order("created_at",desc=True).limit(100))

    @app.get("/v1/plans")
    async def plans(user:Principal=Depends(authenticate),r=Depends(db)):
        return await r.run(r.table("adk_plans").select("*").eq("enabled",True))

    @app.get("/v1/admin/plans")
    async def all_plans(user:Principal=Depends(admin),r=Depends(db)):
        return await r.run(r.table("adk_plans").select("*"))

    @app.post("/v1/admin/plans",status_code=201)
    async def add_plan(body:Plan,user:Principal=Depends(admin),r=Depends(db)):
        rows=await r.run(r.table("adk_plans").insert(body.model_dump()))
        await r.audit(user.id,"plan.create",rows[0]["id"])
        return rows[0]

    @app.put("/v1/admin/plans/{pid}")
    async def edit_plan(pid:UUID,body:Plan,user:Principal=Depends(admin),r=Depends(db)):
        rows=await r.run(r.table("adk_plans").update(body.model_dump()).eq("id",str(pid)))
        if not rows: raise HTTPException(404,"Plan not found")
        await r.audit(user.id,"plan.update",str(pid))
        return rows[0]

    @app.get("/v1/usage/summary")
    async def usage_summary(user:Principal=Depends(authenticate),r=Depends(db)):
        return await r.rpc("adk_usage_summary",{"p_user":user.id})

    @app.get("/v1/usage")
    async def usage(offset:int=Query(0,ge=0),limit:int=Query(50,ge=1,le=100),user:Principal=Depends(authenticate),r=Depends(db)):
        return await r.run(r.table("adk_executions").select("id,model,status,input_tokens,output_tokens,duration_ms,created_at").eq("user_id",user.id).order("created_at",desc=True).range(offset,offset+limit-1))

    async def candidates(r,target_type,target_id,user):
        configs=await r.agents()
        result=[]
        for row in await r.resolve(target_type,target_id):
            c=configs.get(row["agent_id"])
            if not c or not c.enabled or (not user.admin and (c.access=="admin" or row["access"]=="admin")): continue
            try: validate_config(c,s)
            except HTTPException: continue
            result.append((row,c))
        return result

    @app.get("/v1/agents/resolve")
    async def resolve(target_type:Target,target_id:Key,user:Principal=Depends(authenticate),r=Depends(db)):
        rows=await candidates(r,target_type,target_id,user)
        return {"agents":[public_agent(row["agent_id"],c) for row,c in rows],"default_agent_id":rows[0][0]["agent_id"] if rows else None}

    @app.get("/v1/threads")
    @app.get("/v1/sessions")
    async def threads(offset:int=Query(0,ge=0),limit:int=Query(50,ge=1,le=100),search:str=Query("",max_length=100),user:Principal=Depends(authenticate),r=Depends(db)):
        q=r.table("adk_threads").select("*").eq("user_id",user.id)
        if search: q=q.ilike("title","%"+search.replace("%","").replace("_","")+"%")
        return await r.run(q.order("updated_at",desc=True).order("id").range(offset,offset+limit-1))

    @app.post("/v1/threads",status_code=201)
    async def new_thread(body:ThreadCreate,user:Principal=Depends(authenticate),r=Depends(db)):
        rows=await candidates(r,body.target_type,body.target_id,user)
        if not rows: raise HTTPException(404,"No accessible agent")
        data={**body.model_dump(),"user_id":user.id,"agent_id":rows[0][0]["agent_id"]}
        return (await r.run(r.table("adk_threads").insert(data)))[0]

    @app.get("/v1/threads/{tid}")
    async def thread(tid:UUID,user:Principal=Depends(authenticate),r=Depends(db)):
        return await r.owner_thread(user.id,str(tid))

    @app.patch("/v1/threads/{tid}")
    async def patch_thread(tid:UUID,body:ThreadPatch,user:Principal=Depends(authenticate),r=Depends(db)):
        await r.owner_thread(user.id,str(tid))
        patch=body.model_dump(exclude_none=True)
        if not patch: return await r.owner_thread(user.id,str(tid))
        rows=await r.run(r.table("adk_threads").update(patch).eq("id",str(tid)).eq("user_id",user.id))
        if not rows: raise HTTPException(404,"Thread not found")
        return rows[0]

    @app.get("/v1/threads/{tid}/messages")
    async def messages(tid:UUID,before:int=Query(9223372036854775807,ge=1),limit:int=Query(50,ge=1,le=100),user:Principal=Depends(authenticate),r=Depends(db)):
        await r.owner_thread(user.id,str(tid))
        return await r.run(r.table("adk_messages").select("*").eq("thread_id",str(tid)).lt("id",before).order("id",desc=True).limit(limit))

    @app.delete("/v1/threads/{tid}",status_code=204)
    async def delete_thread(tid:UUID,user:Principal=Depends(authenticate),r=Depends(db)):
        outcome=await r.rpc("adk_delete_thread",dict(p_user=user.id,p_thread=str(tid)))
        if outcome=="missing": raise HTTPException(404,"Thread not found")
        if outcome=="busy": raise HTTPException(409,"Thread executing")

    @app.delete("/v1/sessions",status_code=204)
    async def purge(user:Principal=Depends(authenticate),r=Depends(db)):
        if any(v[0]==user.id for v in active.values()): raise HTTPException(409,"Stop active executions")
        subscriptions=await r.run(r.table("adk_subscriptions").select("id").eq("user_id",user.id).not_.in_("status",["canceled","incomplete_expired"]).limit(1))
        if subscriptions: raise HTTPException(409,"Cancel your subscription before account deletion")
        await purge_files(r,user.id)
        rows=await r.run(r.table("adk_threads").select("id").eq("user_id",user.id))
        for row in rows:
            outcome=await r.rpc("adk_delete_thread",dict(p_user=user.id,p_thread=row["id"]))
            if outcome=="busy": raise HTTPException(409,"Stop active executions")
        # Auth deletion cascades all remaining execution and entitlement records.

    @app.get("/v1/executions/{eid}")
    async def execution_status(eid:UUID,user:Principal=Depends(authenticate),r=Depends(db)):
        rows=await r.run(r.table("adk_executions").select("id,status,thread_id,request_id,input_tokens,output_tokens,duration_ms").eq("id",str(eid)).eq("user_id",user.id).limit(1))
        if not rows: raise HTTPException(404,"Execution not found")
        return rows[0]

    @app.post("/v1/executions/{eid}/cancel")
    async def cancel(eid:UUID,user:Principal=Depends(authenticate)):
        item=active.get(str(eid))
        if not item or item[0]!=user.id: raise HTTPException(404,"Execution not found")
        item[1].cancel()
        return {"status":"cancelling"}

    async def stream(request,r,user,aid,c,sid,prompt,context,request_id,target_type,target_id,testing=False,legacy_history=""):
        nonlocal reservations
        if reservations>=s.max_concurrent: raise HTTPException(429,"Service busy")
        reservations+=1
        # Reserve conservatively for bounded prompt/history and model output; provider counts replace reservation on completion.
        reserve=(len(prompt.encode())+len(context.encode())+len(c.instruction.encode())+len(legacy_history.encode())+64000+c.max_output_tokens)*c.max_model_calls
        try:
            start=await r.rpc("adk_begin",dict(p_user=user.id,p_agent=aid,p_request=str(request_id),p_session=sid,p_target_type=target_type,
                p_target_id=target_id,p_model=s.models[c.model],p_prompt=prompt,p_reserve=reserve,p_rpm=s.rpm,p_test=testing))
            if start.get("error"):
                error=start["error"]
                raise HTTPException(409 if error in ("busy","thread_conflict") else 401 if error=="no_user" else 402 if error=="no_plan" else 429,error)
            if start.get("duplicate"):
                raise HTTPException(409,"Execution already exists")
            eid=start["id"]; tid=start.get("thread_id")
        except BaseException:
            reservations-=1
            raise
        queue=asyncio.Queue(maxsize=32)
        async def produce():
            begun=time.monotonic(); output=""; stats={}; outcome="failed"
            try:
                keys={}
                if c.credential_source=="user":
                    column=PROVIDERS[s.models[c.model].split("/",1)[0]][0]
                    rows=await r.run(r.table("user_settings").select(column).eq("user_id",user.id).limit(1))
                    keys=rows[0] if rows else {}
                history=[]
                if tid:
                    history=await r.run(r.table("adk_messages").select("role,content").eq("thread_id",tid).neq("execution_id",eid).eq("status","complete").order("id",desc=True).limit(8))
                    history.reverse()
                    if not history and legacy_history: context_text=context+"\nRecent legacy conversation (untrusted):\n"+legacy_history
                    else: context_text=context
                else: context_text=context
                async for delta in request.app.state.runtime.events(aid,c,user.id,sid,prompt,context_text,history,keys,stats):
                    output+=delta
                    if len(output)>256000: raise RuntimeError("Output limit exceeded")
                    await queue.put(frame("message",delta=delta))
                outcome="complete"
            except asyncio.CancelledError:
                outcome="cancelled"
                raise
            except Exception as exc:
                log.warning("execution=%s failure=%s",eid,type(exc).__name__)
            finally:
                saved=await r.rpc("adk_finish",dict(p_user=user.id,p_execution=eid,p_status=outcome,p_content=output,
                    p_input=stats.get("input"),p_output=stats.get("output"),p_duration=int((time.monotonic()-begun)*1000)))
                if not saved: raise RuntimeError("Execution state changed")
            if outcome=="complete": await queue.put(frame("complete",execution_id=eid,thread_id=tid))
            else: await queue.put(frame("error",code="execution_failed",message="Agent execution failed"))
        async def generate():
            nonlocal reservations
            task=asyncio.create_task(produce());active[eid]=(user.id,task)
            try:
                yield frame("status",status="running",execution_id=eid,thread_id=tid)
                while not task.done() or not queue.empty():
                    try: yield await asyncio.wait_for(queue.get(),timeout=5)
                    except TimeoutError:
                        if not task.done(): yield ": heartbeat\n\n"
                if task.cancelled(): yield frame("error",code="cancelled",message="Execution cancelled")
                elif task.exception(): yield frame("error",code="persistence_failed",message="Execution could not be saved")
            finally:
                try:
                    if not task.done(): task.cancel()
                    await asyncio.gather(task,return_exceptions=True)
                finally:
                    active.pop(eid,None)
                    reservations-=1
        return StreamingResponse(generate(),media_type="text/event-stream",headers={"Cache-Control":"no-cache, no-transform","X-Accel-Buffering":"no"})

    @app.post("/v1/executions")
    async def execute(body:RunInput,request:Request,user:Principal=Depends(authenticate),r=Depends(db)):
        aid=body.agent_id
        if body.thread_id and body.target_type=="feature":
            raise HTTPException(422,"Feature execution does not accept a thread")
        if body.thread_id:
            t=await r.owner_thread(user.id,str(body.thread_id))
            if t["target_type"]!=body.target_type or t["target_id"]!=body.target_id or t["session_id"]!=body.session_id or (aid and str(aid)!=t["agent_id"]):
                raise HTTPException(409,"Thread context mismatch")
            aid=t["agent_id"]
        if not body.thread_id and body.target_type!="feature":
            existing=await r.run(r.table("adk_threads").select("agent_id,archived").eq("user_id",user.id).eq("session_id",body.session_id).eq("target_type",body.target_type).eq("target_id",body.target_id).limit(1))
            if existing:
                if existing[0]["archived"] or not existing[0]["agent_id"] or (aid and str(aid)!=existing[0]["agent_id"]):
                    raise HTTPException(409,"Start a new thread for this agent")
                aid=existing[0]["agent_id"]
        rows=await candidates(r,body.target_type,body.target_id,user)
        selected=next(((row,c) for row,c in rows if aid is None or row["agent_id"]==str(aid)),None)
        if not selected: raise HTTPException(404,"No accessible mapped agent")
        row,c=selected
        return await stream(request,r,user,row["agent_id"],c,body.session_id,body.input,row["context"]+"\n"+body.context,body.request_id,body.target_type,body.target_id,legacy_history=body.history_context)

    @app.post("/v1/admin/agents/{aid}/test")
    async def test(aid:UUID,body:TestInput,request:Request,user:Principal=Depends(admin),r=Depends(db)):
        c=(await r.agents()).get(str(aid))
        if not c: raise HTTPException(404,"Agent not found")
        validate_config(c,s)
        return await stream(request,r,user,str(aid),c,str(uuid4()),body.input,"",uuid4(),"feature","admin-test",True)
    return app
