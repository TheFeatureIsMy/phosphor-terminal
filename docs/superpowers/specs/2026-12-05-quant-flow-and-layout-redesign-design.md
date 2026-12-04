# AlphaLoop Closed-Loop Quant Pipeline & Feature-Tailored UI/UX Redesign

> **Date:** 2026-12-05  
> **Status:** Active  
> **Supersedes:** Partial layout decisions in `2026-12-05-market-and-sector-portfolio-mode-design.md` (retains all backend sector/universe capabilities)  
> **Benchmarks Studied:** Koyfin, OpenBB Workspace, TradingView Supercharts + Screener, Composer.trade, QuantConnect Tearsheet, Perplexity Finance, Nansen / Arkham / Coinglass, Robinhood Legend

---

## 1. Research Synthesis & Root Problems Identified

Auditing AlphaLoop against leading institutional & modern web quant terminals revealed 4 core UX failures:
1. **Box-Inside-Box Visual Fatigue & Redundant Controls**:
   - On `CombatTerminalPage`, scanning controls existed in 3 places at once (top header button, left rail scanner card, center sector strip) while nested cards squeezed the Sector Heatmap & Basket into scrolled containers.
2. **Same Grid/Card Layout Regardless of Feature Nature**:
   - Market Discovery (`/`), Surveillance (`/radar`), AI Research (`/research`), Strategy & Backtest Tearsheet (`/factory`), and Execution Desk (`/trade`) each require radically different spatial architectures:
     - **Koyfin / TradingView** use *Sector Heatmap + Full-Width Screener Table -> Right Contextual Side-Inspector (chart + actions)* for Discovery.
     - **Nansen / Arkham / Coinglass** treat Surveillance as a *Real-Time Anomaly Matrix Table + 5-Layer Fingerprint + Slide/Right Replay Inspector* with muted semantic risk colors (`amber/crimson` strictly for anomalies) and explicit toxic exclusions.
     - **Perplexity Finance / OpenBB Copilot** design AI Research as a *Split Memo Canvas (Natural-Language Thesis Bar -> Left Run Rail -> Hero Verdict + Sector Basket Comparison + Interactive Tabbed Evidence/DAG/Debate)*, hiding raw knobs under progressive disclosure.
     - **Composer.trade / QuantConnect** structure Strategy & Backtesting around an *Always-Visible Portfolio Tearsheet (Top Vital Stats Bar -> Stacked Growth Equity + Underwater Drawdown Chart -> Sector/Symbol Attribution -> Walk-Forward Windows & Trade Log)* alongside a clean Strategy Blueprint workflow.
     - **Robinhood Legend / Institutional Execution Desks** center Live Execution & Risk on *Portfolio Allocation by Sector + Active Multi-Symbol Positions & Orders + Visual Risk Guardrails*, closing the feedback loop back into optimization.
3. **Zero Persistent Closed-Loop Context Across Screens**:
   - Each page acted as an island (`useState(meta.defaultSymbol)`), losing basket selection, radar blacklists, AI research verdicts, and strategy backtest runs when switching modules.

---

## 2. Closed-Loop End-to-End Architecture (`QuantFlowProvider`)

A shared React context (`web/src/lib/quantFlow.tsx`, persisted in `localStorage` key `alphaloop_quant_flow_v1`) synchronizes a single end-to-end **Quant Pipeline Campaign** across all 5 workbenches:

```text
Step 1: 市场发现与选池 (/)
   └─ Picks Market + Sector + Screener Basket (basketSymbols)
       ▼
Step 2: 雷达排雷与防割 (/radar)
   └─ Audits basket + sector anomalies -> outputs cleanBasket & excludedSymbols (manipulation blacklist)
       ▼
Step 3: AI 深度研判与论证 (/research?tab=ai)
   └─ Runs Multi-Agent Debate on Sector / Clean Basket -> records researchRunId, verdict (rating, direction, confidence, summary)
       ▼
Step 4: 策略构建与组合回测 (/factory?tab=compose | backtest)
   └─ Materializes Rule DSL (cleanBasket + excludedSymbols filter + AI direction/thresholds) -> runs Universe/Sector Portfolio Backtest Tearsheet -> promotes verified strategy
       ▼
Step 5: 模拟/实盘运行与风控 (/trade)
   └─ Deploys multi-symbol Paper/Live basket, monitors Sector Exposure & Risk Firewall -> feeds trade attribution back into Step 4 Evolution
```

