"""Market data provider registrations."""
from app.services.providers.registry import registry

from app.services.providers.categories.market_data.kline import KlineProvider
from app.services.providers.categories.market_data.orderbook import OrderbookProvider
from app.services.providers.categories.market_data.funding import FundingProvider
from app.services.providers.categories.market_data.oi import OIProvider
from app.services.providers.categories.market_data.ths_ifind import THSiFindProvider


for _cls in (KlineProvider, OrderbookProvider, FundingProvider, OIProvider, THSiFindProvider):
    registry.register(_cls)
