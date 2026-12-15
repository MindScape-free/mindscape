"""Optional Stripe subscription integration; never activates from a client redirect."""
import hashlib
import hmac
import json
import os
import time
from datetime import datetime,timezone
from uuid import UUID
import httpx
from fastapi import APIRouter,Depends,HTTPException,Request
from pydantic import BaseModel,Field
from .auth import Principal,authenticate,admin

router=APIRouter(prefix="/v1")

def verify_signature(payload:bytes,header:str,secret:str,now:int|None=None):
    try:
        parts=[v.split("=",1) for v in header.split(",")]
        timestamp=int(next(v for k,v in parts if k=="t"))
        signatures=[v for k,v in parts if k=="v1"]
        expected=hmac.new(secret.encode(),str(timestamp).encode()+b"."+payload,hashlib.sha256).hexdigest()
        if abs((int(time.time()) if now is None else now)-timestamp)>300 or not any(hmac.compare_digest(expected,s) for s in signatures):
            raise ValueError()
        return json.loads(payload)
    except (ValueError,TypeError,StopIteration):
        raise HTTPException(400,"Invalid webhook signature") from None

def db(request:Request): return request.app.state.registry

def enabled():
    if not os.getenv("STRIPE_SECRET_KEY") or not os.getenv("STRIPE_WEBHOOK_SECRET") or not os.getenv("FRONTEND_URL"):
        raise HTTPException(503,"Billing not configured")

async def stripe(request:Request,method,path,*,data=None,params=None,key=None):
    enabled()
    headers={"Authorization":"Bearer "+os.environ["STRIPE_SECRET_KEY"],"Stripe-Version":"2024-06-20"}
    if key: headers["Idempotency-Key"]=key
    response=await request.app.state.stripe.request(method,path,headers=headers,data=data,params=params)
    if not response.is_success: raise HTTPException(502,"Payment provider request failed")
    return response.json()

def iso(value): return datetime.fromtimestamp(value,timezone.utc).isoformat() if value else None

class Price(BaseModel):
    plan_id:UUID
    stripe_price_id:str=Field(pattern=r"^price_[A-Za-z0-9]+$",max_length=100)
    interval:str=Field(pattern=r"^(month|year)$")
    enabled:bool=False

class Checkout(BaseModel):
    price_id:UUID

@router.get("/billing")
async def billing(user:Principal=Depends(authenticate),r=Depends(db)):
    subscriptions=await r.run(r.table("adk_subscriptions").select("id,status,period_end,cancel_at_period_end,price_id").eq("user_id",user.id))
    invoices=await r.run(r.table("adk_invoices").select("id,amount_due,amount_paid,currency,status,hosted_url,created_at").eq("user_id",user.id).order("created_at",desc=True).limit(50))
    return {"configured":bool(os.getenv("STRIPE_SECRET_KEY") and os.getenv("STRIPE_WEBHOOK_SECRET") and os.getenv("FRONTEND_URL")),"subscriptions":subscriptions,"invoices":invoices}

@router.get("/billing/prices")
async def prices(user:Principal=Depends(authenticate),r=Depends(db)):
    return await r.run(r.table("adk_prices").select("id,plan_id,interval,amount_minor,currency,adk_plans!inner(name,enabled)").eq("enabled",True).eq("adk_plans.enabled",True))

@router.get("/admin/billing/prices")
async def admin_prices(user:Principal=Depends(admin),r=Depends(db)):
    return await r.run(r.table("adk_prices").select("*"))

@router.post("/admin/billing/prices")
async def save_price(body:Price,request:Request,user:Principal=Depends(admin),r=Depends(db)):
    remote=await stripe(request,"GET","/prices/"+body.stripe_price_id)
    recurring=remote.get("recurring") or {}
    if not remote.get("active") or recurring.get("interval")!=body.interval or recurring.get("interval_count")!=1 or recurring.get("usage_type")!="licensed" or not isinstance(remote.get("unit_amount"),int):
        raise HTTPException(422,"Price must be active with matching recurring interval")
    rows=await r.run(r.table("adk_prices").upsert({**body.model_dump(mode="json"),"amount_minor":remote["unit_amount"],"currency":remote["currency"]},on_conflict="stripe_price_id"))
    await r.audit(user.id,"billing.price.save",rows[0]["id"])
    return rows[0]

@router.get("/admin/billing/subscriptions")
async def admin_subscriptions(user:Principal=Depends(admin),r=Depends(db)):
    return await r.run(r.table("adk_subscriptions").select("*").order("observed_at",desc=True).limit(100))

