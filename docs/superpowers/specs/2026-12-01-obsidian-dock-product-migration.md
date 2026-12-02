# AlphaLoop Obsidian & Kinetic CommandDock Product Migration Spec

**Date:** 2026-12-01  
**Status:** Approved (`implementation_plan.md`)  
**Scope:** Production Web (`web/`) & Native iOS (`macos-app/AlphaLoopIOS/`)

## 1. Visual System: Obsidian & Tungsten Amber

Replaces legacy VOLT Lime (`#d8ff3d`) and daylight theme overrides across Web and iOS with an institutional dark-first design system validated in `/previews`:

| Role | Hex / Token | Usage |
|---|---|---|
| Primary Canvas | `#07090d` (`--bg`) | Root backdrop with subtle `LightRays` & `Noise` atmosphere |
| Elevated Card | `#0f1218` (`--card`) | Primary cards with `1px` `rgba(255,255,255,0.08)` hairlines |
| Inset Surface | `#141821` (`--surface`) | Inputs, nested rows, secondary chips |
| Primary Accent | `#e5a93c` (`--accent`) | Active indicators, highlights, tungsten hairline accents |
| Bull / Mint | `#14c878` (`--bull`) | Longs, healthy checks, realized positive return |
| Bear / Crimson | `#ef455a` (`--bear`) | Stops, hard blocks, E-STOP, drawdown breaches |
| Info / Cold Steel | `#60a5fa` (`--info`) | FVG / structure markers, AI slow-track tags |
| Kinetic Dock Pill | `#f8fafc` -> `#dce2ec` (`--nav-sel`) | Sliding platinum capsule inside bottom `CommandDock` |

## 2. Web Navigation & Full Route Preservation

- Replaces persistent left `<Sidebar />` with full-width canvas (`pb-24`) + bottom floating `CommandDock` + `GradualBlur` edge veil.
- `CommandDock` exposes 7 consolidated domain hubs (`概览`, `策略`, `结构`, `执行`, `风控`, `AI`, `系统`) with constant-width symmetrical expansion (`36px <-> 96px`), `rAF` `getBoundingClientRect()` interpolated platinum pill, `WarmTooltipGroup`, `1–7` domain hotkeys, and `Z` Zen Focus toggle.
- `DomainSubNav` renders a compact top pill bar for multi-route domains, preserving every existing React Router route (`/`, `/live-readiness`, `/strategy`, `/backtest`, `/growth`, `/failure-clustering`, `/optimization`, `/market-structure`, `/structure-matrix`, `/manipulation`, `/execution`, `/orders`, `/reconciliation`, `/risk`, `/stop-protection`, `/circuit-breakers`, `/ai-research`, `/agent-platform`, `/signals`, `/sentiment`, `/connections`, `/services`, `/settings`) and 100% of existing `hooks.ts` / backend bindings.
- `GlobalStatusBar` integrates a single-row institutional header (`GlareHover` brand mark, `StarBorder` Paper/Readiness pill, `useGlobalStatus()` telemetry, `⌘K` palette, Notifications, Settings direct link, and `EmergencyStopDialog` -> `POST /api/v2/emergency/stop`).

## 3. Native iOS Mirror (`macos-app/AlphaLoopIOS/`)

- Preserves the 5 existing `IOSRootView` tabs (`总览`, `策略`, `执行`, `风控`, `设置`), all shared `AlphaLoop/ViewModels/*`, `AlphaLoop/Services/*`, and `AlphaLoopIOSUITests` tab/button contracts with zero external SPM dependencies and zero `AppKit` imports in shared code.
- Upgrades `IOSTheme.swift`, adds native SwiftUI `Canvas` / `TimelineView` widgets (`IOSQuantControls.swift`: `CometDialView`, `SloshTankView`, `StopLadderRowView`, `HoldConfirmButton`), and redesigns `IOSDashboardView`, `IOSStrategiesView`, `IOSExecutionView`, `IOSRiskView`, `IOSSettingsView`, and `IOSLoginView` around Obsidian cards & tactile gestures.
