"""Resolve natural-language research prompts into canonical symbol and market scope."""
from __future__ import annotations

import logging
import re
import urllib.parse

import aiohttp

from app.services.sector_catalog import get_sector_meta
from app.services.system_trust import client_ssl_context

logger = logging.getLogger(__name__)

# Fast deterministic alias table for common CN/HK/US equities and crypto assets
ENTITY_ALIASES: dict[str, tuple[str, str]] = {
    # A-Share
    "宁德时代": ("300750.SZ", "a_share"),
    "贵州茅台": ("600519.SH", "a_share"),
    "茅台": ("600519.SH", "a_share"),
    "比亚迪": ("002594.SZ", "a_share"),
    "东方财富": ("300059.SZ", "a_share"),
    "中芯国际": ("688981.SH", "a_share"),
    "五粮液": ("000858.SZ", "a_share"),
    "招商银行": ("600036.SH", "a_share"),
    "中国平安": ("601318.SH", "a_share"),
    "中信证券": ("600030.SH", "a_share"),
    "药明康德": ("603259.SH", "a_share"),
    "迈瑞医疗": ("300760.SZ", "a_share"),
    "恒瑞医药": ("600276.SH", "a_share"),
    "隆基绿能": ("601012.SH", "a_share"),
    "海康威视": ("002415.SZ", "a_share"),
    "立讯精密": ("002475.SZ", "a_share"),
    "工业富联": ("601138.SH", "a_share"),
    "寒武纪": ("688256.SH", "a_share"),
    "紫金矿业": ("601899.SH", "a_share"),
    "长江电力": ("600900.SH", "a_share"),
    "工商银行": ("601398.SH", "a_share"),
    "美的集团": ("000333.SZ", "a_share"),
    "格力电器": ("000651.SZ", "a_share"),
    "中际旭创": ("300308.SZ", "a_share"),
    "新易盛": ("300502.SZ", "a_share"),
    "阳光电源": ("300274.SZ", "a_share"),
    "赛力斯": ("601127.SH", "a_share"),
    "北方华创": ("002371.SZ", "a_share"),
    "海光信息": ("688041.SH", "a_share"),
    # HK Stock
    "腾讯控股": ("00700.HK", "hk_stock"),
    "腾讯": ("00700.HK", "hk_stock"),
    "阿里巴巴": ("09988.HK", "hk_stock"),
    "阿里": ("09988.HK", "hk_stock"),
    "美团": ("03690.HK", "hk_stock"),
    "小米集团": ("01810.HK", "hk_stock"),
    "小米": ("01810.HK", "hk_stock"),
    "京东": ("09618.HK", "hk_stock"),
    "快手": ("01024.HK", "hk_stock"),
    "网易": ("09999.HK", "hk_stock"),
    "中海油": ("00883.HK", "hk_stock"),
    "理想汽车": ("02015.HK", "hk_stock"),
    "小鹏汽车": ("09868.HK", "hk_stock"),
    # US Stock
    "英伟达": ("NVDA", "us_stock"),
    "特斯拉": ("TSLA", "us_stock"),
    "苹果": ("AAPL", "us_stock"),
    "微软": ("MSFT", "us_stock"),
    "谷歌": ("GOOGL", "us_stock"),
    "亚马逊": ("AMZN", "us_stock"),
    "台积电": ("TSM", "us_stock"),
    "博通": ("AVGO", "us_stock"),
    "拼多多": ("PDD", "us_stock"),
    "奈飞": ("NFLX", "us_stock"),
    # Crypto
    "比特币": ("BTC/USDT", "crypto"),
    "大饼": ("BTC/USDT", "crypto"),
    "以太坊": ("ETH/USDT", "crypto"),
    "以太": ("ETH/USDT", "crypto"),
    "索拉纳": ("SOL/USDT", "crypto"),
    "狗狗币": ("DOGE/USDT", "crypto"),
    "瑞波币": ("XRP/USDT", "crypto"),
}

