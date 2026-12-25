"""On-chain provider registrations."""
from app.services.providers.registry import registry

from app.services.providers.categories.onchain.glassnode import GlassnodeProvider
from app.services.providers.categories.onchain.cryptoquant import CryptoQuantProvider
from app.services.providers.categories.onchain.whale_alert import WhaleAlertProvider
from app.services.providers.categories.onchain.defillama import DefiLlamaOnchainProvider


for _cls in (GlassnodeProvider, CryptoQuantProvider, WhaleAlertProvider, DefiLlamaOnchainProvider):
    registry.register(_cls)
