"""Canonical multi-market sector / industry taxonomy, attribution, and breadth aggregation."""
from __future__ import annotations

from typing import Any

SECTOR_CATALOG: list[dict[str, Any]] = [
    # Crypto
    {
        "id": "crypto_ai_depin",
        "name": "AI 算力与 DePIN",
        "market_id": "crypto",
        "description": "去中心化算力网络、AI Agent 基础设施与分布式存储渲染赛道。",
        "benchmark_symbol": "TAO/USDT",
        "tickers": ["TAO/USDT", "NEAR/USDT", "INJ/USDT", "RENDER/USDT", "FET/USDT", "AKT/USDT", "AR/USDT", "FIL/USDT"],
        "keywords": ("TAO", "NEAR", "RNDR", "RENDER", "FET", "AGIX", "OCEAN", "AKT", "ARKM", "WLD", "IO", "ATH", "GRT", "FIL", "AR", "INJ"),
    },
    {
        "id": "crypto_l1",
        "name": "Layer1 公链核心",
        "market_id": "crypto",
        "description": "高吞吐底层公链、模块化清算层与核心主流资产基准。",
        "benchmark_symbol": "BTC/USDT",
        "tickers": ["BTC/USDT", "ETH/USDT", "SOL/USDT", "SUI/USDT", "AVAX/USDT", "TON/USDT", "ADA/USDT", "APT/USDT", "DOT/USDT", "SEI/USDT"],
        "keywords": ("BTC", "ETH", "SOL", "SUI", "AVAX", "TON", "ADA", "APT", "DOT", "SEI", "BNB", "TIA", "ATOM", "TRX", "LTC", "BCH", "XRP"),
    },
    {
        "id": "crypto_defi_infra",
        "name": "DeFi 与预言机基础设施",
        "market_id": "crypto",
        "description": "去中心化借贷、永续 DEX、跨链桥与价格预言机核心协议。",
        "benchmark_symbol": "LINK/USDT",
        "tickers": ["LINK/USDT", "UNI/USDT", "AAVE/USDT", "ARB/USDT", "OP/USDT", "ENA/USDT", "PENDLE/USDT", "LDO/USDT"],
        "keywords": ("LINK", "UNI", "AAVE", "ARB", "OP", "ENA", "PENDLE", "LDO", "MKR", "CRV", "SNX", "GMX", "DYDX", "RUNE", "PYTH", "JUP"),
    },
    {
        "id": "crypto_meme",
        "name": "高弹性 Meme 赛道",
        "market_id": "crypto",
        "description": "高换手社群共识与情绪动量驱动的高 Beta 波动资产。",
        "benchmark_symbol": "DOGE/USDT",
        "tickers": ["DOGE/USDT", "PEPE/USDT", "WIF/USDT", "SHIB/USDT", "BONK/USDT", "FLOKI/USDT"],
        "keywords": ("DOGE", "PEPE", "WIF", "SHIB", "BONK", "FLOKI", "BOME", "POPCAT", "TRUMP", "NEIRO", "MEME", "TURBO"),
    },
    # A-Share
    {
        "id": "a_ai_semi",
        "name": "AI 算力与半导体",
        "market_id": "a_share",
        "description": "国产光模块、AI 芯片、晶圆代工与半导体设备产业链。",
        "benchmark_symbol": "588000.SH",
        "tickers": ["688981.SH", "688256.SH", "300308.SZ", "300502.SZ", "002371.SZ", "688041.SH", "601138.SH", "588000.SH"],
        "keywords": ("688981", "688256", "300308", "300502", "002371", "688041", "601138", "588000"),
    },
    {
        "id": "a_nev_battery",
        "name": "新能源与锂电智驾",
        "market_id": "a_share",
        "description": "动力电池、逆变器光储、整车新能源与智能驾驶龙头。",
        "benchmark_symbol": "516160.SH",
        "tickers": ["300750.SZ", "002594.SZ", "300274.SZ", "601012.SH", "601127.SH", "516160.SH"],
        "keywords": ("300750", "002594", "300274", "601012", "601127", "516160", "515790"),
    },
    {
        "id": "a_finance_broker",
        "name": "金融证券与高股息银行",
        "market_id": "a_share",
        "description": "互联网券商、保险权重与低估值红利银行板块。",
        "benchmark_symbol": "600036.SH",
        "tickers": ["300059.SZ", "600030.SH", "601318.SH", "600036.SH", "000001.SZ", "601398.SH"],
        "keywords": ("300059", "600030", "601318", "600036", "000001.SZ", "601398"),
    },
    {
        "id": "a_consumer_core",
        "name": "大消费与白马龙头",
        "market_id": "a_share",
        "description": "高端白酒、白色家电、医疗器械与沪深核心蓝筹资产。",
        "benchmark_symbol": "600519.SH",
        "tickers": ["600519.SH", "000858.SZ", "000333.SZ", "000651.SZ", "300760.SZ", "510300.SH"],
        "keywords": ("600519", "000858", "000333", "000651", "300760", "510300"),
    },
    # US Stock
    {
        "id": "us_ai_semi",
        "name": "AI 算力与半导体",
        "market_id": "us_stock",
        "description": "GPU 算力芯片、先进晶圆代工、HBM 存储与半导体 ETF。",
        "benchmark_symbol": "NVDA",
        "tickers": ["NVDA", "AMD", "TSM", "AVGO", "SMH", "SOXX", "ARM", "MU"],
        "keywords": ("NVDA", "AMD", "TSM", "AVGO", "SMH", "SOXX", "ARM", "MU", "INTC", "QCOM", "MRVL", "ASML"),
    },
    {
        "id": "us_bigtech_cloud",
        "name": "大模型与云软件",
        "market_id": "us_stock",
        "description": "超大规模云厂、企业级 AI SaaS 平台与端侧生态龙头。",
        "benchmark_symbol": "QQQ",
        "tickers": ["MSFT", "META", "AAPL", "GOOGL", "AMZN", "PLTR", "NFLX", "QQQ"],
        "keywords": ("MSFT", "META", "AAPL", "GOOGL", "GOOG", "AMZN", "PLTR", "NFLX", "QQQ", "CRM", "SNOW", "ORCL"),
    },
    {
        "id": "us_ev_autonomy",
        "name": "新能源与 Robotaxi",
        "market_id": "us_stock",
        "description": "智能电动车、自动驾驶 FSD、储能与具身机器人赛道。",
        "benchmark_symbol": "TSLA",
        "tickers": ["TSLA", "RIVN", "UBER"],
        "keywords": ("TSLA", "RIVN", "LCID", "UBER"),
    },
    {
        "id": "us_macro_etf",
        "name": "宏观宽基与避险 ETF",
        "market_id": "us_stock",
        "description": "美股大盘指数、长久期美债与黄金商品跨资产轮动锚定。",
        "benchmark_symbol": "SPY",
        "tickers": ["SPY", "QQQ", "GLD", "TLT"],
        "keywords": ("SPY", "IVV", "VOO", "DIA", "IWM", "GLD", "TLT", "SLV", "USO"),
    },
    # HK Stock
    {
        "id": "hk_internet",
        "name": "科网互联网平台",
        "market_id": "hk_stock",
        "description": "港股核心社交电商、本地生活、短视频与恒生科技龙头。",
        "benchmark_symbol": "00700.HK",
        "tickers": ["00700.HK", "09988.HK", "03690.HK", "01024.HK", "09618.HK", "09999.HK", "03033.HK"],
        "keywords": ("00700", "09988", "03690", "01024", "09618", "09999", "03033"),
    },
    {
        "id": "hk_smart_ev_hw",
        "name": "智能汽车与消费硬件",
        "market_id": "hk_stock",
        "description": "港股新能源汽车新势力、人形机器人生态与智能终端硬件。",
        "benchmark_symbol": "01810.HK",
        "tickers": ["01810.HK", "01211.HK", "02015.HK", "09868.HK", "09866.HK"],
        "keywords": ("01810", "01211", "02015", "09868", "09866"),
    },
    {
        "id": "hk_semi_energy",
        "name": "港股硬科技与高股息",
        "market_id": "hk_stock",
        "description": "晶圆制造、能源央企红利及恒生宽基指数。",
        "benchmark_symbol": "02800.HK",
        "tickers": ["00981.HK", "00883.HK", "02800.HK"],
        "keywords": ("00981", "00883", "02800", "00941"),
    },
]

