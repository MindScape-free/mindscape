from google.adk.agents import Agent
from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_response import LlmResponse
from google.genai import types
import pytest
from app.config import Settings
from app.models import AgentConfig
from app.runtime import Runtime

class FakeLlm(BaseLlm):
    async def generate_content_async(self, llm_request, stream=False):
        yield LlmResponse(content=types.Content(role="model", parts=[types.Part(text="Native ADK reply")]))

@pytest.mark.asyncio
async def test_native_runner_and_database_session(tmp_path, monkeypatch):
    import app.runtime as module
    def fake_agent(**kwargs):
        return Agent(**{**kwargs, "model": FakeLlm(model="fake")})
    monkeypatch.setattr(module,"Agent",fake_agent)
    settings=Settings(supabase_url="https://example.supabase.co",service_key="test",data_dir=tmp_path,
                      models={"test":"gemini-2.5-flash"})
    rt=Runtime(settings)
    config=AgentConfig(name="Guide",instruction="Teach",model="test",enabled=True,access="authenticated")
    events=[event async for event in rt.events("abc",{"abc":config},"user-a","session-a","hello","")]
    assert any("Native ADK reply" in event for event in events)
    session=await rt.sessions.get_session(app_name="agent_abc",user_id="user-a",session_id="session-a")
    assert session is not None
    assert await rt.sessions.get_session(app_name="agent_abc",user_id="user-b",session_id="session-a") is None
