"""Local OpenAI-compatible runtime / CLI gateway bridge adapter (LiteLLM, vLLM, OneAPI, local CLI proxy)."""
from __future__ import annotations

from pydantic import BaseModel, Field

from app.services.providers.base import ProviderCategory
from app.services.providers.categories.llm._openai_compat import OpenAICompatibleProviderBase


class LocalBridgeConfig(BaseModel):
    base_url: str = Field(default="http://127.0.0.1:4000/v1")
    model: str = Field(default="default")
    timeout_s: float = Field(default=10.0)


class LocalBridgeProvider(OpenAICompatibleProviderBase):
    category = ProviderCategory.LLM
    provider_name = "local_bridge"
    is_multi_instance = True
    requires_api_key = False
    config_schema = LocalBridgeConfig
