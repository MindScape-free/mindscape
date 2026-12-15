"""Run only against the disposable Supabase instance provisioned by CI."""
import os
import asyncio
from uuid import uuid4
import httpx
import pytest
from google.adk.agents import Agent
from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_response import LlmResponse
from google.genai import types
from supabase import create_async_client
from supabase.lib.client_options import AsyncClientOptions
from app.config import Settings
from app.main import create_app

pytestmark=pytest.mark.skipif(os.getenv("ADK_TEST_DISPOSABLE_SUPABASE")!="1",reason="Requires disposable Supabase")

class FixtureModel(BaseLlm):
    async def generate_content_async(self,llm_request,stream=False):
        yield LlmResponse(content=types.Content(role="model",parts=[types.Part(text="Integration response")]))

@pytest.mark.asyncio
async def test_full_supabase_workflow(monkeypatch):
    import app.runtime as runtime
    monkeypatch.setattr(runtime,"Agent",lambda **kw:Agent(**{**kw,"model":FixtureModel(model="fixture")}))
    settings=Settings(models={"fixture":"gemini-2.5-flash"},rpm=20,admin_ids=frozenset())
    assert settings.supabase_url.startswith(("http://127.0.0.1:","http://localhost:")), "Never run on a live project"
    options=AsyncClientOptions(auto_refresh_token=False,persist_session=False)
    service=await create_async_client(settings.supabase_url,settings.service_key,options=options)
    users=[]
    try:
        for i in range(2):
            email=f"adk-{uuid4().hex}@example.com";password=uuid4().hex+"Aa!1"
            client=await create_async_client(settings.supabase_url,settings.publishable_key,options=options)
            signed=await client.auth.sign_up({"email":email,"password":password})
            assert signed.user is not None
            uid=str(signed.user.id)
            users.append(uid)
            login=await client.auth.sign_in_with_password({"email":email,"password":password})
            assert login.session
            refreshed=await client.auth.refresh_session()
            assert refreshed.session
            if i==0: admin_token=refreshed.session.access_token
            else: user_token=refreshed.session.access_token
        await service.table("users").update({"is_admin":True}).eq("id",users[0]).execute()
        app=create_app(settings)
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://test") as c:
                admin={"Authorization":"Bearer "+admin_token}
                user={"Authorization":"Bearer "+user_token}
                assert (await c.get("/health")).status_code==200
                assert (await c.get("/v1/admin/agents",headers=user)).status_code==403
                assert (await c.get("/v1/threads",headers={"Authorization":"Bearer invalid"})).status_code==401
                plan=await c.post("/v1/admin/plans",headers=admin,json={"name":"CI free","enabled":True,"is_default":True,"monthly_executions":1,"monthly_tokens":1000000})
                assert plan.status_code==201,plan.text
                created=await c.post("/v1/admin/agents",headers=admin,json={"name":"CI agent","instruction":"Teach.","model":"fixture","enabled":True,"access":"authenticated","max_model_calls":1})
                assert created.status_code==201,created.text
                aid=created.json()["id"]
                mapped=await c.post("/v1/admin/mappings",headers=admin,json={"agent_id":aid,"target_type":"chat","target_id":"ci-chat"})
                assert mapped.status_code==200,mapped.text
                resolved=await c.get("/v1/agents/resolve?target_type=chat&target_id=ci-chat",headers=user)
                assert resolved.json()["default_agent_id"]==aid
                assert "instruction" not in resolved.json()["agents"][0]
                payload={"target_type":"chat","target_id":"ci-chat","session_id":"ci-session","request_id":str(uuid4()),"input":"Hello"}
                run=await c.post("/v1/executions",headers=user,json=payload)
                assert run.status_code==200,run.text
                assert "Integration response" in run.text and "event: complete" in run.text,run.text
                threads=(await c.get("/v1/threads",headers=user)).json()
                tid=threads[0]["id"]
                assert (await c.get(f"/v1/threads/{tid}",headers=admin)).status_code==404
                messages=(await c.get(f"/v1/threads/{tid}/messages",headers=user)).json()
                assert len(messages)==2 and messages[0]["content"]=="Integration response"
                assert (await c.post("/v1/executions",headers=user,json=payload)).status_code==409
                updated=await c.patch("/v1/users/me/profile",headers=user,json={"display_name":"CI Learner"})
                assert updated.status_code==200,updated.text
                upload=await c.post("/v1/files?name=test.txt&thread_id="+tid,headers={**user,"Content-Type":"text/plain"},content=b"private test")
                assert upload.status_code==201,upload.text
                fid=upload.json()["id"]
                assert (await c.get(f"/v1/files/{fid}/download",headers=admin)).status_code==404
                download=await c.get(f"/v1/files/{fid}/download",headers=user)
                assert download.status_code==200,download.text
                async with httpx.AsyncClient() as network:
                    response=await network.get(download.json()["url"])
                    assert response.content==b"private test"
                assert (await c.delete(f"/v1/files/{fid}",headers=user)).status_code==204
                assert (await c.delete(f"/v1/threads/{tid}",headers=user)).status_code==204
                assert (await c.post("/v1/executions",headers=user,json={**payload,"request_id":str(uuid4())})).status_code==429
                usage=(await c.get("/v1/usage/summary",headers=user)).json()
                assert usage["used_executions"]==1
                # A cancelled execution must not leave a permanent running reservation.
                await service.table("adk_plans").update({"monthly_executions":3}).eq("id",plan.json()["id"]).execute()
                started=asyncio.Event()
                async def slow(*args,**kwargs):
                    started.set()
                    yield "Partial"
                    await asyncio.sleep(60)
                monkeypatch.setattr(app.state.runtime,"events",slow)
                pending=asyncio.create_task(c.post("/v1/executions",headers=user,json={**payload,"request_id":str(uuid4()),"session_id":"ci-cancel"}))
                try:
                    await asyncio.wait_for(started.wait(),timeout=10)
                    running=(await service.table("adk_executions").select("id").eq("user_id",users[1]).eq("status","running").execute()).data
                    assert len(running)==1
                    eid=running[0]["id"]
                    assert (await c.post(f"/v1/executions/{eid}/cancel",headers=admin)).status_code==404
                    assert (await c.post(f"/v1/executions/{eid}/cancel",headers=user)).status_code==200
                    cancelled=await asyncio.wait_for(pending,timeout=10)
                    assert "cancelled" in cancelled.text
                    status=(await c.get(f"/v1/executions/{eid}",headers=user)).json()
                    assert status["status"]=="cancelled"
                finally:
                    if not pending.done():
                        pending.cancel()
                        await asyncio.gather(pending,return_exceptions=True)
                # Legacy usage uses the same quota RPC and does not require an agent.
                legacy=(await service.rpc("adk_begin",dict(p_user=users[1],p_agent=None,p_request=str(uuid4()),p_session="legacy",p_target_type="feature",p_target_id="legacy",p_model="legacy:quiz",p_prompt="",p_reserve=100,p_rpm=20,p_test=False)).execute()).data
                assert legacy.get("id"),legacy
                assert (await service.rpc("adk_finish",dict(p_user=users[1],p_execution=legacy["id"],p_status="complete",p_content="",p_input=5,p_output=5,p_duration=1)).execute()).data is True
                assert (await c.get("/v1/usage/summary",headers=user)).json()["used_executions"]==3
                await c.delete(f"/v1/admin/agents/{aid}",headers=admin)
                await service.table("adk_plans").delete().eq("id",plan.json()["id"]).execute()
    finally:
        for uid in users:
            await service.auth.admin.delete_user(uid)
