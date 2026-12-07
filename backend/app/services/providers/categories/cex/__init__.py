"""CEX provider registrations."""
from app.services.providers.base import ProviderCategory, ProviderStubBase
from app.services.providers.registry import registry

from app.services.providers.categories.cex.binance import BinanceProvider
from app.services.providers.categories.cex.freqtrade import FreqtradeProvider
from app.services.providers.categories.cex.okx import OKXProvider
from app.services.providers.categories.cex.bybit import BybitProvider
from app.services.providers.categories.cex.bitget import BitgetProvider
from app.services.providers.categories.cex.alpaca import AlpacaProvider
from app.services.providers.categories.cex.longport import LongPortProvider
from app.services.providers.categories.cex.qmt_bridge import QMTBridgeProvider
from app.services.providers.categories.cex.futu import FutuProvider


for _cls in (
    BinanceProvider, FreqtradeProvider,
    OKXProvider, BybitProvider, BitgetProvider,
    AlpacaProvider, LongPortProvider, QMTBridgeProvider, FutuProvider,
):
    registry.register(_cls)
