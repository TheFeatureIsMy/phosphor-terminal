"""xAI Grok LLM provider adapter (OpenAI-compatible REST API)."""
from __future__ import annotations

from pydantic import BaseModel, Field

from app.services.providers.base import ProviderCategory
from app.services.providers.categories.llm._openai_compat import OpenAICompatibleProviderBase


class XAIGrokConfig(BaseModel):
    base_url: str = Field(default="https://api.x.ai/v1")
    model: str = Field(default="grok-3-mini")
    timeout_s: float = Field(default=15.0)


class XAIGrokProvider(OpenAICompatibleProviderBase):
    category = ProviderCategory.LLM
    provider_name = "xai_grok"
    is_multi_instance = True
    requires_api_key = True
    config_schema = XAIGrokConfig