SECTOR_ALIASES: dict[str, tuple[str, str]] = {
    "美股半导体": ("SOXX", "us_stock"),
    "费城半导体": ("SOXX", "us_stock"),
    "美股芯片": ("SOXX", "us_stock"),
    "A股半导体": ("588000.SH", "a_share"),
    "A股芯片": ("588000.SH", "a_share"),
    "科创50": ("588000.SH", "a_share"),
    "科创板": ("588000.SH", "a_share"),
    "半导体": ("SOXX", "us_stock"),
    "芯片": ("SOXX", "us_stock"),
    "美股科技": ("QQQ", "us_stock"),
    "纳斯达克": ("QQQ", "us_stock"),
    "纳指": ("QQQ", "us_stock"),
    "AI算力": ("SMH", "us_stock"),
    "人工智能": ("QQQ", "us_stock"),
    "美股大盘": ("SPY", "us_stock"),
    "标普500": ("SPY", "us_stock"),
    "标普": ("SPY", "us_stock"),
    "A股大盘": ("510300.SH", "a_share"),
    "沪深300": ("510300.SH", "a_share"),
    "上证指数": ("000001.SH", "a_share"),
    "大A": ("510300.SH", "a_share"),
    "港股科技": ("03033.HK", "hk_stock"),
    "恒生科技": ("03033.HK", "hk_stock"),
    "恒生指数": ("02800.HK", "hk_stock"),
    "港股": ("02800.HK", "hk_stock"),
    "新能源": ("516160.SH", "a_share"),
    "光伏": ("515790.SH", "a_share"),
    "黄金": ("GLD", "us_stock"),
    "美债": ("TLT", "us_stock"),
    "加密货币": ("BTC/USDT", "crypto"),
    "币圈": ("BTC/USDT", "crypto"),
    "数字货币": ("BTC/USDT", "crypto"),
}

CRYPTO_TICKERS = {
    "BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "PEPE", "ADA", "AVAX",
    "LINK", "SUI", "TON", "DOT", "UNI", "ARB", "OP", "APT", "NEAR",
    "FIL", "LTC", "BCH", "TRX", "WIF", "SHIB",
}

NON_SYMBOL_WORDS = {
    "DEBATE", "BULL", "BEAR", "LONG", "SHORT", "HOLD", "BUY", "SELL",
    "HIGH", "LOW", "ALL", "TEST", "RAG", "DSL", "JSON", "TOP", "VS",
    "RISK", "AUTO", "AI", "ETF", "PE", "PB", "ROE", "EPS", "RSI", "EMA", "MACD",
    "MACRO", "FED", "FOMC", "CPI", "PPI", "GDP", "USD", "CNY", "RMB",
}

_CN_FILLER_RE = re.compile(
    r"(?:帮我|请你|请|麻烦|帮忙|我想|想要|想|可以|能否|能不能|一下|下|目前|当前|现在|最近|近期|"
    r"评估|分析|研究|诊断|解读|预测|看看|看下|聊一下|聊聊|查一下|查查|"
    r"股票|个股|股价|公司|股份|行情|走势|趋势|结构|基本面|价值|估值|前景|风险|机会|怎么样|如何|能买吗|值得买吗|的|了)"
)


def infer_market_from_symbol(symbol: str, default_market: str = "crypto") -> str:
    s = (symbol or "").strip().upper()
    if not s or s == "AUTO":
        return default_market
    if s.startswith("SECTOR:"):
        sec_meta = get_sector_meta(s.split(":", 1)[1])
        return str(sec_meta["market_id"]) if sec_meta else default_market
    if s in ("MACRO", "ALL-MARKET"):
        return "macro"
    if s.endswith((".SH", ".SZ", ".BJ")) or re.fullmatch(r"\d{6}", s):
        return "a_share"
    if s.endswith(".HK") or re.fullmatch(r"\d{5}(?:\.HK)?", s):
        return "hk_stock"
    if "/" in s or s.endswith(("USDT", "USDC", "BUSD")):
        return "crypto"
    if re.fullmatch(r"[A-Z]{1,5}", s):
        return "crypto" if (s in CRYPTO_TICKERS and default_market in ("crypto", "all")) else "us_stock"
    return default_market