### Compact Global Pipeline Bar (`QuantPipelineRail`)
Rendered cleanly right beneath `GlobalStatusBar` (hidden in Zen Focus Mode and Auth routes):
- Displays compact clickable status pills for Steps 1–5 with live progress indicators (`basket.length`, `excluded.length`, `verdict.rating`, `backtestReturn%`, `activePaperCount`).
- Clicking any step jumps immediately without losing campaign context; each workbench exposes a primary **"下一步：前往 Step N+1 →"** handoff CTA carrying the live flow state.

---

## 3. Feature-Tailored Screen Designs

### Screen 1: 全市场发现终端 (`CombatTerminalPage`, `/`) — *Koyfin / TradingView Screener Pattern*
- **Eliminates**: Duplicate left-rail scanner list + nested scroll traps + bottom chart squeeze.
- **Layout**:
  1. **Compact Flow & Breadth Strip** (Top): Single unified Market/Sector breadth bar (`上涨家数比 · 均值涨跌 · 领涨行业 · 成交额`), Scan Preset pills (`放量突破 / 相对强弱 / 费率挤压 / 超卖反抽 / 综合`), and 1 primary CTA: **"送入雷达排雷 ({basket.length}) →"**.
  2. **2-Zone Asymmetrical Workbench (`minmax(0, 1.55fr) + 400px Right Inspector`)**:
     - **Left/Center Hero (`全市场与行业发现盘`)**:
       - *Zone A — Sector Rotation Heatmap*: Clean responsive tiles showing Sector Name, Market tag (when `all`), Avg 24h %, Breadth bar, Volume Surge, and top 2 leaders. Clicking selects sector across the whole workflow.
       - *Zone B — Institutional Multi-Asset Screener Table*: Clean sortable monospaced data table (`选中 | 标的 | 行业 | 现价 | 24h涨跌 | 24h成交额 | 量比 | 评分 | 操作`), removing cluttered stacked card boxes and supporting multi-select checkboxes to form `flow.basketSymbols`.
     - **Right Contextual Inspector (`所选标的精查 & 快照`)**:
       - Synced to whichever ticker user clicks in the Screener Table: Live `DeskChart` (`O/H/L/C` + SMC `FVG/OB` lines + Manipulation markers) + AI quick jump + Single-click `+Paper 观察` + Right-rail Signal/Paper & Hotspot switcher.

### Screen 2: 全景雷达排雷控制室 (`ManipulationRadarPage`, `/radar`) — *Nansen / Coinglass Surveillance Pattern*
- **Layout**:
  1. **Active Flow Audit Banner**: Highlights the current `flow.basketSymbols` being audited, how many flagged as high-risk (`flow.excludedSymbols`), and CTA **"隔离高危标的并进入 Step 3: AI 深度研判 →"**.
  2. **Left/Center Main Stage (`全市场异动扫描与排雷矩阵`)**:
     - Sector risk density strip + compact FSM lifecycle filter pills (`全部 / 嫌疑 / 吸筹 / 拉升 / 派发 / 砸盘`).
     - Clean **Surveillance Matrix Table** ranking active & scanned targets by `Manipulation Score (0–100)`, Volume Ratio, FSM Stage, Risk Tag, and explicit **"排除出策略篮子" Toggle** (`flow.toggleExclude(sym)`).
     - Clicking any row updates the right replay stage immediately.
  3. **Right Replay & 5-Layer Fingerprint Inspector**:
     - Houses `RadarReplayStage` + `一键回放作案过程` + 5-Layer Evidence Breakdown (`A 量价 / B 盘口 / C 链上 / D 舆情 / E 合约`) + Conservative/Aggressive Counter-Signals.

