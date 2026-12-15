from dataclasses import dataclass
from uuid import UUID
import httpx
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

bearer = HTTPBearer(auto_error=False)

@dataclass(frozen=True)
class Principal:
    id: str
    admin: bool

async def authenticate(request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer)) -> Principal:
    if not credentials:
        raise HTTPException(401, "Bearer token required", headers={"WWW-Authenticate": "Bearer"})
    s, client = request.app.state.settings, request.app.state.http
    try:
        user = await client.get("/auth/v1/user", headers={"apikey": s.service_key, "Authorization": f"Bearer {credentials.credentials}"})
        if user.status_code in (400, 401, 403):
            raise HTTPException(401, "Invalid authentication")
        user.raise_for_status()
        uid = str(UUID(user.json()["id"]))
        if uid in s.admin_ids:
            return Principal(uid, True)
        role = await client.get("/rest/v1/users", params={"select": "is_admin", "id": f"eq.{uid}", "limit": 1},
            headers={"apikey": s.service_key, "Authorization": f"Bearer {s.service_key}"})
        role.raise_for_status()
        rows = role.json()
        return Principal(uid, bool(rows and rows[0].get("is_admin") is True))
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        raise HTTPException(503, "Authentication service unavailable") from None

async def admin(user: Principal = Depends(authenticate)) -> Principal:
    if not user.admin:
        raise HTTPException(403, "Administrator required")
    return user
