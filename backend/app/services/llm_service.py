"""LLMService — thin facade that selects a provider via ProviderRegistry.

Sub-project 1 of the Provider Adapter Foundation.

Backward-compat exports:
  - LLMResponse (dataclass, used by research pipeline callers)
  - create_llm_service_from_env (factory, used by ai_research router + rag_service)
"""
from __future__ import annotations

import logging
from typing import Any

from app.models.provider_config import ProviderConfig
from app.services.providers.base import ProviderCategory
from app.services.providers.config_service import ProviderConfigService
from app.services.providers.registry import registry

logger = logging.getLogger(__name__)


class LLMResponse:
    """Backward-compat response DTO used by research pipeline callers."""

    def __init__(
        self,
        content: str,
        model: str,
        provider: str,
        tokens_used: int = 0,
        latency_ms: float = 0,
        tool_calls: list[dict[str, Any]] | None = None,
    ) -> None:
        self.content = content
        self.model = model
        self.provider = provider
        self.tokens_used = tokens_used
        self.latency_ms = latency_ms
        self.tool_calls = tool_calls or []


class LLMService:
    def __init__(
        self,
        config_service: ProviderConfigService | None = None,
        tenant_id: int | None = None,
    ) -> None:
        self._config_service = config_service or ProviderConfigService()
        self._tenant_id = tenant_id

    async def list_available(self) -> list[dict[str, Any]]:
        from app.database import SessionLocal
        with SessionLocal() as db:
            rows = self._config_service.list(
                db, category=ProviderCategory.LLM.value, tenant_id=self._tenant_id,
            )
        return [
            {
                "provider": r.provider_name,
                "instance": r.instance_name,
                "active": r.is_active,
                "priority": r.priority,
                "status": r.status,
                "model": (r.config or {}).get("model", ""),
            }
            for r in rows
        ]

    def get_usage_stats(self) -> dict[str, Any]:
        return {"calls": 0, "tokens": 0, "providers": {}}

    def select_candidates(
        self,
        db,
        instance_name: str | None = None,
        provider_name: str | None = None,
        role: str | None = None,
    ) -> list[ProviderConfig]:
        rows = self._config_service.list(
            db,
            category=ProviderCategory.LLM.value,
            enabled_only=True,
            tenant_id=self._tenant_id,
        )
        candidates = [
            r for r in rows
            if r.enabled and (r.credential_status == "configured" or r.provider_name in ("ollama", "local_bridge"))
        ]
        if instance_name:
            matched = [r for r in candidates if r.instance_name == instance_name]
            if matched:
                return matched
        elif provider_name:
            matched = [
                r for r in candidates
                if r.provider_name == provider_name or r.instance_name == provider_name
            ]
            if matched:
                candidates = matched
        if not candidates:
            return []

        def _score(r: ProviderConfig) -> tuple[int, int, int]:
            cfg = r.config or {}
            role_match = 1 if (role and str(cfg.get("routing_role") or "").lower() == role.lower()) else 0
            active_score = 1 if r.is_active else 0
            return (role_match, active_score, int(r.priority or 0))

        candidates.sort(key=_score, reverse=True)
        return candidates

    def select_provider(
        self,
        db,
        instance_name: str | None = None,
        provider_name: str | None = None,
        role: str | None = None,
    ) -> ProviderConfig | None:
        cands = self.select_candidates(db, instance_name=instance_name, provider_name=provider_name, role=role)
        return cands[0] if cands else None

    async def chat(
        self,
        messages: list[dict[str, Any]],
        temperature: float = 0.3,
        max_tokens: int = 4096,
        instance_name: str | None = None,
        provider_name: str | None = None,
        role: str | None = None,
        tools: list[dict[str, Any]] | None = None,
        tool_choice: str | dict[str, Any] | None = None,
    ) -> LLMResponse:
        """Send chat messages to the selected LLM provider with optional tools and automatic failover."""
        import inspect
        from app.database import SessionLocal

        with SessionLocal() as db:
            candidates = self.select_candidates(
                db, instance_name=instance_name, provider_name=provider_name, role=role,
            )

        if not candidates:
            raise RuntimeError("No LLM provider configured. Add one via Settings > LLM Providers.")

        last_exc: Exception | None = None
        for provider_config in candidates:
            adapter = registry.get(ProviderCategory.LLM, provider_config.provider_name)
            if adapter is None or not hasattr(adapter, "chat"):
                continue
            try:
                credentials = self._config_service.decrypt_credentials(provider_config) or {}
            except Exception:
                credentials = {}
            config = provider_config.config or {}
            try:
                sig = inspect.signature(adapter.chat)
                kwargs: dict[str, Any] = {
                    "messages": messages,
                    "credentials": credentials,
                    "config": config,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                }
                if tools and "tools" in sig.parameters:
                    kwargs["tools"] = tools
                if tool_choice is not None and "tool_choice" in sig.parameters:
                    kwargs["tool_choice"] = tool_choice
                result = await adapter.chat(**kwargs)
                return LLMResponse(
                    content=result.get("content", ""),
                    model=result.get("model", ""),
                    provider=provider_config.provider_name,
                    tokens_used=result.get("tokens_used", 0),
                    latency_ms=result.get("latency_ms", 0),
                    tool_calls=result.get("tool_calls") or [],
                )
            except Exception as exc:
                last_exc = exc
                logger.warning(
                    "LLM failover triggered after %s/%s error: %s",
                    provider_config.provider_name,
                    provider_config.instance_name,
                    exc,
                )
        raise last_exc or RuntimeError("All configured LLM providers failed")

    def providers(self) -> list[Any]:
        return [
            registry.get(ProviderCategory.LLM, name)
            for name in registry.list_providers(ProviderCategory.LLM)
        ]


def create_llm_service_from_env(tenant_id: int | None = None) -> LLMService:
    return LLMService(tenant_id=tenant_id)
