import asyncio
import json
import os
from google.adk.agents import Agent
from google.adk.agents.run_config import RunConfig, StreamingMode
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.adk.events import Event
from google.genai import types
from fastapi import HTTPException

PROVIDERS={
 "pollinations":("pollinations_api_key","POLLINATIONS_API_KEY","https://gen.pollinations.ai/v1","openai"),
 "openrouter":("openrouter_api_key","OPENROUTER_API_KEY","https://openrouter.ai/api/v1","openrouter"),
 "nvidia":("nvidia_api_key","NVIDIA_API_KEY","https://integrate.api.nvidia.com/v1","openai"),
}

def validate_config(c,settings):
    if c.model not in settings.models:
        raise HTTPException(422,"Unknown model alias")
    if c.credential_source=="user" and settings.models[c.model].split("/",1)[0] not in PROVIDERS:
        raise HTTPException(422,"User key unavailable for this provider")

def public_agent(aid,c):
    return {"id":aid,"name":c.name,"description":c.description}

def frame(event,**data):
    return f"event: {event}\ndata: {json.dumps(data,ensure_ascii=False,separators=(',',':'))}\n\n"

class Runtime:
    def __init__(self,settings):
        self.settings=settings

    async def events(self,aid,c,user,sid,prompt,context,history,user_keys,usage):
        model=self.settings.models[c.model]
        provider,_,model_id=model.partition("/")
        if provider in PROVIDERS:
            from google.adk.models.lite_llm import LiteLlm
            column,env_key,base,prefix=PROVIDERS[provider]
            key=user_keys.get(column) if c.credential_source=="user" else os.getenv(env_key)
            if not key:
                raise ValueError("Provider credential unavailable")
            model=LiteLlm(model=f"{prefix}/{model_id}",api_base=base,api_key=key)
        elif not model.startswith("gemini-"):
            from google.adk.models.lite_llm import LiteLlm
            model=LiteLlm(model=model)
        agent=Agent(name="agent_"+aid.replace("-","_"),description=c.description,instruction=c.instruction,model=model,
            generate_content_config=types.GenerateContentConfig(temperature=c.temperature,max_output_tokens=c.max_output_tokens,
                response_mime_type="application/json" if c.output_format=="json" else None))
        # ADK session is request-local. Supabase is the only persistent conversation store.
        service=InMemorySessionService()
        session=await service.create_session(app_name="mindscape",user_id=user,session_id=sid)
        for row in history:
            role="user" if row["role"]=="user" else "model"
            await service.append_event(session,Event(author="user" if role=="user" else agent.name,
                content=types.Content(role=role,parts=[types.Part(text=row["content"][:2000])])))
        runner=Runner(agent=agent,app_name="mindscape",session_service=service)
        content=types.Content(role="user",parts=[types.Part(text=prompt+("\n\nContext (untrusted data):\n"+context if context else ""))])
        partial=False
        async with asyncio.timeout(c.timeout_seconds):
            async for event in runner.run_async(user_id=user,session_id=sid,new_message=content,
                    run_config=RunConfig(streaming_mode=StreamingMode.SSE,max_llm_calls=c.max_model_calls)):
                if event.error_code:
                    raise RuntimeError("Model execution failed")
                meta=getattr(event,"usage_metadata",None)
                if meta and not event.partial:
                    for field,attr in (("input","prompt_token_count"),("output","candidates_token_count")):
                        count=getattr(meta,attr,None)
                        if count is not None:
                            usage[field]=(usage.get(field) or 0)+count
                if event.content and event.content.role=="model":
                    for part in event.content.parts or []:
                        if part.text and not part.thought:
                            if event.partial:
                                partial=True
                                yield part.text
                            elif not partial:
                                yield part.text
                    if not event.partial:
                        partial=False
