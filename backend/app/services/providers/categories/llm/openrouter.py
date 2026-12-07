"""OpenRouter LLM aggregator adapter (supports API Key & OAuth PKCE token)."""
from __future__ import annotations

from pydantic import BaseModel, Field

from app.services.providers.base import ProviderCategory
from app.services.providers.categories.llm._openai_compat import OpenAICompatibleProviderBase


class OpenRouterConfig(BaseModel):
    base_url: str = Field(default="https://openrouter.ai/api/v1")
    model: str = Field(default="anthropic/claude-sonnet-4")
    timeout_s: float = Field(default=20.0)


class OpenRouterProvider(OpenAICompatibleProviderBase):
    category = ProviderCategory.LLM
    provider_name = "openrouter"
    is_multi_instance = True
    requires_api_key = True
    config_schema = OpenRouterConfig
