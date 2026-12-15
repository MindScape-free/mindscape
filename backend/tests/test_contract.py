from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from app.auth import Principal,admin
from app.models import AgentConfig
from app.runtime import validate_config,frame

@pytest.mark.asyncio
async def test_admin_denies_user():
    with pytest.raises(HTTPException) as exc:
        await admin(Principal("user",False))
    assert exc.value.status_code==403

def test_unknown_model():
    with pytest.raises(HTTPException):
        validate_config(AgentConfig(name="Guide",instruction="Teach",model="unknown"),SimpleNamespace(models={}))

def test_frame():
    assert frame("message",delta="a\nb")=='event: message\ndata: {"delta":"a\\nb"}\n\n'

def test_excluded_tool_config_rejected():
    with pytest.raises(ValueError):
        AgentConfig(name="Guide",instruction="Teach",model="test",tools=["test"])
