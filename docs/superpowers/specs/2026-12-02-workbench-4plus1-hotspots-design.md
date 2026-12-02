# AlphaLoop 4+1 Workbench, Real-Time Hotspots/X Feed, & Composable Strategy DSL Design Spec

**Date**: 2026-12-02
**Status**: Approved (locked via `/grill-me` architecture review)
**Scope**: Backend infrastructure + Web frontend 4+1 task-oriented workbench

---

## 1. Product Objectives

1. **Zero-Friction Daily Workstation (`/` Combat Terminal)**:
   - Open the app and immediately see market anomalies, breaking news + X (Twitter) catalysts, active positions, and actionable Signal Center decisions on a single synchronized workspace without hunting across 23 tabs.
   - Surface a context-aware onboarding/readiness rail when no strategy is live yet, collapsing cleanly into a risk/status bar once live or paper trading is running.
2. **Composable Strategy Factory (`/factory`)**:
   - Preserve free-form visual DAG composition (`@xyflow/react`) so traders combine classic technical indicators with **AlphaLoop proprietary intelligence** (Manipulation Radar stages/scores, SMC structure zones/sweeps, Signal/AI confirmation, funding squeeze, on-chain concentration) AND **breaking news hotspots + X sentiment** — not locked into rigid templates.
   - Connect the canvas directly to a sequential **Step 1 -> Step 5** linear guardrail (`Compose -> DSL Validate -> Backtest -> 72h Dry-run -> Live Readiness`) plus inline Shadow Patch upgrade comparison.
3. **Real Paper Loop for Signal Center (`SignalService.observe_paper`)**:
   - Clicking **Paper Observe** opens a real tracked `PaperSignalPosition` with entry price, suggested stop-loss / target, unrealized/realized PnL tracking, win-rate attribution per source (`manipulation_radar` vs `ai_research` vs `structure`), and automatic outcome feedback into `ManipulationCaseRecord.outcome`.
4. **Full Remote Container Readiness**:
   - Upgrade `backend/Dockerfile` with `libgomp1` (required by LightGBM), `requirements-ai.txt` + `tradingagents`, optional build arg `INSTALL_HEAVY_ML` for `torch`/`transformers`/`timesfm`/`chronos`, and an automatic `alembic upgrade head` entrypoint.
5. **Surface Simplification & Tenant Ownership Alignment**:
   - Consolidate 23 sidebar pages into **4 primary views (`/`, `/factory`, `/trade`, `/research`) + 1 settings hub (`/settings`)**.
   - Expand `LiveOnchainAdapter` with DexScreener Search + GeckoTerminal dynamic contract discovery for all altcoins/Solana tokens.
   - Scope execution order history and trade review (`orders` / `execution_bff`) by `tenant_id` for tenant `owner`/`admin` (`require_tenant_admin`) while hiding commercial SaaS billing/audit tabs behind an admin switch.
   - Retire unreferenced dead backend routers (`/api/rag`, `/api/mcp`, `/api/factor`) only after migrating or cleaning orphaned tests cleanly.

---

## 2. Batch 1 — Backend Architecture & Real Intelligence Loops

### 2.1 Remote Container & Auto-Migration
- **`backend/Dockerfile` + `/usr/local/bin/alphaloop-entrypoint.sh`**:
  - Install OS packages `libgomp1` (for LightGBM).
  - Install `requirements.txt` and `requirements-ai.txt` by default; support `ARG INSTALL_TRADINGAGENTS=true` and `ARG INSTALL_HEAVY_ML=false` (`requirements-ml.txt` minus platform-locked `pyqlib` on `arm64`).
  - Entrypoint runs `alembic upgrade head` (when `RUN_MIGRATIONS_ON_START=true`, default in compose) before `exec uvicorn ...`.

### 2.2 Real-Time Breaking News Hotspots + Dual-Track X (Twitter) Feed
- **`backend/app/services/providers/categories/social/x.py`**:
  - Upgrade `XProvider` from `/2/users/me` probe-only to dual-track `fetch_symbol_sentiment_feed` and `fetch_hot_tweets`:
    - `mode="official"` (Official X API v2 `/2/tweets/search/recent` + optional KOL `usernames`),
    - `mode="socialdata"` (SocialData API `/twitter/search` using `api.socialdata.tools`),
    - `mode="rsshub"` (RSSHub Twitter keyword/user RSS endpoints),
    - `mode="auto"` (picks SocialData if configured, RSSHub if custom URL set, or Official X API v2).
- **`backend/app/services/providers/categories/social/lunarcrush.py`**:
  - Add `fetch_symbol_sentiment_feed` querying LunarCrush public/configured coin data.
- **`backend/app/services/hotspots_service.py` & `backend/app/routers/hotspots.py`**:
  - Unify CryptoPanic (`filter=hot` / `rising`), CryptoCompare News, X feed, and Exchange announcements into `GET /api/v2/hotspots/feed`.
  - Score headlines with `FinBERTAdapter`, extract crypto tickers (`BTC`, `ETH`, `SOL`, `PEPE`, etc.), compute a `heat_score` (0–100), and cache with short TTL.

