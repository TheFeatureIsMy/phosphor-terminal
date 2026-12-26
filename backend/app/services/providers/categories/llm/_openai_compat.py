"""Shared OpenAI-compatible chat completions helper & mixin for LLM adapters."""
from __future__ import annotations

import json as _json
import logging
import time
from typing import Any

import aiohttp

from app.services.system_trust import client_ssl_context

logger = logging.getLogger(__name__)


async def openai_compatible_chat(
    *,
    provider_label: str,
    base_url: str,
    model: str,
    timeout_s: float,
    messages: list[dict[str, Any]],
    api_key: str = "",
    temperature: float = 0.3,
    max_tokens: int = 8192,
    tools: list[dict[str, Any]] | None = None,
    tool_choice: str | dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Send an OpenAI-compatible /chat/completions request with optional native tool-calling."""
    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = tool_choice or "auto"
    timeout = aiohttp.ClientTimeout(total=max(float(timeout_s or 0), 180.0))
    connector = aiohttp.TCPConnector(ssl=client_ssl_context())
    start = time.monotonic()
    async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
        async with session.post(url, headers=headers, json=payload) as resp:
            latency_ms = int((time.monotonic() - start) * 1000)
            body = await resp.text()
            if resp.status != 200:
                raise RuntimeError(f"{provider_label} API error {resp.status}: {body[:200]}")
            data = _json.loads(body)
            choice = (data.get("choices") or [{}])[0]
            msg = choice.get("message") or {}
            content = (msg.get("content") or "").strip()
            reasoning = (msg.get("reasoning_content") or "").strip()
            raw_tool_calls = msg.get("tool_calls") or []
            normalized_calls: list[dict[str, Any]] = []
            for idx, tc in enumerate(raw_tool_calls):
                if not isinstance(tc, dict):
                    continue
                fn = tc.get("function") or {}
                raw_args = fn.get("arguments")
                if isinstance(raw_args, str):
                    try:
                        parsed_args = _json.loads(raw_args) if raw_args.strip() else {}
                    except Exception:
                        parsed_args = {}
                elif isinstance(raw_args, dict):
                    parsed_args = raw_args
                else:
                    parsed_args = {}
                normalized_calls.append({
                    "id": str(tc.get("id") or f"call_{idx}"),
                    "name": str(fn.get("name") or ""),
                    "arguments": parsed_args,
                })

            finish_reason = choice.get("finish_reason")
            tokens_used = data.get("usage", {}).get("total_tokens", 0)
            logger.info(
                "%s chat model=%s latency=%dms tokens=%s finish=%s content_len=%d tool_calls=%d",
                provider_label,
                data.get("model", model),
                latency_ms,
                tokens_used,
                finish_reason,
                len(content),
                len(normalized_calls),
            )
            if not content and not normalized_calls and reasoning:
                if "{" in reasoning and "}" in reasoning:
                    content = reasoning
                else:
                    raise RuntimeError(
                        f"{provider_label} returned empty content (finish_reason={finish_reason}, reasoning_len={len(reasoning)}, max_tokens={max_tokens})"
                    )
            return {
                "content": content,
                "tool_calls": normalized_calls,
                "model": data.get("model", model),
                "latency_ms": latency_ms,
                "tokens_used": tokens_used,
            }


class OpenAICompatibleChatMixin:
    """Provides async chat() over /v1/chat/completions for OpenAI-compatible LLM adapters."""

    config_schema: Any
    provider_name: str

    async def chat(
        self,
        messages: list[dict[str, Any]],
        credentials: dict,
        config: dict,
        temperature: float = 0.3,
        max_tokens: int = 8192,
        tools: list[dict[str, Any]] | None = None,
        tool_choice: str | dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        cfg = self.config_schema.model_validate(config)
        return await openai_compatible_chat(
            provider_label=getattr(self, "provider_name", "LLM").upper(),
            base_url=cfg.base_url,
            model=cfg.model,
            timeout_s=cfg.timeout_s,
            messages=messages,
            api_key=credentials.get("api_key", ""),
            temperature=temperature,
            max_tokens=max_tokens,
            tools=tools,
            tool_choice=tool_choice,
        )


class OpenAICompatibleProviderBase(OpenAICompatibleChatMixin):
    """Shared base for OpenAI-compatible LLM adapters (/models health check + chat)."""

    requires_api_key: bool = True

    async def test_connection(self, credentials: dict, config: dict):
        from app.services.providers.base import HealthCheckResult, ProviderStatus
        from app.services.providers.runtime import RateLimitParser

        api_key = str(credentials.get("api_key") or "").strip()
        if self.requires_api_key and not api_key:
            return HealthCheckResult(
                success=False,
                status=ProviderStatus.ERROR,
                error="api_key required",
                latency_ms=None,
                rate_limit=None,
            )
        cfg = self.config_schema.model_validate(config or {})
        url = f"{cfg.base_url.rstrip('/')}/models"
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        timeout = aiohttp.ClientTimeout(total=float(getattr(cfg, "timeout_s", 10.0) or 10.0))
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.get(url, headers=headers) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    rl = RateLimitParser.parse(dict(resp.headers))
                    if resp.status == 200:
                        return HealthCheckResult(
                            success=True,
                            status=ProviderStatus.ACTIVE,
                            latency_ms=latency,
                            rate_limit=rl,
                        )
                    body = await resp.text()
                    status = ProviderStatus.INACTIVE if resp.status in (401, 403) else ProviderStatus.ERROR
                    return HealthCheckResult(
                        success=False,
                        status=status,
                        latency_ms=latency,
                        error=f"HTTP {resp.status}: {body[:120]}",
                    )
        except Exception as exc:
            return HealthCheckResult(
                success=False,
                status=ProviderStatus.ERROR,
                latency_ms=None,
                error=str(exc)[:200],
            )

    async def fetch_rate_limit(self, credentials: dict, config: dict):
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)
