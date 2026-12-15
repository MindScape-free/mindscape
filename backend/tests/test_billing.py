import hashlib,hmac
import pytest
from fastapi import HTTPException
from app.billing import verify_signature

def test_signature_and_replay():
    raw=b'{"id":"evt_test"}'; secret="whsec_test"; now=1000
    sig=hmac.new(secret.encode(),b"1000."+raw,hashlib.sha256).hexdigest()
    header="t=1000,v1="+sig
    assert verify_signature(raw,header,secret,now)["id"]=="evt_test"
    with pytest.raises(HTTPException): verify_signature(raw+b" ",header,secret,now)
    with pytest.raises(HTTPException): verify_signature(raw,header,secret,1301)
