"""
Rate limiting middleware for FastAPI with real-IP extraction (Cloudflare / proxy)
and dedicated strict brute-force protection for authentication endpoints.
"""
from __future__ import annotations

import time
from collections import defaultdict
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

_EXEMPT_PATHS = {"/health", "/readiness"}
_AUTH_SENSITIVE_PATHS = {"/auth/login", "/auth/register", "/auth/refresh"}


def resolve_client_ip(request: Request) -> str:
    """Prefer Cloudflare's verified client IP header, then X-Forwarded-For, then socket IP."""
    cf_ip = (request.headers.get("cf-connecting-ip") or "").strip()
    if cf_ip:
        return cf_ip
    xff = (request.headers.get("x-forwarded-for") or "").strip()
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            return first
    return request.client.host if request.client else "unknown"


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(
        self,
        app,
        requests_per_minute: int = 60,
        burst_size: int = 10,
        auth_requests_per_minute: int = 12,
    ):
        super().__init__(app)
        self.requests_per_minute = requests_per_minute
        self.burst_size = burst_size
        self.auth_requests_per_minute = auth_requests_per_minute
        self.requests: dict[str, list[float]] = defaultdict(list)
        self.auth_requests: dict[str, list[float]] = defaultdict(list)

    def _check_bucket(self, bucket: dict[str, list[float]], key: str, limit: int, now: float) -> bool:
        recent = [t for t in bucket.get(key, []) if now - t < 60]
        if recent:
            bucket[key] = recent
        else:
            bucket.pop(key, None)
        if len(recent) >= limit:
            return False
        bucket[key] = recent + [now]
        return True

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if path in _EXEMPT_PATHS:
            return await call_next(request)

        client_ip = resolve_client_ip(request)
        now = time.time()

        if path in _AUTH_SENSITIVE_PATHS:
            if not self._check_bucket(self.auth_requests, client_ip, self.auth_requests_per_minute, now):
                return JSONResponse(
                    status_code=429,
                    content={
                        "detail": "Too many authentication attempts. Please retry later.",
                        "retry_after": 60,
                    },
                    headers={"Retry-After": "60"},
                )

        if not self._check_bucket(self.requests, client_ip, self.requests_per_minute, now):
            return JSONResponse(
                status_code=429,
                content={
                    "detail": "Rate limit exceeded",
                    "retry_after": 60,
                },
                headers={"Retry-After": "60"},
            )

        return await call_next(request)
