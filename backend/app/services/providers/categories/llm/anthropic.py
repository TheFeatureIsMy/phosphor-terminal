"""Anthropic LLM provider adapter with full Messages API & native tool-calling support."""
from __future__ import annotations

import json
import time
from typing import Any

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult,
    ProviderCategory,
    ProviderStatus,
)
from app.services.system_trust import client_ssl_context


class AnthropicConfig(BaseModel):
    model: str = Field(default="claude-sonnet-4-20250514")
    timeout_s: float = Field(default=120.0)


def _to_anthropic_messages(messages: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]]]:
    system_parts: list[str] = []
    converted: list[dict[str, Any]] = []
    for m in messages:
        role = str(m.get("role") or "user")
        content = m.get("content")
        if role == "system":
            if content:
                system_parts.append(str(content))
            continue
        if role == "tool":
            converted.append({
                "role": "user",
                "content": [
                    {
                        "type": "tool_result",
                        "tool_use_id": str(m.get("tool_call_id") or "tool_0"),
                        "content": str(content or ""),
                    }
                ],
            })
            continue
        if role == "assistant" and m.get("tool_calls"):
            blocks: list[dict[str, Any]] = []
            if content:
                blocks.append({"type": "text", "text": str(content)})
            for tc in m["tool_calls"]:
                fn = tc.get("function") if isinstance(tc.get("function"), dict) else tc
                args = fn.get("arguments", {})
                if isinstance(args, str):
                    try:
                        args = json.loads(args)
                    except Exception:
                        args = {}
                blocks.append({
                    "type": "tool_use",
                    "id": str(tc.get("id") or "tool_0"),
                    "name": str(fn.get("name") or ""),
                    "input": args if isinstance(args, dict) else {},
                })
            converted.append({"role": "assistant", "content": blocks})
            continue
        converted.append({"role": "assistant" if role == "assistant" else "user", "content": str(content or "")})
    return "\n\n".join(system_parts), converted


def _to_anthropic_tools(tools: list[dict[str, Any]] | None) -> list[dict[str, Any]] | None:
    if not tools:
        return None
    out: list[dict[str, Any]] = []
    for t in tools:
        fn = t.get("function") if isinstance(t.get("function"), dict) else t
        out.append({
            "name": str(fn.get("name") or ""),
            "description": str(fn.get("description") or ""),
            "input_schema": fn.get("parameters") or {"type": "object", "properties": {}},
        })
    return out


class AnthropicProvider:
    category = ProviderCategory.LLM
    provider_name = "anthropic"
    is_multi_instance = True
    config_schema = AnthropicConfig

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
        api_key = str(credentials.get("api_key") or "").strip()
        if not api_key:
            raise RuntimeError("Anthropic api_key required")
        cfg = self.config_schema.model_validate(config or {})
        system_prompt, anthropic_msgs = _to_anthropic_messages(messages)
        payload: dict[str, Any] = {
            "model": cfg.model,
            "max_tokens": min(max_tokens, 8192),
            "temperature": temperature,
            "messages": anthropic_msgs,
        }
        if system_prompt:
            payload["system"] = system_prompt
        anthropic_tools = _to_anthropic_tools(tools)
        if anthropic_tools:
            payload["tools"] = anthropic_tools

        url = "https://api.anthropic.com/v1/messages"
        headers = {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        timeout = aiohttp.ClientTimeout(total=max(float(cfg.timeout_s or 0), 180.0))
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.post(url, headers=headers, json=payload) as resp:
                latency_ms = int((time.monotonic() - start) * 1000)
                body = await resp.text()
                if resp.status != 200:
                    raise RuntimeError(f"ANTHROPIC API error {resp.status}: {body[:200]}")
                data = json.loads(body)
                text_parts: list[str] = []
                tool_calls: list[dict[str, Any]] = []
                for block in data.get("content") or []:
                    if not isinstance(block, dict):
                        continue
                    if block.get("type") == "text":
                        text_parts.append(str(block.get("text") or ""))
                    elif block.get("type") == "tool_use":
                        tool_calls.append({
                            "id": str(block.get("id") or f"call_{len(tool_calls)}"),
                            "name": str(block.get("name") or ""),
                            "arguments": block.get("input") if isinstance(block.get("input"), dict) else {},
                        })
                usage = data.get("usage") or {}
                tokens_used = int(usage.get("input_tokens") or 0) + int(usage.get("output_tokens") or 0)
                return {
                    "content": "\n".join(text_parts).strip(),
                    "tool_calls": tool_calls,
                    "model": data.get("model", cfg.model),
                    "latency_ms": latency_ms,
                    "tokens_used": tokens_used,
                }

    async def test_connection(self, credentials, config):
        api_key = credentials.get("api_key", "")
        if not api_key:
            return HealthCheckResult(
                success=False, status=ProviderStatus.ERROR, error="api_key required", latency_ms=None, rate_limit=None
            )
        cfg = self.config_schema.model_validate(config)
        url = "https://api.anthropic.com/v1/messages"
        headers = {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        body = {"model": cfg.model, "max_tokens": 1, "messages": [{"role": "user", "content": "ping"}]}
        timeout = aiohttp.ClientTimeout(total=min(cfg.timeout_s, 15.0))
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=aiohttp.TCPConnector(ssl=client_ssl_context())) as session:
                async with session.post(url, headers=headers, json=body) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    if resp.status in (200, 400):
                        return HealthCheckResult(success=True, status=ProviderStatus.ACTIVE, latency_ms=latency, rate_limit=None)
                    text = await resp.text()
                    status = ProviderStatus.INACTIVE if resp.status in (401, 403) else ProviderStatus.ERROR
                    return HealthCheckResult(success=False, status=status, latency_ms=latency, error=f"HTTP {resp.status}: {text[:120]}")
        except Exception as exc:
            return HealthCheckResult(success=False, status=ProviderStatus.ERROR, latency_ms=None, error=str(exc)[:200])

    async def fetch_rate_limit(self, credentials, config):
        return None

    def mask_config(self, config):
        return dict(config)
