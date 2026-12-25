"""Tests for production security hardening: secret redaction, headers, auth rate limit."""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.middleware.error_handler import ErrorHandlerMiddleware
from app.middleware.rate_limiter import RateLimitMiddleware
from app.middleware.security_headers import SecurityHeadersMiddleware
from app.security.secret_redactor import redact_secrets


def test_redact_secrets_scrubs_ak_tokens_and_dsn():
    raw = (
        "ak=LTAI5tAbCdEfGhIjKlMnOpQr "
        "openai=sk-1234567890abcdef1234567890 "
        "Authorization: Bearer supersecrettokenvalue123456 "
        "dsn=postgresql://pulsedesk:UltraSecretPass@postgres:5432/pulsedesk "
        '{"api_secret": "myexchange_secret_999", "private_key": "0xdeadbeef123456"}'
    )
    scrubbed = redact_secrets(raw)
    assert "LTAI5tAbCdEfGhIjKlMnOpQr" not in scrubbed
    assert "sk-1234567890abcdef1234567890" not in scrubbed
    assert "supersecrettokenvalue123456" not in scrubbed
    assert "UltraSecretPass" not in scrubbed
    assert "myexchange_secret_999" not in scrubbed
    assert "0xdeadbeef123456" not in scrubbed
    assert "[REDACTED:ALIYUN_AK]" in scrubbed
    assert "[REDACTED:API_KEY]" in scrubbed


def test_security_headers_and_auth_rate_limit_by_cf_ip():
    app = FastAPI()
    app.add_middleware(ErrorHandlerMiddleware)
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(RateLimitMiddleware, requests_per_minute=100, auth_requests_per_minute=2)

    @app.post("/auth/login")
    def login():
        return {"ok": True}

    @app.get("/health")
    def health():
        return {"status": "ok"}

    client = TestClient(app)

    # First 2 login requests from IP A pass and include security + no-store headers
    for _ in range(2):
        r = client.post("/auth/login", headers={"CF-Connecting-IP": "1.2.3.4"})
        assert r.status_code == 200
        assert r.headers["x-content-type-options"] == "nosniff"
        assert r.headers["x-frame-options"] == "DENY"
        assert r.headers["cache-control"] == "no-store"

    # 3rd login attempt from IP A is blocked with 429
    r3 = client.post("/auth/login", headers={"CF-Connecting-IP": "1.2.3.4"})
    assert r3.status_code == 429

    # IP B is isolated and still allowed
    r_other = client.post("/auth/login", headers={"CF-Connecting-IP": "5.6.7.8"})
    assert r_other.status_code == 200

    # /health stays exempt
    assert client.get("/health", headers={"CF-Connecting-IP": "1.2.3.4"}).status_code == 200
