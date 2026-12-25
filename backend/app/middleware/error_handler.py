"""
Global error handling middleware for FastAPI.
Scrubs secrets from logs and never exposes raw exception text in production.
"""
from __future__ import annotations

import logging
import uuid
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings
from app.security.secret_redactor import redact_secrets

logger = logging.getLogger(__name__)


class ErrorHandlerMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        try:
            return await call_next(request)
        except Exception as exc:
            error_id = uuid.uuid4().hex[:10]
            safe_msg = redact_secrets(str(exc))
            logger.error(
                "[ERROR:%s] %s %s: %s",
                error_id,
                request.method,
                request.url.path,
                safe_msg,
                exc_info=settings.app_env != "production",
            )

            body: dict[str, str] = {
                "detail": "Internal server error",
                "error_id": error_id,
            }
            if settings.app_env != "production":
                body["message"] = safe_msg

            return JSONResponse(status_code=500, content=body)
