import logging
import os
from uuid import UUID,uuid4
from fastapi import APIRouter,Depends,HTTPException,Request,Query
from .auth import Principal,authenticate

router=APIRouter(prefix="/v1/files")
BUCKET="mindscape-agent-files"
MAX_BYTES=(4 if os.getenv('VERCEL') == '1' or os.getenv('AGENT_SERVERLESS') == 'true' else 10)*1024*1024
MIME={"application/pdf","text/plain","image/png","image/jpeg","image/webp"}
log=logging.getLogger(__name__)

def db(request:Request):return request.app.state.registry

def valid_file(data:bytes,mime:str):
    if not data:return False
    if mime=="application/pdf":return data.startswith(b"%PDF-")
    if mime=="image/png":return data.startswith(b"\x89PNG\r\n\x1a\n")
    if mime=="image/jpeg":return data.startswith(b"\xff\xd8\xff")
    if mime=="image/webp":return data[:4]==b"RIFF" and data[8:12]==b"WEBP"
    if mime=="text/plain":
        try:return "\x00" not in data.decode("utf-8")
        except UnicodeDecodeError:return False
    return False

async def owned(r,uid,fid):
    rows=await r.run(r.table("adk_files").select("*").eq("id",str(fid)).eq("user_id",uid).limit(1))
    if not rows:raise HTTPException(404,"File not found")
    return rows[0]

async def remove(r,row):
    try:
        await r.client.storage.from_(BUCKET).remove([row["path"]])
    except Exception:
        raise HTTPException(503,"Storage cleanup failed") from None
    await r.run(r.table("adk_files").delete().eq("id",row["id"]).eq("user_id",row["user_id"]))

async def purge_files(r,uid):
    rows=await r.run(r.table("adk_files").select("*").eq("user_id",uid))
    for row in rows: await remove(r,row)

@router.get("")
async def list_files(offset:int=Query(0,ge=0),limit:int=Query(50,ge=1,le=100),user:Principal=Depends(authenticate),r=Depends(db)):
    return await r.run(r.table("adk_files").select("id,thread_id,name,mime_type,size_bytes,status,created_at").eq("user_id",user.id).order("created_at",desc=True).range(offset,offset+limit-1))

@router.post("",status_code=201)
async def upload(request:Request,name:str=Query(min_length=1,max_length=255),thread_id:UUID|None=None,user:Principal=Depends(authenticate),r=Depends(db)):
    mime=request.headers.get("content-type","").split(";")[0].strip().lower()
    if mime not in MIME:raise HTTPException(415,"Unsupported file type")
    if thread_id:await r.owner_thread(user.id,str(thread_id))
    data=bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk)>MAX_BYTES:raise HTTPException(413,"File too large")
        data.extend(chunk)
    content=bytes(data)
    if not valid_file(content,mime):raise HTTPException(422,"Invalid file content")
    fid=str(uuid4());path=user.id+"/"+fid
    ok=await r.rpc("adk_reserve_file",dict(p_user=user.id,p_id=fid,p_thread=str(thread_id) if thread_id else None,p_path=path,p_name=name,p_mime=mime,p_size=len(content)))
    if not ok:raise HTTPException(409,"File quota exceeded or thread unavailable")
    try:
        await r.client.storage.from_(BUCKET).upload(path,content,{"content-type":mime,"upsert":"false"})
        rows=await r.run(r.table("adk_files").update({"status":"ready"}).eq("id",fid).eq("user_id",user.id))
        if not rows:raise RuntimeError("File reservation missing")
        return {"id":fid,"name":name,"size_bytes":len(content),"mime_type":mime}
    except Exception:
        # Pending metadata is retained when cleanup fails, so the object remains discoverable.
        try:await remove(r,{"id":fid,"path":path,"user_id":user.id})
        except Exception:log.warning("file cleanup pending id=%s",fid)
        raise HTTPException(503,"Upload failed") from None

@router.get("/{fid}/download")
async def download(fid:UUID,user:Principal=Depends(authenticate),r=Depends(db)):
    row=await owned(r,user.id,fid)
    if row["status"]!="ready":raise HTTPException(409,"File not ready")
    try:
        result=await r.client.storage.from_(BUCKET).create_signed_url(row["path"],60,{"download":True})
        return {"url":result["signedURL"],"expires_in":60}
    except Exception:raise HTTPException(503,"Download unavailable") from None

@router.delete("/{fid}",status_code=204)
async def delete(fid:UUID,user:Principal=Depends(authenticate),r=Depends(db)):
    await remove(r,await owned(r,user.id,fid))
