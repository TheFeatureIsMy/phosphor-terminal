"""Authentication middleware for the AlphaLoop API.

Every HTTP route requires a valid access token unless it is explicitly
allowlisted. WebSocket routes validate short-lived tickets or Bearer headers via
``app.security.ws_auth.authenticate_websocket``.
"""
from __future__ import annotations

from starlette.responses import JSONResponse

from app.config import settings
from app.security.tenant_context import reset_current_tenant, set_current_tenant
from app.security.ws_auth import is_device_session_active
from app.services.auth import decode_token

# Paths that must stay reachable without a token:
# - health probes
# - generated API docs
# - the auth endpoints themselves (login/register/refresh)
PUBLIC_PATHS = {
    "/health",
    "/api/health",
    "/readiness",
    "/api/readiness",
    "/docs",
    "/redoc",
    "/openapi.json",
    "/favicon.ico",
    "/api/v1/billing/plans",
    "/api/v1/billing/webhook",
}
PUBLIC_PREFIXES = ("/auth/",)

_UNAUTHORIZED_BODY = {
    "detail": "Not authenticated",
    "reason_codes": ["authentication_required"],
}


def is_public_path(path: str) -> bool:
    return path in PUBLIC_PATHS or path.startswith(PUBLIC_PREFIXES)


def _extract_bearer(scope) -> str:
    for key, value in scope.get("headers") or []:
        if key == b"authorization":
            raw = value.decode("latin-1").strip()
            if raw.lower().startswith("bearer "):
                return raw[7:].strip()
            return ""
    return ""


class AuthMiddleware:
    """Pure ASGI middleware so request bodies stay untouched."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        # WebSocket handshakes are skipped until a token handshake lands.
        if scope["type"] != "http" or not settings.auth_required:
            await self.app(scope, receive, send)
            return

        if scope.get("method") == "OPTIONS" or is_public_path(scope.get("path", "")):
            await self.app(scope, receive, send)
            return

        token = _extract_bearer(scope)
        payload = decode_token(token) if token else None
        if not payload or payload.get("type") != "access" or "sub" not in payload:
            response = JSONResponse(
                _UNAUTHORIZED_BODY,
                status_code=401,
                headers={"WWW-Authenticate": "Bearer"},
            )
            await response(scope, receive, send)
            return

        if not is_device_session_active(payload.get("sid")):
            response = JSONResponse(
                {"detail": "Session revoked"},
                status_code=401,
                headers={"WWW-Authenticate": "Bearer"},
            )
            await response(scope, receive, send)
            return

        state = scope.setdefault("state", {})
        state["user_id"] = payload["sub"]
        tenant_id = None
        if payload.get("tid"):
            state["tenant_id"] = payload["tid"]
            try:
                tenant_id = int(payload["tid"])
            except (TypeError, ValueError):
                tenant_id = None
        context_token = set_current_tenant(tenant_id)
        try:
            await self.app(scope, receive, send)
        finally:
            reset_current_tenant(context_token)
