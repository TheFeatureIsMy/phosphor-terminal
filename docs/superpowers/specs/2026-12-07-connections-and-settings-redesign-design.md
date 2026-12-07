# Connections & Settings UI/UX Redesign (ReactBits + Obsidian Volt Studio)

Date: 2026-12-07
Scope: `web/src/features/settings/ConnectionsPage.tsx`, `web/src/features/settings/SystemSettingsPage.tsx`

## 1. Problem Statement

Both pages previously suffered from stacked flat boxes, oversized header chrome above the fold, poor spatial utilization, generic modal dialogs, hardcoded dark hex colors (`#0f1218` / `#141821`) that hurt light-theme contrast, and bottom dock overlap (`<Dock />`).

## 2. Design System & ReactBits Component Grammar

- **Theme-first tokens**: Strictly use CSS custom properties (`var(--bg)`, `var(--card)`, `var(--surface)`, `var(--border)`, `var(--accent)`, `var(--text)`, `var(--on-accent)`) so both **Obsidian Dark** and **Editorial Daylight** stay crisp.
- **Tactile ReactBits components**:
  - `SpotlightCard`: Interactive cursor spotlight + subtle border glow on connector cards and bento panels (`borderGlow={0.4}`, `spotlightSize={220}`).
  - `BorderGlow`: Reserved exclusively for active primary providers (`is_active === true`) and key live-status summaries.
  - `GlareHover`: Theme material cards and high-value mode tiles (`rimGlint={active}`).
  - `ObsidianDrawer`: Slide-over right-hand **Provider Configuration Studio** (`maxWidth="max-w-[560px]"`) replacing the cramped modal, keeping page context visible while testing connections, tuning priority weights via `WakeSlider`, and switching LLM roles (`RubberSegment`).
  - `RubberSegment`, `SquishSwitch`, `WakeSlider`, `SpecularButton`, `CountUp`, `AnimatedList`, `StatusMark`: Tactile interactive controls with `prefers-reduced-motion` support and accessible `aria-selected` / `role="tab"` semantics.
- **Dock clearance**: Add `pb-28` on page wrappers so bottom cards and controls are never occluded by the floating bottom Dock.

## 3. Spatial Architecture

### 3.1 Connections Page (`ConnectionsPage.tsx`)
1. **Compact Header & Live Telemetry Bar**: Title + `CountUp` configured/total counters + quick action triggers (`探测本机服务`, `批量导入 .env`), eliminating the stacked warning & duplicate banners above the grid.
2. **2-Column Studio Split (`lg:grid-cols-[248px_1fr]`)**:
   - **Left Category Rail**: 6 connection groups (`交易`, `行情`, `消息`, `链上`, `通知`, `模型`) with `motion` spring active indicator, configured progress bar, and live resolved primary route hint per group.
   - **Right Workspace**: Unified search + status filter (`全部` / `已配置` / `未配置`) + clickable **Live Routing Ribbon** + dense 2-col (`xl:grid-cols-2 2xl:grid-cols-3`) `SpotlightCard` / `BorderGlow` connector cards.
3. **Slide-Over Configuration Drawer (`ObsidianDrawer`)**:
   - Top status capsule (enabled/disabled, `设为主力`, ping latency, test result banner).
   - Non-secret draft recovery (`sessionStorage`), clean `RubberSegment` for Demo/Live or Paper/Live and LLM Role (`default` / `fast` / `reasoning` / `fallback`), and `WakeSlider` + precision number input for Priority (`0–10000`).

### 3.2 Workstation Settings (`SystemSettingsPage.tsx`)
1. **Grouped Left Rail**: Clear split between personal workstation controls (`外观与偏好`, `执行运行时`, `告警规则`, `成员`, `高级`) and platform SaaS administration (`租户`, `设备会话`, `审计日志`, `系统参数`) while preserving existing E2E labels/selectors.
2. **Bento Appearance & Preferences Grid**: Theme swatches (`GlareHover`) + interactive Workstation Controls (`SquishSwitch` for Zen Mode, `RubberSegment` for default market view) + keyboard shortcut strip (`⌘K`, `Esc`) to eliminate the empty viewport void.
3. **Unified Cards & Polish**: Consistent hairline cards, theme-safe `BorderGlow` / `SpotlightCard` containers, clean member/session/alert rows, and proper empty/error messaging.
