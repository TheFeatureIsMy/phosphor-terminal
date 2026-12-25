# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary**: Quantitative trading beginners who already have real trading ideas and want to discover cross-market opportunities, test ideas safely in zero-money Paper simulation, build/backtest disciplined automated strategies, avoid market manipulation traps, and graduate safely to small live capital.
- **Secondary**: Power quantitative traders scanning 50+ multi-asset tickers via keyboard, comparing backtest runs A/B, editing DSL rules inline, and monitoring 24/7 automated scanners and live risk breakers.

## Product Purpose

AlphaLoop is an AI-driven multi-asset quantitative strategy platform spanning Crypto, A-Share, HK, and US equities. It turns market discovery and plain-language trading hypotheses into validated, backtested, manipulation-screened automated strategies that move cleanly from Paper verification to guarded live execution.

## Positioning

AlphaLoop is a **quantitative strategy studio and research workstation** — NOT a manual discretionary spot/futures exchange. Every workflow serves strategy discovery, basket screening, anti-manipulation defense, backtesting, Paper signal validation, and 11-gate risk-governed automation.

## Operating Context

- Daily high-density desktop workstation (`Operate` mode) used for multi-hour market scanning, multi-timeframe structure verification, strategy authoring, backtest comparison, and risk oversight.
- Real-time data cadence: WebSocket `market_ticks` (2.5s), Crypto poll (10s), Equity poll (20s), Paper MTM (15s), 24/7 `MarketScannerScheduler` (60s).
- Core 5 workbenches: 作战终端 (`/`), 策略工坊 (`/factory`), 实盘与风控 (`/trade`), 全景雷达 (`/radar`), 投研与战绩 (`/research`), plus 连接与设置 (`/settings`).

## Capabilities and Constraints

- **Confirmed Visual Commitment**: Preserve the user's 3-theme system (`碳黑 Obsidian`, `钛绿 Acid Volt`, `铂金 Frosted Platinum`) and clean smooth flat matte pill buttons (strictly zero faux-3D button gradients or bevels).
- **Hard E2E Contracts**: Preserve accessible navigation names (`作战终端`, `量化工厂`, `全景雷达`, `投研与战绩`, `连接与设置`), `/` auto-patrol activation (`激活 24/7 自动巡检` → toast `24/7 自动巡检已激活`), and `/factory` / `/radar` / `/research` / `/settings` test selectors.
- **Financial Craft Floor**: Tabular numerals with consistent decimal precision, ≥11px typography floor, WCAG AA ≥4.5:1 contrast, full keyboard/focus-visible coverage on every interactive control, honest backend status reporting (no fabricated progress stages), and two-step safety confirmation on destructive/operational actions.

## Product Principles

1. **Quant Platform Truth First**: Every interaction supports opportunity screening, strategy engineering, backtesting, and automated risk control — never manual exchange gambling.
2. **Earned Familiarity Over Novelty**: In `Operate` mode, consistent controls, predictable keyboard flows, and scannable financial figures build trust faster than decorative novelty.
3. **Plain-Language Financial Rigor**: Translate institutional jargon (SMC zones, manipulation stages, risk gates) into clear Chinese with contextual tooltips without hiding real numbers.
4. **Honest System Feedback & Guardrails**: Never fake progress or swallow errors silently; protect high-stakes actions (live ignition, emergency stop, closing positions, deleting 24/7 patrols, stopping active runs) with clear confirmation.
