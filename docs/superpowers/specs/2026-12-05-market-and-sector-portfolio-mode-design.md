# Whole-Market & Sector Portfolio Quant Mode Design

> **Date:** 2026-12-05  
> **Status:** Active  
> **Scope:** Backend (`market_snapshot_service`, `market_scanner_service`, `universe_backtest_service`, `routers/scanner`, `services/research`), Frontend (`lib/market.tsx`, `GlobalStatusBar`, `CombatTerminalPage`, `ManipulationRadarPage`, `StrategyWorkspacePage`, `AIStrategyBuilderModal`, `BacktestSimulationPage`, `PublishFlow`, `LiveIgnitionDrawer`, `AIResearchRoomPage`)

## 1. Problem Statement

Even after introducing the cross-market scanner and universe backtest APIs, AlphaLoop's user experience still feels like a **single-symbol terminal** ("只能指定交易某一个标的"):
1. **No Global Sector/Industry Selection (`行业/赛道`)**: Users can switch broad markets (`全市场 | Crypto | A股 | 美股 | 港股`), but cannot narrow to an industry/sector theme (e.g., `AI算力/半导体`, `新能源/锂电`, `Layer1 公链`, `DeFi 蓝筹`, `科网互联网`) with live sector breadth & heat metrics.
2. **`CombatTerminalPage` foregrounds a single K-line chart**: Center viewport is dominated by 1 asset chart + single-symbol manipulation card, burying whole-market breadth, sector rotation heat, and multi-target portfolio selection.
3. **`ManipulationRadarPage` emphasizes a single-ticker replay box** before showing cross-market/sector risk breadth and batch anti-scam blacklist export.
4. **Strategy / Backtest / Paper flows default to 1 symbol (`[meta.defaultSymbol]`)**:
   - `BacktestSimulationPage` promotes single-symbol runs before whole-market/sector runs.
   - `PublishFlow` & `LiveIgnitionDrawer` launch Paper trading with `[meta.defaultSymbol]` rather than resolving the strategy's `dsl.universe` or active Market/Sector Top-K basket.
   - `AIStrategyBuilderModal` & `AIResearchRoomPage` lack first-class multi-symbol sector research & sector-rotation strategy presets.

## 2. Canonical Market & Sector Taxonomy

A shared backend module (`backend/app/services/sector_catalog.py`) and frontend taxonomy (`web/src/lib/market.tsx`) define consistent sectors per market:

- **`crypto`** (`Crypto`):
  - `crypto_ai_depin` — `AI 算力与 DePIN` (`TAO/USDT`, `NEAR/USDT`, `RENDER/USDT`, `FET/USDT`, `INJ/USDT`)
  - `crypto_l1` — `Layer1 公链核心` (`BTC/USDT`, `ETH/USDT`, `SOL/USDT`, `SUI/USDT`, `AVAX/USDT`, `TON/USDT`)
  - `crypto_defi_infra` — `DeFi 与预言机基础设施` (`LINK/USDT`, `UNI/USDT`, `AAVE/USDT`, `INJ/USDT`, `ARB/USDT`)
  - `crypto_meme` — `高弹性 Meme 赛道` (`DOGE/USDT`, `PEPE/USDT`, `WIF/USDT`, `SHIB/USDT`)
- **`a_share`** (`沪深A股`):
  - `a_ai_semi` — `AI 算力与半导体` (`688981.SH`, `688256.SH`, `300308.SZ`, `300502.SZ`, `002371.SZ`, `688041.SH`, `601138.SH`, `588000.SH`)
  - `a_nev_battery` — `新能源与锂电智驾` (`300750.SZ`, `002594.SZ`, `300274.SZ`, `601012.SH`, `601127.SH`, `516160.SH`)
  - `a_finance_broker` — `金融证券与红利银行` (`300059.SZ`, `600030.SH`, `601318.SH`, `600036.SH`, `000001.SZ`, `601398.SH`)
  - `a_consumer_core` — `大消费与白马龙头` (`600519.SH`, `000858.SZ`, `000333.SZ`, `000651.SZ`, `510300.SH`)
- **`us_stock`** (`美股`):
  - `us_ai_semi` — `AI 算力与半导体` (`NVDA`, `AMD`, `TSM`, `AVGO`, `SMH`, `SOXX`)
  - `us_bigtech_cloud` — `大模型与云软件` (`MSFT`, `META`, `AAPL`, `GOOGL`, `AMZN`, `PLTR`, `QQQ`)
  - `us_ev_autonomy` — `新能源与智驾` (`TSLA`)
  - `us_macro_etf` — `宏观宽基与避险 ETF` (`SPY`, `QQQ`, `GLD`, `TLT`)
- **`hk_stock`** (`港股`):
  - `hk_internet` — `科网互联网平台` (`00700.HK`, `09988.HK`, `03690.HK`, `01024.HK`, `09618.HK`, `09999.HK`, `03033.HK`)
  - `hk_smart_ev_hw` — `智能汽车与消费硬件` (`01810.HK`, `01211.HK`, `02015.HK`, `09868.HK`)
  - `hk_semi_energy` — `港股硬科技与红利` (`00981.HK`, `00883.HK`, `02800.HK`)

Cross-market keyword fallback allows arbitrary live symbols (e.g. from Binance `fetch_tickers()`) to map cleanly into sectors or `"other"`.

## 3. Backend API Extensions

1. **`GET /api/v2/scanner/sectors`** (`market_id: str = "all"`):
   - Returns catalog of sectors with representative tickers, labels, and market ownership.
