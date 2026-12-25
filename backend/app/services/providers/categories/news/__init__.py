"""News provider registrations."""
from app.services.providers.registry import registry

from app.services.providers.categories.news.cryptocompare_news import CryptoCompareNewsProvider
from app.services.providers.categories.news.cryptopanic import CryptoPanicProvider
from app.services.providers.categories.news.cls_cn import CLSNewsProvider
from app.services.providers.categories.news.crypto_rss import CryptoRSSProvider
from app.services.providers.categories.news.finnhub import FinnhubProvider
from app.services.providers.categories.news.tiingo import TiingoProvider


for _cls in (
    CryptoCompareNewsProvider,
    CryptoPanicProvider,
    CLSNewsProvider,
    CryptoRSSProvider,
    FinnhubProvider,
    TiingoProvider,
):
    registry.register(_cls)
