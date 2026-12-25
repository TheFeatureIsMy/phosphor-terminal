# AlphaLoop Design System (`DESIGN.md`)

> Single source of truth for AlphaLoop's production web workstation (`web/src/index.css` & `web/src/theme/ThemeProvider.tsx`). Synchronized with `PRODUCT.md`.

## 1. Design Philosophy & Product Positioning
AlphaLoop is an **AI-driven multi-asset quantitative strategy platform** (A-Share, Crypto, HK/US equities) in `Operate` mode — engineered for calm daily screening, plain-Chinese rule authoring, historical backtesting, paper observation, anti-manipulation screening, and gated live deployment.
- **Not a Manual Exchange**: Never introduce exchange leverage/gambling surfaces; auxiliary stock broker routing tickets remain collapsed behind secondary controls so automated strategy monitoring leads.
- **Restrained Accent Hierarchy**: Selection states (`--nav-sel`) use calm elevated dark slate / emerald glass tint with subtle hairline borders, strictly reserving solid primary CTA color (`--ink-cta`) for the 1–2 primary actions per screen.
- **Honest Financial Feedback**: Loading skeletons, explicit retry banners, real backend job status (`role="status"`), inline 2-step confirmation for destructive/runtime stops, and non-silent error handling everywhere.

## 2. Dual-Terminal Dark Theme System & Polarity
Both themes are user-selectable dark workstation palettes (`data-palette`), switching smoothly via View Transitions API while respecting `prefers-reduced-motion`. All core text and semantic colors maintain WCAG 2.1 AA >= 4.5:1 contrast.

### Theme 1 (Default): `volt` — VOLT 电光终端 (VOLT Terminal)
- **Surfaces**: `--bg #0a0a0c`, `--card #121216`, `--surface #17171c`, `--surface-2 #1f1f26` (flat matte charcoal, zero decorative blur)
- **Ink**: `--text #f5f6f8`, `--text-2 #9ba0ae`, `--text-3 #767c8a`
- **Primary CTA (strictly 1–2 per viewport)**: `--ink-cta #d8ff3d` / `--on-ink-cta #0a0a0c`; Focus & indicator accent `--accent #d8ff3d`
- **Active Nav / Tab Selection (calm)**: `--nav-sel #22232b` / `--on-nav-sel #f5f6f8` with `--nav-sel-border rgba(216,255,61,0.34)` and `--accent-text` icons
- **Semantics (Intl default)**: `--bull #3df584`, `--bear #ff4d6d`, `--warn #ffb84d`, `--info #38bdf8`
- **Geometry**: Crisp `8px–14px` technical corners; clipped trapezoid `.volt-logo-mark`

### Theme 2: `cyber` — 赛博终端玻璃 (Cyber Terminal Glass)
- **Surfaces**: `--bg #09090b` with restrained atmospheric mesh/grid, `--card rgba(24,24,27,0.56)` (`backdrop-filter: blur(14px)`), `--surface rgba(255,255,255,0.035)`
- **Ink**: `--text #fafafa`, `--text-2 #a1a1aa`, `--text-3 #71717a`
- **Primary CTA**: `--ink-cta #00ff9d` / `--on-ink-cta #0a0a0a`
- **Active Nav / Tab Selection**: `--nav-sel rgba(0,255,157,0.10)` / `--on-nav-sel #00ff9d` with uniform `1px` emerald border (no single-sided tab bars)
- **Semantics (Intl default)**: `--bull #00ff9d`, `--bear #ff3b3b`, `--warn #ffb800`, `--violet #a855f7`
- **Geometry**: Sharp `2px` controls/tabs, `4px` wells, `8px` glass cards (preserving round switches and indicator dots)

### A-Share / International Color Polarity (`data-polarity`)
- Users toggle **国际绿涨红跌 (`intl`)** vs **A 股红涨绿跌 (`cn`)** in the sidebar utility strip and Settings (`ThemeProvider.polarity`).
- `[data-polarity="cn"]` swaps `--bull` / `--bear` across both palettes automatically.
- Currency prefixes follow active market scope (`¥` A-Share, `HK$` HK, `$` Crypto/US) via `lib/format.ts`.

## 3. Typography & Numeric Precision
- **Display**: `Archivo Variable`, `Archivo`, `-apple-system`, `PingFang SC`, sans-serif
- **Body**: System UI / `PingFang SC` (`volt`), `IBM Plex Mono` / `PingFang SC` (`cyber`)
- **Financial Mono**: `JetBrains Mono` (`volt`), `IBM Plex Mono` (`cyber`) with `.tnum` (`font-variant-numeric: tabular-nums`) mandatory on all prices, PnL, percentages, ratios, timestamps, and table columns.
- **Formatting**: All prices and volumes go through `formatPrice()` / `formatVolume()`; all backend status & exit tokens go through `formatStatusCn()` / `formatExitReasonCn()`.
- **Minimum Size Floor**: `11px` strict floor everywhere across both themes, ticker tape, sidebar, table headers, and badges.

## 4. Layout Architecture & Information Hierarchy
- **Collapsible Left Sidebar (`AppSidebar`, 228px / 68px)**: 5 primary workbenches (`作战终端`, `全景雷达`, `策略工坊`, `实盘与风控`, `投研与战绩`) + `连接与设置`, Paper/Live Readiness card, 2-theme switcher, color-polarity toggle, `⌘K` search, and Emergency Stop trigger.
- **Unified Telemetry Ribbon (`VoltTickerTape`, 30px) + Single 52px Top Bar**: All 6 primary workbenches mount dedicated single-row 52px top bars (`CombatTopBar`, `RadarTopBar`, `FactoryTopBar`, `TradeTopBar`, `ResearchTopBar`, `SettingsTopBar`) using unified `SpringPillTabs`, responsive market selectors across every viewport width (`<1280px` select + `>=1280px` pills), and zero mobile collisions.
- **Theme-Synced Boot (`LandingPage` & `LoginPage`)**: Boot splash and login gate share active VOLT/Cyber palette tokens and respect `prefers-reduced-motion`.

## 5. Accessibility & Interaction Standards
- **Focus & Keyboard**: Global `:focus-visible` ring on all buttons, links, inputs, selects, and textareas; `useDialogFocus` focus trap on modals and drawers; WAI-ARIA `listbox`/`option` on `VoltSelect`, roving arrow focus on `SpringPillTabs`.
- **Sticky Tables**: All data tables wrapped in `.matrix-scroll` with `whitespace-nowrap` headers and `scroll-padding-top` matching sticky headers.
- **Motion**: Smooth exponential ease-out (`cubic-bezier(0.22, 1, 0.36, 1)`), zero bounce/elastic overshoot, full `prefers-reduced-motion` support.