def _normalize_a_share_code(code: str) -> str:
    c = code.strip()
    if c.startswith(("5", "6", "9")):
        return f"{c}.SH"
    if c.startswith(("4", "8")):
        return f"{c}.BJ"
    return f"{c}.SZ"


def resolve_symbol_sync(prompt: str, default_market: str = "all") -> tuple[str, str] | None:
    """Synchronously match @mentions, codes, known Chinese/English aliases, or tickers."""
    cleaned = (prompt or "").strip()
    if not cleaned:
        return None

    # 1. Explicit @alias (Chinese or code/ticker)
    at_cn = re.search(r"@([\u4e00-\u9fa5A-Za-z0-9]{2,12})", cleaned)
    if at_cn and at_cn.group(1) in ENTITY_ALIASES:
        return ENTITY_ALIASES[at_cn.group(1)]

    at_sym = re.search(r"@([A-Za-z0-9]{1,10}(?:/[A-Za-z]{2,6}|\.(?:SH|SZ|BJ|HK))?)", cleaned)
    if at_sym:
        raw = at_sym.group(1).upper()
        if "/" in raw or raw.endswith((".SH", ".SZ", ".BJ", ".HK")):
            return raw, infer_market_from_symbol(raw, default_market)
        if re.fullmatch(r"\d{6}", raw):
            sym = _normalize_a_share_code(raw)
            return sym, "a_share"
        if re.fullmatch(r"\d{5}", raw):
            return f"{raw}.HK", "hk_stock"
        if raw in CRYPTO_TICKERS or default_market == "crypto":
            return f"{raw}/USDT", "crypto"
        return raw, "us_stock"

    # 2. Explicit exchange codes anywhere in text
    m_code = re.search(r"\b(\d{6}\.(?:SH|SZ|BJ)|\d{5}\.HK)\b", cleaned, re.IGNORECASE)
    if m_code:
        sym = m_code.group(1).upper()
        return sym, infer_market_from_symbol(sym, default_market)

    # 3. Bare 6-digit A-share / 5-digit HK stock codes
    m_cn = re.search(r"(?<!\d)(60\d{4}|68\d{4}|00\d{4}|30\d{4})(?!\d)", cleaned)
    if m_cn:
        return _normalize_a_share_code(m_cn.group(1)), "a_share"
    m_hk = re.search(r"(?<!\d)(0\d{4})(?!\d)", cleaned)
    if m_hk:
        return f"{m_hk.group(1)}.HK", "hk_stock"

    # 4. Known entity aliases (check longest match first so 贵州茅台 matches before 茅台)
    lowered = cleaned.lower()
    for alias in sorted(ENTITY_ALIASES.keys(), key=len, reverse=True):
        if alias.lower() in lowered:
            return ENTITY_ALIASES[alias]

    # 4b. Sector / index benchmark aliases (e.g. 美股半导体 -> SOXX, A股大盘 -> 510300.SH)
    for sector in sorted(SECTOR_ALIASES.keys(), key=len, reverse=True):
        if sector.lower() in lowered:
            if sector in ("半导体", "芯片") and default_market == "a_share":
                return ("588000.SH", "a_share")
            return SECTOR_ALIASES[sector]

    # 5. Explicit crypto pair
    m_pair = re.search(r"\b([A-Za-z0-9]{2,10}/[A-Za-z]{2,6})\b", cleaned)
    if m_pair:
        sym = m_pair.group(1).upper()
        return sym, "crypto"

    # 6. Standalone uppercase tickers (excluding generic finance abbreviations)
    for token in re.findall(r"\b([A-Za-z]{2,6})\b", cleaned):
        up = token.upper()
        if up in NON_SYMBOL_WORDS:
            continue
        if up in CRYPTO_TICKERS or default_market == "crypto":
            return f"{up}/USDT", "crypto"
        return up, "us_stock"

    return None