_SECTOR_BY_ID: dict[str, dict[str, Any]] = {s["id"]: s for s in SECTOR_CATALOG}

_EXACT_SYMBOL_SECTOR: dict[str, str] = {}
for _sec in SECTOR_CATALOG:
    for _t in _sec["tickers"]:
        _EXACT_SYMBOL_SECTOR.setdefault(_t.upper(), _sec["id"])


def get_sectors_for_market(market_id: str = "all") -> list[dict[str, Any]]:
    """Return sector definitions filtered by market_id (or all markets)."""
    mkt = (market_id or "all").lower()
    rows = SECTOR_CATALOG if mkt == "all" else [s for s in SECTOR_CATALOG if s["market_id"] == mkt]
    return [
        {
            "id": s["id"],
            "name": s["name"],
            "market_id": s["market_id"],
            "description": s["description"],
            "benchmark_symbol": s["benchmark_symbol"],
            "tickers": list(s["tickers"]),
        }
        for s in rows
    ]


def get_sector_meta(sector_id: str | None) -> dict[str, Any] | None:
    if not sector_id or sector_id.lower() in ("all", "none", ""):
        return None
    return _SECTOR_BY_ID.get(sector_id.lower()) or _SECTOR_BY_ID.get(sector_id)


def resolve_symbol_sector(symbol: str, market_id: str | None = None) -> tuple[str, str]:
    """Map any symbol into canonical (sector_id, sector_name)."""
    sym_u = (symbol or "").strip().upper()
    if sym_u in _EXACT_SYMBOL_SECTOR:
        sec = _SECTOR_BY_ID[_EXACT_SYMBOL_SECTOR[sym_u]]
        return sec["id"], sec["name"]

    base = sym_u.split("/", 1)[0].split(".", 1)[0]
    mkt = (market_id or "").lower()
    for sec in SECTOR_CATALOG:
        if mkt and mkt != "all" and sec["market_id"] != mkt:
            continue
        for kw in sec["keywords"]:
            if sym_u.startswith(kw) or base == kw:
                return sec["id"], sec["name"]

    # Fallback generic buckets by asset market
    fallback_names = {
        "crypto": ("crypto_other", "加密综合赛道"),
        "a_share": ("a_other", "A 股综合板块"),
        "us_stock": ("us_other", "美股综合板块"),
        "hk_stock": ("hk_other", "港股综合板块"),
    }
    return fallback_names.get(mkt, ("other", "跨市场综合"))