@router.post("/billing/checkout")
async def checkout(body:Checkout,request:Request,user:Principal=Depends(authenticate),r=Depends(db)):
    enabled()
    rows=await r.run(r.table("adk_prices").select("stripe_price_id,adk_plans!inner(enabled)").eq("id",str(body.price_id)).eq("enabled",True).eq("adk_plans.enabled",True).limit(1))
    if not rows: raise HTTPException(404,"Price unavailable")
    price=rows[0]["stripe_price_id"]
    customers=await r.run(r.table("adk_billing_customers").select("customer_id").eq("user_id",user.id).limit(1))
    if customers: customer=customers[0]["customer_id"]
    else:
        obj=await stripe(request,"POST","/customers",data={"metadata[user_id]":user.id},key="mindscape-customer-"+user.id)
        customer=obj["id"]
        await r.run(r.table("adk_billing_customers").upsert({"user_id":user.id,"customer_id":customer},on_conflict="user_id"))
    subscriptions=await stripe(request,"GET","/subscriptions",params={"customer":customer,"status":"all","limit":100})
    if subscriptions.get("has_more") or any(x["status"] not in ("canceled","incomplete_expired") for x in subscriptions["data"]):
        raise HTTPException(409,"Manage your existing subscription in the billing portal")
    sessions=await stripe(request,"GET","/checkout/sessions",params={"customer":customer,"status":"open","limit":100})
    if sessions["data"]:
        raise HTTPException(409,"An open checkout already exists")
    base=os.environ["FRONTEND_URL"].rstrip("/")
    result=await stripe(request,"POST","/checkout/sessions",data={"mode":"subscription","customer":customer,
        "line_items[0][price]":price,"line_items[0][quantity]":"1","client_reference_id":user.id,
        "success_url":base+"/profile/billing?checkout=returned","cancel_url":base+"/profile/billing",
        "subscription_data[metadata][user_id]":user.id},key="mindscape-checkout-"+user.id+"-"+str(int(time.time())//1800))
    return {"url":result["url"]}

@router.post("/billing/portal")
async def portal(request:Request,user:Principal=Depends(authenticate),r=Depends(db)):
    enabled()
    rows=await r.run(r.table("adk_billing_customers").select("customer_id").eq("user_id",user.id).limit(1))
    if not rows: raise HTTPException(404,"Billing account not found")
    result=await stripe(request,"POST","/billing_portal/sessions",data={"customer":rows[0]["customer_id"],"return_url":os.environ["FRONTEND_URL"].rstrip("/")+"/profile/billing"})
    return {"url":result["url"]}

@router.post("/billing/webhook")
async def webhook(request:Request,r=Depends(db)):
    enabled()
    chunks=[]; size=0
    async for chunk in request.stream():
        size+=len(chunk)
        if size>1024*1024: raise HTTPException(413,"Webhook too large")
        chunks.append(chunk)
    event=verify_signature(b"".join(chunks),request.headers.get("stripe-signature",""),os.environ["STRIPE_WEBHOOK_SECRET"])
    kind=event.get("type",""); obj=event.get("data",{}).get("object",{})
    if kind.startswith("customer.subscription."): sub_id=obj.get("id")
    elif kind.startswith("invoice."): sub_id=obj.get("subscription")
    elif kind in ("checkout.session.completed","checkout.session.async_payment_succeeded"): sub_id=obj.get("subscription")
    else: return {"received":True}
    if not isinstance(sub_id,str) or not sub_id.startswith("sub_"): return {"received":True}
    seen=await r.run(r.table("adk_billing_events").select("id").eq("id",event["id"]).limit(1))
    if seen: return {"received":True}
    observed=datetime.now(timezone.utc).isoformat()
    sub=await stripe(request,"GET","/subscriptions/"+sub_id,params={"expand[]":"latest_invoice"})
    items=sub["items"]["data"]; item=items[0] if len(items)==1 and not sub["items"].get("has_more") else {}
    price=(item.get("price") or {}).get("id")
    invoice=sub.get("latest_invoice") or {}; paid=isinstance(invoice,dict) and invoice.get("status")=="paid"
    latest_invoice=invoice if isinstance(invoice,dict) and invoice.get("id") else None
    # Store the invoice associated with the verified event, including older invoices.
    if kind.startswith("invoice.") and isinstance(obj.get("id"),str):
        latest_invoice=await stripe(request,"GET","/invoices/"+obj["id"])
    invoice_data=None
    if latest_invoice and latest_invoice.get("customer")==sub["customer"] and latest_invoice.get("subscription")==sub_id:
        invoice_data={"id":latest_invoice["id"],"amount_due":latest_invoice["amount_due"],"amount_paid":latest_invoice["amount_paid"],
            "currency":latest_invoice["currency"],"status":latest_invoice.get("status") or "unknown","hosted_url":latest_invoice.get("hosted_invoice_url"),"created_at":iso(latest_invoice["created"])}
    await r.rpc("adk_billing_sync",dict(p_event=event["id"],p_customer=sub["customer"],p_subscription=sub_id,p_price=price,
        p_status=sub["status"],p_paid=paid,p_period_end=iso(sub.get("current_period_end")),p_cancel=sub["cancel_at_period_end"],p_observed=observed,p_invoice=invoice_data))
    return {"received":True}
