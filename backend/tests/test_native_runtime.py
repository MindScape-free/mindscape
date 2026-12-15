from google.adk.agents import Agent
from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_response import LlmResponse
from google.genai import types
import pytest
from app.config import Settings
from app.models import AgentConfig
from app.runtime import Runtime

class FakeLlm(BaseLlm):
    async def generate_content_async(self,llm_request,stream=False):
        yield LlmResponse(content=types.Content(role="model",parts=[types.Part(text="Native ADK reply")]))

@pytest.mark.asyncio
async def test_native_runner(monkeypatch):
    import app.runtime as module
    monkeypatch.setattr(module,"Agent",lambda **kw:Agent(**{**kw,"model":FakeLlm(model="fake")}))
    s=Settings(supabase_url="https://example.supabase.co",service_key="test",models={"test":"gemini-2.5-flash"})
    c=AgentConfig(name="Guide",instruction="Teach",model="test")
    result=[d async for d in Runtime(s).events("abc",c,"user","session","hello","",[],{},{})]
    assert "".join(result)=="Native ADK reply"