def enrich_items_with_sector(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return copy/updated items annotated with sector_id and sector_name."""
    out: list[dict[str, Any]] = []
    for item in items:
        row = dict(item)
        if not row.get("sector_id") or not row.get("sector_name"):
            sid, sname = resolve_symbol_sector(str(row.get("symbol") or ""), str(row.get("market_id") or ""))
            row["sector_id"] = sid
            row["sector_name"] = sname
        out.append(row)
    return out


def filter_items_by_sector(items: list[dict[str, Any]], sector_id: str | None) -> list[dict[str, Any]]:
    """Filter snapshot/candidate items by sector_id (no-op when empty or 'all')."""
    enriched = enrich_items_with_sector(items)
    sid = (sector_id or "all").strip().lower()
    if not sid or sid == "all":
        return enriched
    sec_meta = get_sector_meta(sid)
    explicit_tickers = {t.upper() for t in sec_meta["tickers"]} if sec_meta else set()
    return [
        it
        for it in enriched
        if str(it.get("sector_id") or "").lower() == sid or str(it.get("symbol") or "").upper() in explicit_tickers
    ]


def compute_breadth_and_heatmap(items: list[dict[str, Any]]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Compute cross-market breadth statistics and sector rotation heatmap."""
    enriched = enrich_items_with_sector(items)
    total = len(enriched)
    adv = sum(1 for it in enriched if float(it.get("change_24h_pct") or 0.0) > 0.05)
    dec = sum(1 for it in enriched if float(it.get("change_24h_pct") or 0.0) < -0.05)
    flat = max(0, total - adv - dec)
    avg_chg = (
        round(sum(float(it.get("change_24h_pct") or 0.0) for it in enriched) / total, 2)
        if total
        else 0.0
    )
    total_vol = round(sum(float(it.get("quote_volume_24h") or 0.0) for it in enriched), 2)

    groups: dict[str, dict[str, Any]] = {}
    for it in enriched:
        sid = str(it.get("sector_id") or "other")
        sname = str(it.get("sector_name") or sid)
        mkt = str(it.get("market_id") or "crypto")
        bucket = groups.setdefault(
            sid,
            {
                "sector_id": sid,
                "sector_name": sname,
                "market_id": mkt,
                "items": [],
            },
        )
        bucket["items"].append(it)

    heatmap: list[dict[str, Any]] = []
    for g in groups.values():
        rows = g["items"]
        n = len(rows)
        if n == 0:
            continue
        sec_adv = sum(1 for r in rows if float(r.get("change_24h_pct") or 0.0) > 0.05)
        sec_dec = sum(1 for r in rows if float(r.get("change_24h_pct") or 0.0) < -0.05)
        sec_avg = round(sum(float(r.get("change_24h_pct") or 0.0) for r in rows) / n, 2)
        sec_vol = round(sum(float(r.get("quote_volume_24h") or 0.0) for r in rows), 2)
        sec_vr = round(sum(float(r.get("volume_ratio") or 1.0) for r in rows) / n, 2)
        sorted_leaders = sorted(
            rows,
            key=lambda x: float(x.get("score") if x.get("score") is not None else x.get("change_24h_pct") or 0.0),
            reverse=True,
        )
        heatmap.append(
            {
                "sector_id": g["sector_id"],
                "sector_name": g["sector_name"],
                "market_id": g["market_id"],
                "count": n,
                "advancers": sec_adv,
                "decliners": sec_dec,
                "avg_change_pct": sec_avg,
                "total_volume_24h": sec_vol,
                "avg_volume_ratio": sec_vr,
                "leaders": [
                    {
                        "symbol": str(r.get("symbol") or ""),
                        "price": float(r.get("price") or 0.0),
                        "change_24h_pct": float(r.get("change_24h_pct") or 0.0),
                        "volume_ratio": float(r.get("volume_ratio") or 1.0),
                    }
                    for r in sorted_leaders[:4]
                ],
            }
        )

    heatmap.sort(key=lambda h: (h["avg_change_pct"], h["avg_volume_ratio"], h["total_volume_24h"]), reverse=True)
    top_sec = heatmap[0]["sector_name"] if heatmap else None
    breadth = {
        "total": total,
        "advancers": adv,
        "decliners": dec,
        "flat": flat,
        "adv_ratio_pct": round((adv / total) * 100.0, 1) if total else 0.0,
        "avg_change_pct": avg_chg,
        "total_volume_24h": total_vol,
        "top_sector": top_sec,
    }
    return breadth, heatmap
