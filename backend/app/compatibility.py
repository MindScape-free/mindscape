"""Existing MindScape chat/profile contracts, through user-scoped Supabase RLS."""
from typing import Any
from fastapi import APIRouter,Depends,HTTPException,Request,Query
from pydantic import BaseModel,ConfigDict,Field
from .auth import Principal,authenticate

router=APIRouter(prefix="/v1")

class LegacyChat(BaseModel):
    model_config=ConfigDict(extra="forbid")
    id:str=Field(min_length=1,max_length=200,pattern=r"^[a-zA-Z0-9_.:-]+$")
    map_id:str|None=None
    map_title:str=Field(max_length=500)
    title:str=Field(max_length=500)
    messages:list[dict[str,Any]]=Field(max_length=1000)
    weak_tags:list[str]=Field(max_length=1000)
    quiz_history:list[dict[str,Any]]=Field(max_length=1000)
    created_at:str
    updated_at:str
    create:bool=False

class ProfileUpdate(BaseModel):
    model_config=ConfigDict(extra="forbid")
    display_name:str=Field(min_length=1,max_length=80)

async def user_rest(request:Request,method,table,params=None,data=None):
    s=request.app.state.settings
    if not s.publishable_key: raise HTTPException(503,"User data API not configured")
    response=await request.app.state.http.request(method,"/rest/v1/"+table,params=params,json=data,
        headers={"apikey":s.publishable_key,"Authorization":request.headers["Authorization"],"Prefer":"return=representation"})
    if response.status_code==409:raise HTTPException(409,"Conflicting record")
    if not response.is_success:raise HTTPException(403 if response.status_code in (401,403) else 503,"User data request failed")
    return response.json() if response.content else []

@router.get("/chat-sessions")
async def chat_sessions(request:Request,offset:int=Query(0,ge=0),limit:int=Query(100,ge=1,le=100),user:Principal=Depends(authenticate)):
    return await user_rest(request,"GET","chat_sessions",{"select":"*","user_id":"eq."+user.id,"order":"updated_at.desc,id.asc","offset":offset,"limit":limit})

@router.put("/chat-sessions/{sid}")
async def save(sid:str,body:LegacyChat,request:Request,user:Principal=Depends(authenticate)):
    if sid!=body.id:raise HTTPException(422,"Session mismatch")
    payload=body.model_dump(exclude={"id","create","created_at"})
    if body.create:
        try:
            await user_rest(request,"POST","chat_sessions",data={**payload,"id":sid,"user_id":user.id,"created_at":body.created_at})
            return {"id":sid}
        except HTTPException as e:
            if e.status_code!=409:raise
    rows=await user_rest(request,"PATCH","chat_sessions",{"id":"eq."+sid,"user_id":"eq."+user.id},payload)
    if not rows:raise HTTPException(404,"Chat session not found")
    return {"id":sid}

@router.delete("/chat-sessions/{sid}",status_code=204)
async def delete(sid:str,request:Request,user:Principal=Depends(authenticate)):
    await user_rest(request,"DELETE","chat_sessions",{"id":"eq."+sid,"user_id":"eq."+user.id})

@router.get("/users/me/profile")
async def profile(request:Request,user:Principal=Depends(authenticate)):
    rows=await user_rest(request,"GET","users",{"id":"eq."+user.id,"select":"id,display_name,email,photo_url,preferences"})
    if not rows:raise HTTPException(404,"Profile not found")
    return rows[0]

@router.patch("/users/me/profile")
async def update_profile(body:ProfileUpdate,request:Request,user:Principal=Depends(authenticate)):
    name=body.display_name.strip()
    if not name:raise HTTPException(422,"Name required")
    result=await user_rest(request,"POST","rpc/adk_update_profile",data={"p_name":name})
    return {"display_name":result}
