# AlphaLoop Full-Width Ultrawide Adaptation & Surveillance Radar Redesign Spec

**Date:** 2026-12-04  
**Status:** Approved (`implementation_plan.md`)  
**Scope:** Web Frontend (`web/`) — Global Shell, 4+1 Workbenches, and `ManipulationRadarPage`

---

## 1. Objectives

1. **Eliminate Half-Screen Blank Margins on Large Displays (2K / 4K / Ultrawide)**:
   - Replace hardcoded `max-w-[1520px]`, `max-w-[1440px]`, `max-w-[1340px]`, and `max-w-[980px]` container caps across the global header, domain navigation, workbench frames, and feature pages with a unified full-width fluid shell (`w-full px-5 xl:px-7 2xl:px-8`).
   - Preserve focused readable widths for modals (`ObsidianModal`), drawers (`ObsidianDrawer`), command palette (`CommandPalette`), and authentication cards (`LoginPage`, `InviteAcceptPage`).
   - Expand widescreen (`2xl:` / `min-[1840px]:`) grid layouts and chart heights so large monitors display higher signal density rather than stretched single columns.

2. **Redesign `ManipulationRadarPage` Around Live Hunting, Manipulation Replay, and Orderbook Clash**:
   - Replace the static `304x304` SVG polygon radar (`CustomSurveillanceRadar`) with a domain-authentic surveillance workstation built in the Obsidian & Tungsten Amber design system (`BorderGlow`, `GlareHover`, `SpotlightCard`, `SplitFlapText`, `SloshGauge`, `DeskChart`):
     - **Top Hunting Ribbon (`RadarScannerRibbon`)**: 60fps canvas oscilloscope sweep across live `useScannerHits` + `useManipulationScores` targets (respecting `prefers-reduced-motion: reduce`), clickable peaks, pause/resume toggle, WS live badge, and one-click whole-market scan (`useRunMarketScan`).
     - **Stage A — Manipulation Replay & Intent Dissection (`RadarReplayStage`)**: Real `DeskChart` (`/api/v2/trace/candles`) synchronized with a 4-step storyboard scrubber (`caseDetail.timeline` + `evidence_layers`) and auto-replay mode, displaying explicit whale intent (`trading_signal.aggressive.rationale` / `reasoning`) alongside `SplitFlapText` lifecycle state.
     - **Stage B — Orderbook Depth & Capital Clash (`RadarReplayStage`)**: Side-by-side breakdown of `B_orderbook` / `A_price` trap metrics (`liquidity_trap_score`, `stop_hunt_score`, `pump_dump_score`, real features) and `C_onchain` / `E_cross_market` capital pressure (`holder_concentration_score`, `funding_squeeze_score`, `SloshGauge`).
     - **Right Command Wing (`ManipulationRadarPage`)**: 5-stage FSM filter (`suspected` → `collapse`), active/all `RubberSegment` toggle, caught scanner hits & persistent cases list (`CaseDetailDrawer` deep-dive), interactive A–E 5-layer fingerprint inspector (`evidence_layers`), live alert feed, and 3 strategy synergy exits (Risk Filter, Paper Follow via `usePromoteScannerHit` / `usePushManipulationSignal`, Full-Market Backtest).
   - Provide clear offline/empty-state standby UI inside the chart and ribbon when the backend or market data providers are unavailable.