async def _lookup_eastmoney_suggest(query: str) -> tuple[str, str] | None:
    """Resolve arbitrary CN/HK/US company names via EastMoney public suggest endpoint."""
    q = query.strip()
    if len(q) < 2:
        return None
    url = (
        "https://searchapi.eastmoney.com/api/suggest/get?"
        + urllib.parse.urlencode(
            {
                "input": q,
                "type": "14",
                "token": "D43BF722C8E33BDC906FB84D85E7FAF6",
                "count": "5",
            }
        )
    )
    timeout = aiohttp.ClientTimeout(total=4)
    connector = aiohttp.TCPConnector(ssl=client_ssl_context())
    try:
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.get(url) as resp:
                if resp.status != 200:
                    return None
                data = await resp.json(content_type=None)
    except Exception as exc:
        logger.debug("EastMoney suggest failed for %r: %s", q, exc)
        return None

    rows = ((data or {}).get("QuotationCodeTable") or {}).get("Data") or []
    for item in rows:
        classify = str(item.get("Classify") or "")
        code = str(item.get("Code") or "").strip().upper()
        mkt_num = str(item.get("MktNum") or "")
        if not code:
            continue
        if classify == "AStock" or mkt_num in ("0", "1"):
            suffix = ".SH" if mkt_num == "1" else ".SZ"
            if code.startswith(("4", "8")):
                suffix = ".BJ"
            return f"{code}{suffix}", "a_share"
        if classify == "HK" or mkt_num == "116":
            return f"{code.zfill(5)}.HK", "hk_stock"
        if classify == "UsStock":
            return code, "us_stock"
    return None


_SECTOR_INTENT_RULES: list[tuple[tuple[str, ...], str]] = [
    (("depin", "ai算力与depin", "算力代币"), "crypto_ai_depin"),
    (("公链", "layer1", "l1公链"), "crypto_l1"),
    (("defi", "预言机", "去中心化金融"), "crypto_defi_infra"),
    (("meme", "土狗", "迷因"), "crypto_meme"),
    (("a股半导体", "a股芯片", "国产芯片", "光模块", "科创芯片"), "a_ai_semi"),
    (("新能源", "锂电", "光伏", "储能", "比亚迪链"), "a_nev_battery"),
    (("券商", "证券", "红利银行", "大金融", "金融板块"), "a_finance_broker"),
    (("大消费", "白酒", "白马龙头", "消费板块"), "a_consumer_core"),
    (("美股半导体", "美股芯片", "费城半导体", "ai算力", "半导体", "芯片"), "us_ai_semi"),
    (("大模型", "云软件", "美股科技", "saas"), "us_bigtech_cloud"),
    (("robotaxi", "自动驾驶"), "us_ev_autonomy"),
    (("宽基", "避险etf", "股债商品"), "us_macro_etf"),
    (("港股科网", "港股科技", "科网", "恒生科技", "互联网平台"), "hk_internet"),
    (("港股汽车", "智能汽车", "消费硬件"), "hk_smart_ev_hw"),
    (("港股硬科技", "港股红利", "高股息"), "hk_semi_energy"),
]


def resolve_sector_from_prompt(prompt: str, default_market: str = "all") -> tuple[str, str] | None:
    lowered = (prompt or "").strip().lower()
    if not lowered:
        return None
    if ("板块" not in lowered and "行业" not in lowered and "赛道" not in lowered and "轮动" not in lowered
            and "篮子" not in lowered and "整体" not in lowered and "全市场" not in lowered):
        # Allow unambiguous sector phrases even without suffix if not conflicting with specific company aliases
        pass
    for kws, sec_id in _SECTOR_INTENT_RULES:
        if any(kw in lowered for kw in kws):
            # Respect explicit A-share market context for generic semiconductor keywords
            if sec_id == "us_ai_semi" and default_market == "a_share" and "美股" not in lowered:
                sec_id = "a_ai_semi"
            elif sec_id == "crypto_ai_depin" and default_market == "us_stock":
                sec_id = "us_ai_semi"
            elif sec_id == "crypto_ai_depin" and default_market == "a_share":
                sec_id = "a_ai_semi"
            sec = get_sector_meta(sec_id)
            if sec:
                return f"SECTOR:{sec['id']}", str(sec["market_id"])
    return None


