# Whole-Market Real-Time Opportunity Scanning & Dynamic Universe Quant Testing Design

Date: 2026-12-03
Status: Approved

## 1. Context & Problem Statement

AlphaLoop currently focuses testing and scanning on a single symbol (`BTC/USDT`) or small static watchlists:
- `ccxt_ticker_stream.py` polls `["BTC/USDT"]` sequentially.
- `StartBacktestRequest` and `FreqtradeBacktestRunner` accept a fixed `symbols: list[str]`, causing survivorship bias when backtesting today's winners over past regimes.
- `StrategyRuleDSL` defines per-symbol entry/exit rules without a declarative **Universe Screener** or cross-sectional ranking block.
- Combat Terminal and Backtest UI assume manual symbol selection instead of real-time full-market opportunity discovery.

## 2. Four-Layer Whole-Market Architecture

### 2.1 Layer 1: Tiered Full-Market Snapshot Ingestion (`MarketSnapshotService`)
- Replace single-pair polling with batched full-exchange `fetch_tickers()` + optional futures funding rate batches (`fapiPublicGetPremiumIndex`), caching all active pairs per `(market_id, exchange, quote_asset)` in Redis and `market_universe_snapshots`.
- Strictly distinguish data provenance (`live_exchange`, `cached_snapshot`, `unavailable`) without fabricating live quotes when exchanges are unreachable.
- Only fetch full OHLCV candles on demand for L1-shortlisted candidates and active holdings to preserve exchange rate-limit budgets.

### 2.2 Layer 2: Multi-Stage Opportunity Funnel (`MarketScannerService`)
- **L0 Hard Filters**: quote currency, minimum 24h quote volume, max top-of-book spread (bps), exclusion of stablecoins and leveraged tokens (`UP/DOWN/BULL/BEAR`).
- **L1 Cross-Sectional Factor Scoring**:
  - `volume_surge`: intraday/24h volume impulse + directional momentum + tight spread
  - `funding_squeeze`: extreme perp funding asymmetry + volume impulse
  - `rs_leaders`: relative strength outperformance vs BTC benchmark
  - `oversold_reversal`: sharp drawdown + liquidity rebound range setup
  - `composite`: multi-factor weighted rank across all L0-eligible instruments
- **L2 Cooldown & Actionable Promotion**: per-(profile, symbol) cooldown deduplication; persist `MarketScannerHit` rows with optional auto-promotion to `SignalService` / `PaperSignalPosition`.
- Run continuous tenant profiles via `MarketScannerScheduler` inside `BackgroundLoops`.

### 2.3 Layer 3: `StrategyRuleDSL` Universe Spec & Dual-Mode Universe Backtest (`UniverseBacktestService`)
- Add optional `UniverseConfig` (`universe`) on `RulePackage` / `RulePackageV3` with zero breaking changes to existing strategies.
- Support two anti-lookahead whole-market testing modes:
  - **Walk-Forward Dynamic Screener (`dynamic_screener`)**: at every `rebalance_interval` window `t`, filter and rank the universe strictly using bars `<= t` (`top_k`), then run portfolio simulation across shared capital, `stake_amount`, `max_open_trades`, fees, and slippage.
  - **Scanner Event Replay (`scanner_replay`)**: replay scanner trigger rules across the multi-symbol historical universe, enforce concurrency & slot limits, and measure per-symbol contribution, MFE/MAE, and alpha vs BTC.

### 2.4 Layer 4: 4+1 Workbench Integration
- **Combat Terminal (`/`)**: Left rail gains a **全市场雷达 (Whole-Market Scanner)** live feed with preset switcher, funnel stats (`scanned -> L0 -> hits`), one-click symbol chart sync, `转入信号/Paper`, and `AI评估`.
- **Quant Factory (`/factory`)**: Canvas adds a **Universe Screener** node; Backtest page adds a **全市场动态选币回测** launcher + portfolio breakdown (equity curve, alpha vs BTC, `symbol_breakdown`, `universe_windows`, `scanner_events_summary`).
- **Multi-Tenant Safety**: `market_scanner_profiles` and `market_scanner_hits` include `tenant_id` with full PostgreSQL RLS policies.
