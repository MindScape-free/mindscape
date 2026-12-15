from fastapi.testclient import TestClient
from app.config import Settings
from app.main import create_app
from app.auth import Principal,authenticate

def test_auth_gate(monkeypatch):
    import app.main as module
    async def fake_client(*args,**kwargs): return object()
    monkeypatch.setattr(module,"create_async_client",fake_client)
    app=create_app(Settings(supabase_url="https://example.supabase.co",service_key="test"))
    with TestClient(app) as c:
        assert c.get("/v1/admin/agents").status_code==401
        app.dependency_overrides[authenticate]=lambda:Principal("user",False)
        assert c.get("/v1/admin/agents").status_code==403