async def resolve_symbol_and_market(
    user_prompt: str | None,
    explicit_symbol: str = "",
    explicit_market: str = "crypto",
) -> tuple[str, str]:
    """Resolve symbol and market from prompt + explicit parameters, never silently forcing BTC on equity queries."""
    sym_clean = (explicit_symbol or "").strip().upper()
    if sym_clean.startswith("SECTOR:"):
        sec = get_sector_meta(sym_clean.split(":", 1)[1])
        return (f"SECTOR:{sec['id']}", str(sec["market_id"])) if sec else (sym_clean, explicit_market or "all")
    prompt_clean = (user_prompt or "").strip()

    # Check synchronous prompt resolution first when explicit symbol is AUTO/empty or missing from prompt
    if prompt_clean:
        # Respect explicit @mentions first; otherwise prefer sector basket mode when query asks about 行业/板块/赛道/轮动
        has_explicit_at = bool(re.search(r"@[\u4e00-\u9fa5A-Za-z0-9]{1,12}", prompt_clean))
        local_match = resolve_symbol_sync(prompt_clean, explicit_market)
        is_sector_query = any(w in prompt_clean for w in ("板块", "行业", "赛道", "轮动", "组合", "全市场"))
        sector_match = resolve_sector_from_prompt(prompt_clean, explicit_market) if (not has_explicit_at and (is_sector_query or not local_match)) else None
        if sector_match and (is_sector_query or not local_match):
            return sector_match
        if local_match:
            matched_sym, matched_mkt = local_match
            if sym_clean in ("", "AUTO", "MACRO") or (
                (sym_clean in ("BTC/USDT", "NVDA", "600519.SH", "00700.HK") and matched_sym != sym_clean)
                or sym_clean not in prompt_clean.upper()
            ):
                return matched_sym, matched_mkt

        # For unlisted Chinese company names when symbol wasn't explicitly specified in prompt
        if sym_clean in ("", "AUTO", "MACRO") or sym_clean not in prompt_clean.upper():
            stripped = _CN_FILLER_RE.sub(" ", prompt_clean)
            cn_candidates = re.findall(r"[\u4e00-\u9fa5]{2,8}", stripped)
            for cand in cn_candidates:
                em_match = await _lookup_eastmoney_suggest(cand)
                if em_match:
                    return em_match

        # Free-form consultation / macro question without a concrete stock or coin:
        # Respect active non-all market benchmark, or route "all" to global MACRO mode instead of BTC/USDT.
        if sym_clean in ("", "AUTO", "MACRO") or sym_clean not in prompt_clean.upper():
            scope_benchmarks = {
                "a_share": ("510300.SH", "a_share"),
                "hk_stock": ("02800.HK", "hk_stock"),
                "us_stock": ("SPY", "us_stock"),
                "crypto": ("BTC/USDT", "crypto"),
                "macro": ("MACRO", "macro"),
                "all": ("MACRO", "macro"),
            }
            return scope_benchmarks.get(explicit_market or "all", ("MACRO", "macro"))

    if sym_clean and sym_clean != "AUTO":
        inferred = infer_market_from_symbol(sym_clean, explicit_market or "crypto")
        final_market = "macro" if inferred == "macro" else (inferred if explicit_market in ("", "all") else explicit_market)
        return sym_clean, final_market

    # Pure generic market query fallback based on active market scope (when prompt is empty)
    defaults = {
        "a_share": ("600519.SH", "a_share"),
        "hk_stock": ("00700.HK", "hk_stock"),
        "us_stock": ("NVDA", "us_stock"),
        "crypto": ("BTC/USDT", "crypto"),
        "macro": ("MACRO", "macro"),
    }
    return defaults.get(explicit_market, ("MACRO", "macro"))