### 2.3 Dynamic Altcoin Chain Coverage (Layer C)
- **`backend/app/services/manipulation/live_adapters.py`**:
  - Add dynamic contract resolution in `LiveOnchainAdapter` via **DexScreener `/latest/dex/search?q=<ASSET>`** and **GeckoTerminal `/api/v2/search/pools?query=<ASSET>`** (with TTL cache mapping asset -> `(chain_id, address)` for GoPlus EVM chains + DEX pool metrics for non-EVM / Solana tokens).

### 2.4 Real Evaluation for Composable Alt-Data & Platform DSL Rules
- **`backend/app/domain/dsl.py` + `backend/app/services/dsl_validator.py` + `backend/app/services/dsl_interpreter.py`**:
  - Promote `sentiment_filter`, `news_heat_filter`, `funding_filter`, `onchain_filter`, `structure_signal_filter`, `circuit_breaker_filter`, `ai_growth_filter` into real validated Pydantic rule models in `DSLRule` and remove them from `UNIMPLEMENTED_RULE_TYPES`.
  - Update `evaluate_rule` / `evaluate_group` / `evaluate_filters` in `dsl_interpreter.py` to evaluate all alt-data and AlphaLoop signals against runtime context (`cache['__alt_context__']` or DataFrame columns), supporting both **entry triggers** (e.g., `manipulation_score_filter`, `news_heat_filter`, `sentiment_filter`, `structure_signal_filter`) and **filters**, with configurable `missing_data_policy` (`pass` / `reject`).
  - Unlock `EXPERIMENTAL_FILTER_TYPES` in `web/src/canvas/converters/graphToDsl.ts` so every node in `AltDataNodes.tsx` and `PlatformNodes.tsx` compiles cleanly to executable DSL!

### 2.5 Signal Center Real Paper Simulation & Attribution (`PaperSignalPosition`)
- **Domain + Migration**: New table `paper_signal_positions` (Alembic revision chaining onto `e7a9c1b2d3f4`) tracking `signal_id`, `tenant_id`, `symbol`, `source_type`, `side`, `entry_price`, `stop_loss`, `take_profit`, `size_usdt`, `status` (`open` | `closed`), `exit_price`, `exit_reason`, `pnl_pct`, `pnl_usdt`, `opened_at`, `closed_at`.
- **`PaperSignalService` & `SignalService.observe_paper`**:
  - `observe_paper(signal_id)` transitions signal status to `observed_in_paper` AND creates an open `PaperSignalPosition` using current live/cached ticker price + parsed target/stop bounds from `trigger_condition` (or risk defaults).
  - Mark-to-market refresh & auto-close endpoint/scheduler updates unrealized PnL, closes positions hitting SL/TP (or manual `POST /api/v2/signals/{id}/close-paper`), feeds settled outcome back into `ManipulationCaseRecord.outcome` (if `source_type == "manipulation_radar"`), and exposes `GET /api/v2/signals/source-stats` (win rate & PnL by source).

### 2.6 Tenant Order/Review Access & Dead Router Cleanup
- Allow `require_tenant_admin` on `execution_bff` trade trace/labels/review and tenant-scoped `/api/orders` while keeping unprivileged users (`is_superuser=False` without `Membership`) blocked with `403`.
- Audit and retire zero-reference legacy/dead routes (`/api/rag`, `/api/mcp`, `/api/factor` + obsolete v1 duplicates) cleanly after updating tests.

---

## 3. Batch 2 — Frontend 4+1 Workbench Architecture

| Route | View Name | Consolidated Existing Features |
| :--- | :--- | :--- |
| `/` | **作战终端 (Combat Terminal)** | Dashboard + Manipulation Radar + SMC Chart Overlays + Hotspot/X Live Feed + Persistent Signal/Paper Rail + Onboarding Bar |
| `/factory` | **量化工厂 (Quant Factory)** | Strategy Workspace + Composable Canvas (Indicators + AlphaLoop Signals + Hotspots/X) + 5-Step Pipeline (`Compose -> Validate -> Backtest -> 72h Dryrun -> Readiness`) + Shadow Patch Upgrade Drawer |
| `/trade` | **实盘与风控 (Trade & Risk)** | Execution Center + Orders/Positions/Trace + Reconciliation (`StateLease`) + Risk Rules / Stop Protection / Circuit Breakers + Emergency Stop |
| `/research` | **投研与战绩 (Research & Stats)** | AI Research Room + Scheduled Agent Hunters + Market Sentiment + Signal/Radar Paper Win-Rate Leaderboard + ML Training Panel |
| `/settings` | **连接与设置 (Connections & Settings)** | Connections (Exchanges/Market/Onchain/News/X/LLM) + Split Workstation Settings (Appearance, Execution Runtime, Members, Alert Rules; SaaS Platform Admin folded) |

Legacy paths (`/live-readiness`, `/strategy`, `/backtest`, `/market-structure`, `/structure-matrix`, `/manipulation`, `/execution`, `/orders`, `/reconciliation`, `/risk`, `/stop-protection`, `/circuit-breakers`, `/ai-research`, `/agent-platform`, `/signals`, `/sentiment`, `/growth`, `/failure-clustering`, `/optimization`, `/connections`, `/services`) redirect cleanly with query tabs (`Navigate` with tab params) so deep links never break.
