"""Authorization dependencies layered on top of AuthMiddleware."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.user import User
from app.services.auth import decode_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login", auto_error=False)


def get_current_tenant_id(request: Request) -> str | None:
    """Tenant id from AuthMiddleware, falling back to the Bearer token.

    Some routers under /auth are public at the middleware layer but still accept
    an optional token (e.g. /auth/members); decode the token there.
    """
    tenant_id = getattr(request.state, "tenant_id", None)
    if tenant_id:
        return tenant_id
    header = request.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        payload = decode_token(header[7:].strip())
        if payload and payload.get("type") == "access":
            return payload.get("tid")
    return None


def get_optional_user(
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    if not token:
        return None
    payload = decode_token(token)
    if not payload or payload.get("type") != "access" or "sub" not in payload:
        return None
    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError):
        return None
    sid = payload.get("sid")
    if sid:
        from app.models.tenant import DeviceSession
        session = db.get(DeviceSession, sid)
        now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
        if (
            session is None
            or session.revoked_at is not None
            or (session.expires_at is not None and session.expires_at < now_naive)
        ):
            return None
    return db.get(User, user_id)


def require_superuser(user: User | None = Depends(get_optional_user)) -> User | None:
    """Protect instance-level configuration.

    Tests and local runs with AUTH_REQUIRED=false skip the check; with auth on,
    only the bootstrap/admin account may change platform-wide system settings
    or plans.
    """
    if not settings.auth_required:
        return None
    if user is None or not user.is_superuser:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Superuser privileges required",
        )
    return user


def require_tenant_admin(
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> User | None:
    """Allow platform superusers or verified tenant owners/admins.

    Non-admin members, viewers, and bare users without a tenant owner/admin
    membership receive HTTP 403.
    """
    if not settings.auth_required:
        return None
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tenant admin privileges required",
        )
    if user.is_superuser:
        return user

    tid = parse_tenant_int(get_current_tenant_id(request))
    header = request.headers.get("authorization", "")
    role = None
    if header.lower().startswith("bearer "):
        payload = decode_token(header[7:].strip())
        if payload:
            role = payload.get("role")
            if tid is None:
                tid = parse_tenant_int(payload.get("tid"))

    if tid is not None and role in ("owner", "admin"):
        from app.models.tenant import Membership
        member = (
            db.query(Membership)
            .filter(Membership.user_id == user.id, Membership.tenant_id == tid)
            .first()
        )
        if member is not None and member.role in ("owner", "admin"):
            return user

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Tenant owner or admin privileges required",
    )


def parse_tenant_int(raw: str | int | None) -> int | None:
    try:
        return int(raw) if raw is not None else None
    except (TypeError, ValueError):
        return None


def require_trader_role(
    request: Request,
    user: User | None = Depends(get_optional_user),
) -> User | None:
    """Block anonymous or viewer-only accounts from trading/risk write actions."""
    if not settings.auth_required:
        return None
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    if user.is_superuser:
        return user
    header = request.headers.get("authorization", "")
    role = None
    if header.lower().startswith("bearer "):
        payload = decode_token(header[7:].strip())
        if payload:
            role = payload.get("role")
    if role == "viewer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewer role cannot modify trading or risk controls",
        )
    return user


def require_platform_admin(user: User | None = Depends(get_optional_user)) -> User | None:
    """Global Freqtrade-derived data is not tenant-scoped yet.

    Until execution isolation lands, only the bootstrap/platform admin may read
    or control the shared Freqtrade runtime.
    """
    if not settings.auth_required:
        return None
    if user is None or not user.is_superuser:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Execution isolation pending; platform admin required",
        )
    return user
