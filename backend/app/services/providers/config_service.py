"""ProviderConfigService — DB CRUD with encryption and uniqueness."""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.models.provider_config import ProviderConfig
from app.schemas.provider_config import (
    LLMConfig,
    ProviderConfigView,
)
from app.services.crypto_service import CryptoService
from app.services.providers.base import ProviderCategory
from app.services.providers.crypto import ProviderSecretCodec

logger = logging.getLogger(__name__)


class DuplicateProviderError(ValueError):
    """Raised on (category, provider_name, instance_name) uniqueness violation."""


class ProviderConfigService:
    def __init__(self, crypto: CryptoService | None = None) -> None:
        self._crypto = crypto or CryptoService()
        self._codec = ProviderSecretCodec(self._crypto)

    def get(
        self, db: Session, row_id: int, tenant_id: int | None = None,
    ) -> ProviderConfig | None:
        q = db.query(ProviderConfig).filter(ProviderConfig.id == row_id)
        if tenant_id is not None:
            q = q.filter(ProviderConfig.tenant_id == tenant_id)
        return q.first()

    def get_by_identity(
        self,
        db: Session,
        category: str,
        provider_name: str,
        instance_name: str | None = None,
        tenant_id: int | None = None,
    ) -> ProviderConfig | None:
        q = db.query(ProviderConfig).filter(
            ProviderConfig.category == category,
            ProviderConfig.provider_name == provider_name,
        )
        if tenant_id is not None:
            q = q.filter(ProviderConfig.tenant_id == tenant_id)
        if category == ProviderCategory.LLM.value:
            q = q.filter(ProviderConfig.instance_name == instance_name)
        else:
            q = q.filter(ProviderConfig.instance_name.is_(None))
        return q.first()

    def list(
        self,
        db: Session,
        category: str | None = None,
        enabled_only: bool = False,
        tenant_id: int | None = None,
    ) -> list[ProviderConfig]:
        q = db.query(ProviderConfig)
        if tenant_id is not None:
            q = q.filter(ProviderConfig.tenant_id == tenant_id)
        if category:
            q = q.filter(ProviderConfig.category == category)
        if enabled_only:
            q = q.filter(ProviderConfig.enabled.is_(True))
        return q.order_by(
            ProviderConfig.category,
            ProviderConfig.is_active.desc(),
            ProviderConfig.priority.desc(),
            ProviderConfig.provider_name,
        ).all()

    def upsert(
        self, db: Session, payload: dict[str, Any], tenant_id: int | None = None,
    ) -> ProviderConfig:
        """Create or update. Pydantic discriminated union validates shape."""
        validated = self._validate_payload(payload)

        category = validated.category
        provider_name = validated.provider_name
        instance_name = validated.instance_name
        credentials_dict = validated.credentials

        existing = self.get_by_identity(
            db, category, provider_name, instance_name, tenant_id=tenant_id,
        )
        if existing is not None:
            raise DuplicateProviderError(
                f"Provider already exists: {category}/{provider_name}"
                + (f"/{instance_name}" if instance_name else "")
            )

        ciphertext = self._codec.encrypt_dict(credentials_dict, tenant_id=tenant_id)
        fields = self._codec.field_names(credentials_dict)
        cred_status = "configured" if credentials_dict else "missing"

        row = ProviderConfig(
            tenant_id=tenant_id,
            category=category,
            provider_name=provider_name,
            instance_name=instance_name,
            config=validated.config,
            credentials_ct=ciphertext,
            credentials_fields=fields,
            enabled=validated.enabled,
            priority=validated.priority,
            status="unknown",
            credential_status=cred_status,
        )
        db.add(row)
        db.flush()
        return row

    def update(
        self, db: Session, row_id: int, payload: dict, tenant_id: int | None = None,
    ) -> ProviderConfig | None:
        """Update an existing config by id. Returns None if not found."""
        row = self.get(db, row_id, tenant_id=tenant_id)
        if row is None:
            return None
        validated = self._validate_payload({
            **payload,
            "category": row.category,
            "provider_name": row.provider_name,
            "instance_name": row.instance_name,
        })
        if "config" in payload and payload["config"] is not None:
            row.config = validated.config
        if "enabled" in payload:
            row.enabled = validated.enabled
        if "priority" in payload:
            row.priority = validated.priority
        creds = validated.credentials
        if creds is not None:
            row.credentials_ct = self._codec.encrypt_dict(creds, tenant_id=row.tenant_id)
            row.credentials_fields = self._codec.field_names(creds)
            row.credential_status = "configured"
        db.flush()
        return row

    def set_primary(
        self, db: Session, row_id: int, tenant_id: int | None = None,
    ) -> ProviderConfig | None:
        """Mark one enabled provider as the primary active route within its category."""
        row = self.get(db, row_id, tenant_id=tenant_id)
        if row is None:
            return None
        siblings = self.list(db, category=row.category, tenant_id=row.tenant_id)
        for sib in siblings:
            sib.is_active = sib.id == row.id
        row.enabled = True
        if row.priority < 100:
            row.priority = 100
        db.flush()
        return row

    def update_routing(
        self,
        db: Session,
        row_id: int,
        *,
        priority: int | None = None,
        is_active: bool | None = None,
        routing_role: str | None = None,
        market_scope: str | None = None,
        tenant_id: int | None = None,
    ) -> ProviderConfig | None:
        """Update routing priority, primary flag, role tag, or market scope on a provider."""
        row = self.get(db, row_id, tenant_id=tenant_id)
        if row is None:
            return None
        if priority is not None:
            row.priority = max(0, min(int(priority), 10_000))
        if is_active is True:
            siblings = self.list(db, category=row.category, tenant_id=row.tenant_id)
            for sib in siblings:
                if sib.id != row.id:
                    sib.is_active = False
            row.is_active = True
        elif is_active is False:
            row.is_active = False
        cfg = dict(row.config or {})
        if routing_role is not None:
            if routing_role == "" or routing_role == "default":
                cfg.pop("routing_role", None)
            else:
                cfg["routing_role"] = routing_role
        if market_scope is not None:
            if market_scope == "" or market_scope == "all":
                cfg.pop("market_scope", None)
            else:
                cfg["market_scope"] = market_scope
        row.config = cfg
        db.flush()
        return row

    def delete(self, db: Session, row_id: int, tenant_id: int | None = None) -> bool:
        row = self.get(db, row_id, tenant_id=tenant_id)
        if row is None:
            return False
        db.delete(row)
        db.flush()
        return True

    def set_enabled(
        self, db: Session, row_id: int, enabled: bool, tenant_id: int | None = None,
    ) -> ProviderConfig | None:
        row = self.get(db, row_id, tenant_id=tenant_id)
        if row is None:
            return None
        row.enabled = enabled
        if not enabled:
            row.status = "disabled"
        db.flush()
        return row

    def decrypt_credentials(self, row: ProviderConfig) -> dict | None:
        return self._codec.decrypt_dict(row.credentials_ct, tenant_id=row.tenant_id)

    def reencrypt_legacy(self, db: Session) -> int:
        """Rewrite rows encrypted with the global key using their tenant key.

        The tenant_id backfill in migration d0c6a2c13d8c does not change the
        ciphertext, so rows written before that migration must be healed once.
        """
        rows = (
            db.query(ProviderConfig)
            .filter(ProviderConfig.tenant_id.isnot(None))
            .filter(ProviderConfig.credentials_ct.isnot(None))
            .all()
        )
        migrated = 0
        for row in rows:
            parsed, source = self._codec.decrypt_dict_with_source(
                row.credentials_ct, tenant_id=row.tenant_id,
            )
            if parsed is None:
                logger.warning(
                    "provider %s credentials cannot be decrypted with tenant or master key",
                    row.id,
                )
                continue
            looks_plaintext = (row.credentials_ct or "").lstrip().startswith("{")
            if source == "master" or looks_plaintext:
                row.credentials_ct = self._codec.encrypt_dict(
                    parsed, tenant_id=row.tenant_id,
                )
                migrated += 1
        db.flush()
        return migrated

    def to_view(self, row: ProviderConfig) -> ProviderConfigView:
        return ProviderConfigView(
            id=row.id,
            category=row.category,
            provider_name=row.provider_name,
            instance_name=row.instance_name,
            enabled=row.enabled,
            is_active=row.is_active,
            priority=row.priority,
            status=row.status,
            credential_status=row.credential_status,
            credentials_fields=row.credentials_fields or [],
            last_sync_at=row.last_sync_at,
            last_error=row.last_error,
            latency_ms=row.latency_ms,
            rate_limit_remaining=row.rate_limit_remaining,
            rate_limit_reset_at=row.rate_limit_reset_at,
            config=row.config or {},
            updated_at=row.updated_at or datetime.now(timezone.utc),
        )

    @staticmethod
    def _validate_payload(payload: dict[str, Any]) -> Any:
        category = payload.get("category")
        if category == ProviderCategory.LLM.value:
            return LLMConfig.model_validate(payload)
        from app.schemas.provider_config import (
            CEXConfig, DeXConfig, NotificationConfig, MarketDataConfig,
            OnchainConfig, SocialConfig, NewsConfig,
        )
        mapping = {
            "cex": CEXConfig, "dex": DeXConfig, "notification": NotificationConfig,
            "market_data": MarketDataConfig, "onchain": OnchainConfig,
            "social": SocialConfig, "news": NewsConfig,
        }
        if category not in mapping:
            raise ValueError(f"Unknown category: {category}")
        return mapping[category].model_validate(payload)
