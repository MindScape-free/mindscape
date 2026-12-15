from fastapi.testclient import TestClient
from app.auth import authenticate, Principal
from app.config import Settings
from app.main import create_app
from app.runtime import frame

def test_admin_discovery_execution_and_session_isolation(tmp_path):
    s = Settings(supabase_url="https://example.supabase.co",service_key="test",data_dir=tmp_path,
                 models={"test":"gemini-2.5-flash"},admin_ids=frozenset(),origins=[],mcp={})
    app = create_app(s)
    principal = Principal("admin",True)
    app.dependency_overrides[authenticate] = lambda: principal
    with TestClient(app) as c:
        async def fake_events(*args, **kwargs):
            yield frame("message",delta="hello")
        app.state.runtime.events = fake_events
        assert c.get("/health").status_code == 200
        payload={"name":"Guide","instruction":"Teach","model":"test","enabled":True,"access":"authenticated"}
        created=c.post("/v1/admin/agents",json=payload)
        assert created.status_code==201,created.text
        aid=created.json()["id"]
        assert c.post("/v1/admin/mappings",json={"agent_id":aid,"target_type":"chat","target_id":"home-chat"}).status_code==200
        principal=Principal("user-a",False)
        assert c.get("/v1/admin/agents").status_code==403
        resolved=c.get("/v1/agents/resolve",params={"target_type":"chat","target_id":"home-chat"}).json()
        assert resolved["default_agent_id"]==aid
        assert "instruction" not in resolved["agents"][0]
        run={"target_type":"chat","target_id":"home-chat","session_id":"one","input":"hi"}
        response=c.post("/v1/executions",json=run)
        assert response.status_code==200,response.text
        assert "event: message" in response.text and "event: complete" in response.text
        assert c.get("/v1/sessions").json()[0]["session_id"]=="one"
        assert c.post("/v1/executions",json={**run,"target_id":"unknown"}).status_code==404
        principal=Principal("user-b",False)
        assert c.get("/v1/sessions").json()==[]
        assert c.delete(f"/v1/sessions/{aid}/one").status_code==404
        principal=Principal("admin",True)
        assert c.put(f"/v1/admin/agents/{aid}",json={**payload,"enabled":False}).status_code==200
        assert c.get("/v1/agents/resolve",params={"target_type":"chat","target_id":"home-chat"}).json()["default_agent_id"] is None

def test_missing_auth(tmp_path):
    app=create_app(Settings(supabase_url="https://example.supabase.co",service_key="test",data_dir=tmp_path))
    with TestClient(app) as c:
        assert c.get("/v1/admin/agents").status_code==401
        assert c.get("/v1/sessions").status_code==401
