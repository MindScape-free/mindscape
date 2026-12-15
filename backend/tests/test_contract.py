from types import SimpleNamespace
from uuid import uuid4
import pytest
from fastapi import HTTPException
from app.auth import Principal, admin
from app.models import AgentConfig
from app.runtime import frame, validate_graph

def config(**kwargs):
    return AgentConfig(name="Guide",instruction="Teach.",model="test",enabled=True,access="authenticated",**kwargs)

def settings():
    return SimpleNamespace(models={"test":"gemini-2.5-flash"},mcp={})

@pytest.mark.asyncio
async def test_admin_denies_regular_user():
    with pytest.raises(HTTPException) as exc:
        await admin(Principal("user",False))
    assert exc.value.status_code==403

def test_cycle_rejected():
    aid=uuid4()
    with pytest.raises(HTTPException):
        validate_graph(str(aid),{str(aid):config(sub_agents=[aid])},settings())

def test_sse_frame():
    assert frame("message",delta="a\nb")=='event: message\ndata: {"delta":"a\\nb"}\n\n'

def test_unknown_tool():
    with pytest.raises(HTTPException):
        validate_graph("a",{"a":config(tools=["unknown"])},settings())

def test_child_permissions():
    aid=uuid4()
    child=config().model_copy(update={"access":"admin"})
    with pytest.raises(HTTPException) as exc:
        validate_graph("a",{"a":config(sub_agents=[aid]),str(aid):child},settings())
    assert exc.value.status_code==403