2. **Sector Filtering & Market Breadth (`POST /api/v2/scanner/scan`, `GET /api/v2/scanner/snapshot`, `GET /api/v2/scanner/hits`)**:
   - Accept optional `sector_id: str = "all"`.
   - Attach `sector_id` and `sector_name` to every snapshot item, candidate, and hit.
   - Return `breadth` summary (`advancers`, `decliners`, `flat`, `avg_change_pct`, `total_volume_24h`, `top_sector`) and `sector_heatmap` (`list[{sector_id, sector_name, market_id, count, advancers, decliners, avg_change_pct, total_volume_24h, avg_volume_ratio, leaders}]`).
3. **Universe Backtest (`POST /api/v2/scanner/universe-backtest`)**:
   - Accept `sector_id: str = "all"` on `UniverseBacktestRequest` and in `dsl.universe.sector_id`.
   - When `sector_id != "all"`, `UniverseBacktestService.resolve_universe_candles()` scopes candidates strictly to that sector's snapshot items + sector ticker basket (always ensuring >= 2 basket symbols when `allow_offline_benchmark=True` or sector catalog exists).
   - Return `sector_id` & `sector_breakdown` alongside `symbol_breakdown`.
4. **AI Research Multi-Anchor Sector Support (`research/symbol_resolver.py` & `report_builder.py`)**:
   - Resolve industry/sector queries (e.g., `"A股新能源"`, `"美股AI半导体"`, `"港股科网"`, `"Crypto公链"`, or active `sector_id`) into canonical benchmark symbol + `sector_id` + peer basket tickers.
   - Fetch multi-ticker sector context (benchmark + sector leaders) into `ResearchService` / `build_research_report` prompts and facts so generated reports cite cross-sectional sector leaders rather than only one ticker.
5. **Multi-Symbol Paper Basket Resolution (`trading.py` / Frontend Publish & Ignition)**:
   - Frontend `PublishFlow`, `LiveIgnitionDrawer`, and `CombatTerminalPage` resolve strategy `dsl.universe` or active `(market, sector)` Top-K basket symbols (3–8 symbols) rather than `[meta.defaultSymbol]`.

## 4. UI Transformation Across 4+1 Workbenches

1. **Global Top Bar (`GlobalStatusBar`)**:
   - Retains `全市场 | Crypto | A股 | 美股 | 港股` market scope bar and adds a clean compact **行业赛道筛选条 (`全部行业` + active market's sectors)** with automatic reset to `all` on market switch.
2. **作战终端 (`CombatTerminalPage`)**:
   - **KPI Strip**: 4 portfolio/market KPIs — `市场/行业宽度 (上涨家数/占比)`, `赛道平均动量与领涨龙头`, `全市场异动信号热榜 (高危/机会分布)`, `组合纸面净值与在跑策略`.
   - **Center Primary View (`全市场 / 行业板块作战盘`)**:
     1. **行业轮动热力矩阵 (`SectorRotationMatrix`)** — click any sector card to filter the whole terminal & inspect or 1-click **"一键针对该行业组合回测"**!
     2. **当前市场/行业精选机会池卡片墙 (`Multi-Symbol Opportunity Cards`)** — multi-select basket toggle + 1-click **"发布所选篮子 Paper 模拟"** + click card to inspect detail below.
     3. **同步单标精查折叠/下栏 (`Selected Symbol Chart Drilldown`)** — keeps `DeskChart` available for inspecting whichever leader is clicked, visibly scoped as a drilldown inspector rather than the only tradeable asset.
3. **全景雷达 (`ManipulationRadarPage`)**:
   - Adds Sector/Industry filter + **行业操纵威胁分布总览 & 高危异动榜单 (`SectorRiskMatrix`)** + 1-click **"批量导出当前高危黑名单至策略过滤规则"** BEFORE `RadarReplayStage` replay drilldown.
4. **策略工坊 & 回测与执行 (`StrategyWorkspacePage`, `AIStrategyBuilderModal`, `BacktestSimulationPage`, `PublishFlow`, `LiveIgnitionDrawer`)**:
   - Strategy creation templates & AI Builder default to **"市场 / 行业动态选股池 (Top-K 轮动)"** with preset sector prompts.
   - `BacktestSimulationPage` elevates **全市场 / 行业组合回测** as primary CTA button (`发起组合回测`) while keeping `单标对照回测` (or `新建运行`) intact for existing workflows and Playwright tests.
   - `PublishFlow` & `LiveIgnitionDrawer` show and deploy **多标的资产篮子** (`3-8` symbols from active market/sector or scanner shortlist).
5. **AI 投研工作台 (`AIResearchRoomPage`)**:
   - Quick commands & example prompts highlight **宏观全市场 & 行业板块对比研究** (`分析美股 AI 算力半导体板块`, `诊断 A 股新能源锂电轮动`, `评估港股科网互联网板块`), passing `sector_id` context cleanly.

## 5. Verification Gates

- OpenAPI route audit (`Unmatched = 0`)
- `cd backend && python3 -m pytest tests/ -q --cov=app --cov-fail-under=65 --timeout=300 -n 2`
- `cd web && npx tsc -b && npm run build`
- `cd canvas-web && npm test -- --run`
- `cd web && npm run test:e2e` (existing `smoke.spec.ts` must pass 100% unchanged)
- Live Playwright visual + interactive audit on `:5173` / `:8001` in Dark + Light themes.
