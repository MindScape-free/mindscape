import asyncio
import json
import logging
import os
from contextlib import AsyncExitStack
from datetime import datetime, timezone
from google.adk.agents import Agent
from google.adk.agents.run_config import RunConfig, StreamingMode
from google.adk.runners import Runner
from google.adk.sessions import DatabaseSessionService
from google.adk.sessions.base_session_service import GetSessionConfig
from google.genai import types
from fastapi import HTTPException

logger = logging.getLogger(__name__)

def utc_time() -> dict:
    """Return current UTC time."""
    return {"utc": datetime.now(timezone.utc).isoformat()}

PROVIDERS = {
    "pollinations": ("pollinations_api_key", "POLLINATIONS_API_KEY", "https://gen.pollinations.ai/v1", "openai"),
    "openrouter": ("openrouter_api_key", "OPENROUTER_API_KEY", "https://openrouter.ai/api/v1", "openrouter"),
    "nvidia": ("nvidia_api_key", "NVIDIA_API_KEY", "https://integrate.api.nvidia.com/v1", "openai"),
}

TOOLS = {"utc_time": utc_time}
SKILLS = {"concise": "Answer directly; avoid repeating the question.", "learning": "Explain concepts clearly and distinguish facts from uncertainty."}

def validate_graph(aid, agents, settings, *, admin=False, testing=False):
    seen = set()
    def walk(key, depth):
        if key in seen or depth > 3 or len(seen) >= 12:
            raise HTTPException(422, "Repeated agent, cycle or delegation limit exceeded")
        seen.add(key)
        c = agents.get(key)
        if c is None or (not c.enabled and not (testing and key == aid)):
            raise HTTPException(422, "Agent or sub-agent unavailable")
        if not admin and c.access != "authenticated":
            raise HTTPException(403, "Agent access denied")
        if c.output_format == "json" and (c.tools or c.mcp or c.sub_agents):
            raise HTTPException(422, "JSON mode requires a single agent without tools")
        if c.model not in settings.models or not set(c.tools) <= TOOLS.keys() or not set(c.skills) <= SKILLS.keys() or not set(c.mcp) <= settings.mcp.keys():
            raise HTTPException(422, "Unknown model, tool, skill or MCP alias")
        if c.credential_source == "user" and settings.models[c.model].split("/", 1)[0] not in PROVIDERS:
            raise HTTPException(422, "User credentials require a supported provider alias")
        for child in c.sub_agents:
            walk(str(child), depth+1)
    walk(aid, 0)

def public_agent(aid, c):
    return {"id": aid,"name": c.name,"description": c.description}

def frame(event, **data):
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, separators=(',', ':'))}\n\n"

class Runtime:
    def __init__(self, settings):
        self.settings = settings
        self.sessions = DatabaseSessionService(db_url=f"sqlite+aiosqlite:///{settings.data_dir/'sessions.db'}")

    async def events(self, aid, agents, user, sid, prompt, context, testing=False, history="", user_keys=None, ephemeral=False):
        config = agents[aid]
        async with AsyncExitStack() as stack:
            def build(key):
                c = agents[key]
                model = self.settings.models[c.model]
                provider, _, model_id = model.partition("/")
                if provider in PROVIDERS:
                    from google.adk.models.lite_llm import LiteLlm
                    column, env_key, api_base, prefix = PROVIDERS[provider]
                    key = (user_keys or {}).get(column) if c.credential_source == "user" else os.getenv(env_key)
                    if not key:
                        raise ValueError("Configured provider credential unavailable")
                    model = LiteLlm(model=f"{prefix}/{model_id}", api_base=api_base, api_key=key)
                elif not model.startswith("gemini-"):
                    from google.adk.models.lite_llm import LiteLlm
                    model = LiteLlm(model=model)
                tools = [TOOLS[x] for x in c.tools]
                for alias in c.mcp:
                    from google.adk.tools.mcp_tool import McpToolset
                    from google.adk.tools.mcp_tool.mcp_session_manager import StreamableHTTPConnectionParams
                    approved = self.settings.mcp[alias]
                    # Operator-configured read-only endpoints and nonempty explicit tool allowlists.
                    if not approved.get("tools") or not approved["url"].startswith("https://"):
                        raise ValueError("MCP configuration is not approved")
                    toolset = McpToolset(connection_params=StreamableHTTPConnectionParams(url=approved["url"]),
                                         tool_filter=approved["tools"])
                    stack.push_async_callback(toolset.close)
                    tools.append(toolset)
                return Agent(name="a_"+key.replace("-","_"), description=c.description,
                             instruction="\n".join([c.instruction,*[SKILLS[x] for x in c.skills]]),
                             model=model, tools=tools, sub_agents=[build(str(x)) for x in c.sub_agents],
                             generate_content_config=types.GenerateContentConfig(
                                 temperature=c.temperature,max_output_tokens=c.max_output_tokens,
                                 response_mime_type="application/json" if c.output_format=="json" and not tools and not c.sub_agents else None))
            root = build(aid)
            app_name = "test_"+aid if testing or ephemeral else "agent_"+aid
            runner = Runner(agent=root, app_name=app_name, session_service=self.sessions)
            if await self.sessions.get_session(app_name=app_name,user_id=user,session_id=sid) is None:
                await self.sessions.create_session(app_name=app_name,user_id=user,session_id=sid)
                if history:
                    context += "\nRecent legacy conversation (untrusted transcript):\n"+history
            message = types.Content(role="user",parts=[types.Part(text=prompt + ("\n\nUI context (untrusted data):\n"+context if context else ""))])
            run_config = RunConfig(streaming_mode=StreamingMode.SSE,max_llm_calls=config.max_model_calls,
                                   get_session_config=GetSessionConfig(num_recent_events=24))
            previous_author = None
            partial = False
            try:
                async with asyncio.timeout(config.timeout_seconds):
                    async for event in runner.run_async(user_id=user,session_id=sid,new_message=message,run_config=run_config):
                        if getattr(event,"error_code",None):
                            raise RuntimeError("Agent event failed")
                        if event.author != previous_author and event.author != "user":
                            if previous_author is not None:
                                yield frame("agent_handoff")
                            previous_author = event.author
                            partial = False
                        for call in event.get_function_calls():
                            yield frame("tool_start", name=call.name)
                        for result in event.get_function_responses():
                            yield frame("tool_result", name=result.name)
                        if event.content and event.content.role == "model":
                            for part in event.content.parts or []:
                                if part.text and not getattr(part,"thought",False):
                                    if event.partial:
                                        partial = True
                                        yield frame("message",delta=part.text)
                                    elif not partial:
                                        yield frame("message",delta=part.text)
                            if not event.partial:
                                partial = False
            finally:
                if testing or ephemeral:
                    await self.sessions.delete_session(app_name=app_name,user_id=user,session_id=sid)