### Screen 3: AI 多智能体投研工作台 (`AIResearchRoomPage` & `ResearchReportShowcase`, `/research?tab=ai`) — *Perplexity Finance / OpenBB Pattern*
- **Layout**:
  1. **Context-Aware Prompt Stage**: Shows a slim **"一键基于当前清洗后篮子 ({cleanBasket.length} 只) 发起行业研判"** quick-launch action right above `PromptBar`, preserving clean natural-language `@SECTOR:*` / `@SYMBOL` resolution.
  2. **2-Zone Memo Workspace (`280px Run History Rail + 1fr Executive Memo`)**:
     - **Hero Verdict Header**: Rating + Direction + Confidence/Uncertainty gauges + Primary CTA: **"携带 AI 结论进入策略搭建 (Step 4) →"** (writes `flow.setResearchVerdict(...)` & navigates to `/factory?tab=compose`).
     - **Cross-Sectional Anchor Comparison Cards** (rendered prominently whenever `SECTOR:*` or `MACRO` snapshots return `anchors`): Compares sector leaders side-by-side (`Close`, `30-bar %`, `RSI14`) in tabular scannability.
     - **Clean Sub-Tabs inside Memo**: `① 执行摘要与多空交锋` | `② 8节点推演拓扑 DAG` | `③ 四席事实与证据溯源` — eliminating 2000px vertical scrolling.

### Screen 4: 策略工坊与机构级回测报告 (`StrategyWorkspacePage` & `BacktestSimulationPage`, `/factory`) — *Composer.trade / QuantConnect Tearsheet Pattern*
- **Strategy Compose (`?tab=compose`)**:
  - **1-Click Flow Materializer Banner**: When upstream `flow.cleanBasket` or `flow.researchVerdict` exists, displays a clean banner offering **"一键生成合规策略（带入 {cleanBasket.length} 只安全标的 + 屏蔽 {excluded.length} 高危 + AI 参数）"** directly into the Canvas / Backtest pipeline, while keeping `新建策略` modal & `smoke.spec.ts` locators untouched!
  - Clean 3-column Blueprint Grid alongside existing saved strategies (`StrategyCardGrid`).
- **Backtest & Tearsheet (`?tab=backtest`)**:
  - **Split Tearsheet Workspace** (`360px Run Selector + Continuous Controls` | `1fr Portfolio Tearsheet Canvas`):
    - Selecting ANY historical run (or immediately after running `全市场 & 行业板块组合回测`) populates an always-visible **QuantConnect-Style Tearsheet**:
      - Zone A: Vital KPI Strip (`总收益`, `超额 Alpha`, `Sharpe`, `最大回撤`, `胜率`, `盈亏比`, `成交笔数`) + **"部署至 Step 5 模拟与风控 →"** button.
      - Zone B: Dual Stacked SVG Charts (`权益净值曲线` + `水下回撤 Underwater Drawdown %`).
      - Zone C: Tabbed Diagnostics (`行业与标的归因` | `Walk-Forward 换仓窗口` | `成交审计明细` | `Freqtrade 模拟进程状态`).
    - Clicking a row stays instant in-page; full modal options (`全市场回测`, `新建运行`) remain accessible from header CTA.

### Screen 5: 实盘执行与组合风控台 (`TradeRiskPage` & `ExecutionCenterPage`, `/trade`) — *Robinhood Legend / Institutional Desk Pattern*
- **Portfolio & Sector Exposure Top Strip**:
  - Aggregates active Paper positions & live positions by **Market & Sector Exposure** (`sectors`), showing total deployed vs cash reserve, Risk Firewall utilization gauge, and active flow status.
  - Direct **"送入 Step 4 归因与影子进化 →"** action on execution records to close the continuous loop.

---

## 4. Compatibility & Constraints

- **All `web/e2e/smoke.spec.ts` locators preserved 100%**: `作战终端`, `连接与设置`, `工作站偏好 & 告警规则`, `显示平台 SaaS 管理`, `租户`, `成员`, `添加成员`, `量化工厂`, `新建策略`, `策略名称`, `创建`, `回测`, `启动回测`, `回测已提交`.
- **Theme parity**: Pure semantic CSS tokens (`bg-card`, `bg-surface`, `text-text`, `text-text-2`, `border-border`, `accent-soft`) across Dark Obsidian & Warm Daylight modes.
- **OpenAPI parity**: Strictly uses verified backend endpoints (`Unmatched = 0`).
