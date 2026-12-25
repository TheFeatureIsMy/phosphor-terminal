"""Log & error secret redaction to prevent AK / API key / token leaks."""
from __future__ import annotations

import logging
import re

_SECRET_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    # Aliyun AccessKey ID (LTAI...)
    (re.compile(r"\bLTAI[A-Za-z0-9]{12,28}\b"), "[REDACTED:ALIYUN_AK]"),
    # LLM / SaaS prefixed tokens
    (re.compile(r"\b(sk-ant-[A-Za-z0-9_-]{16,}|sk-or-v1-[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9_-]{16,}|xai-[A-Za-z0-9_-]{16,})\b"), "[REDACTED:API_KEY]"),
    # GitHub tokens
    (re.compile(r"\b(ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b"), "[REDACTED:GH_TOKEN]"),
    # Bearer tokens & JWTs
    (re.compile(r"(?i)(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}"), r"\1[REDACTED]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"), "[REDACTED:JWT]"),
    # Database / Redis URL credentials: scheme://user:password@host
    (re.compile(r"((?:postgres(?:ql)?|redis|mysql|mongodb)://[^:\s/@]+:)([^@\s/]+)(@)"), r"\1[REDACTED]\3"),
    # Structured key/value secrets in logs or JSON snippets
    (
        re.compile(
            r'(?i)("?(?:api_key|api_secret|access_key_secret|secret_key|private_key|passphrase|bot_token|webhook_url|refresh_token|encryption_key|password)"?\s*[:=]\s*"?)([^\s",}\]]{6,})("?)'
        ),
        r"\1[REDACTED]\3",
    ),
)


def redact_secrets(text: str) -> str:
    """Scrub known API keys, AKs, tokens, and DSN passwords from any string."""
    if not text:
        return text
    out = text
    for pattern, repl in _SECRET_PATTERNS:
        out = pattern.sub(repl, out)
    return out


class SecretRedactionFilter(logging.Filter):
    """Logging filter that scrubs credentials from formatted log records."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            rendered = record.getMessage()
            scrubbed = redact_secrets(rendered)
            if scrubbed != rendered:
                record.msg = scrubbed
                record.args = ()
            if record.exc_text:
                record.exc_text = redact_secrets(record.exc_text)
        except Exception:
            pass
        return True


def install_log_secret_redaction() -> None:
    """Attach SecretRedactionFilter to root logger and uvicorn loggers once."""
    filt = SecretRedactionFilter()
    for name in ("", "uvicorn", "uvicorn.error", "uvicorn.access", "app"):
        lg = logging.getLogger(name)
        if not any(isinstance(f, SecretRedactionFilter) for f in lg.filters):
            lg.addFilter(filt)
        for handler in lg.handlers:
            if not any(isinstance(f, SecretRedactionFilter) for f in handler.filters):
                handler.addFilter(filt)
