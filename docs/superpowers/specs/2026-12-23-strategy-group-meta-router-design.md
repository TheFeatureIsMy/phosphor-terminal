# Strategy Group & Optional Meta-Router Architecture Design

> **Date:** 2026-12-23  
> **Status:** Approved (Phase 1 MVP)  
> **Scope:** Backend (`domain/strategy_group`, `alembic`, `schemas/strategy_group`, `repositories/strategy_group_repository`, `services/portfolio_router_service`, `services/strategy_group_service`, `routers/strategy_groups`, `scripts/seed_a_share_strategy_groups`), Web (`features/strategy-workspace/StrategyGroupPanel`, `lib/types`, `lib/hooks`, `StrategyWorkspacePage`)

## 1. Context & Empirical Rationale

AlphaLoop's core `StrategyV2` / `StrategyVersion` / `StrategyRuleDSL` v2.5 model represents a single rule-based strategy. `CapitalPool` groups risk budgets across multiple `StrategyVersion` rows, but lacks first-class portfolio composition, per-leg enable/weight controls, cross-strategy order netting, and allocation-mode comparison.

Empirical testing (2016-01-04 to 2026-12-23, causal T+1, multiplicative QFQ) on both the 4-stock 3-regime benchmark and full CSI 300 (300/300) yields two clear architectural boundaries:

1. **Must-Have (`StrategyGroup` + `PortfolioMerger`)**:
   - Independent leg attribution isolated a losing `bear` leg (`-6.7%`, 2023+ `-0.8%`). Disabling it lifted the shared-slot portfolio from `+65.5%` to `+70.8%` (2023+ `+0.8%`).
   - Order netting cut turnover by `6.7%` (equal-weight) and `20%` (shared-slot vs hard switch).
   - `shared_slot` allocation eliminates the `1/3` dead-cash lockup of naive equal-weight splits (avg invested `14.2%`).
2. **Optional Overlay (`MacroRegimeRouter` soft weights)**:
   - On the 4-stock benchmark, a 510300 macro soft-weight router (`C_Router`, Sharpe `+0.26`, `+18.6%`) underperformed both `equal_weight` (Sharpe `+0.35`, `+18.6%`) and `shared_slot` without the bear leg (Sharpe `+0.44`, `+70.8%`).
   - Macro routing must therefore remain an **optional, pluggable mode** (`allocation_mode="soft_router"`) rather than a mandatory execution gate.

Furthermore, blending weaker strategies into a stronger core (`75% Q-Mom + 25% S1` = `+13.3%/y` vs pure `Q-Mom T8/T10` = `+17.5%–17.6%/y`) can dilute alpha. The product UI surfaces this caveat explicitly when composing multi-leg groups.

## 2. Data Model & Multi-Tenant RLS

Three new tables extend the schema without modifying `strategies_v2` or `strategy_versions`:

1. **`strategy_groups`**: Portfolio container owned by a tenant.
   - `allocation_mode`: `shared_slot` (default) | `equal_weight` | `soft_router` | `custom_weight`
   - `benchmark_symbol`: optional ticker for `soft_router`; auto-inferred by member market when omitted (`a_share → 510300.SH`, `crypto → BTC/USDT`, `us_stock → SPY`, `hk_stock → 02800.HK`)
   - `capital_pool_id`: optional FK to `capital_pools.id` (same-tenant validated)
   - `max_gross_exposure` (`0 < x <= 1`, default `1.0`), `max_symbol_weight` (default `0.25`), `min_rebalance_delta` (default `0.005`)
   - `router_config`: JSON storing optional `confirm_weeks` and `weight_matrix`
   - `status`: `draft` | `active` | `paused` | `archived`
2. **`strategy_group_members`**: Child leg linking `StrategyGroup` to `StrategyV2` (and optional pinned `StrategyVersion`).
   - `UniqueConstraint("group_id", "strategy_id")`
   - `role_key`: `bull` | `range` | `bear` | `core` | `satellite` | `custom`
   - `enabled`, `base_weight` (`0..1`), `max_weight_cap` (`0..1`), `priority`
3. **`strategy_group_rebalance_runs`**: Immutable audit snapshot of `preview`, `compare`, and (Phase 2) `paper` / `live` runs.
   - Stores `intents_snapshot`, `merged_orders`, `regime_snapshot`, and `metrics_summary` (`netting_saved_weight`, `gross_exposure`, `cash_reserve`, `order_count`).

### Tenant Isolation
- `StrategyGroupMember` and `StrategyGroupRebalanceRun` register SQLAlchemy `before_insert` hooks to backfill `tenant_id` from parent `strategy_groups.tenant_id` (matching `CanvasDraft` and `StrategyRiskPolicyBinding`).
- Alembic migration (`down_revision = "a4c7e9f1b2d0"`) enables strict PostgreSQL RLS (`tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::int`) with policy names `tenant_isolation_<table>`, guarded by `bind.dialect.name == "postgresql"` for SQLite dev compatibility.
- Service layer validates same-tenant ownership when binding `capital_pool_id` or attaching `StrategyV2` members.

## 3. Service & API Contract (`/api/v2/strategy-groups`)

Reuses `app.services.portfolio_router_service` (`PortfolioMerger`, `MacroRegimeRouter`, `StrategyIntent`, `MergedOrder`), extended backward-compatibly with:
- `custom_weight` mode (`custom_weights: dict[str, float]`)
- `max_gross_exposure` portfolio-level proportional scaling

### Phase 1 Endpoints
- `GET /api/v2/strategy-groups` — tenant-scoped list with member counts and latest run summary
- `POST /api/v2/strategy-groups` — create group
- `GET /api/v2/strategy-groups/{group_id}` — group detail with members & inferred benchmark
- `PATCH /api/v2/strategy-groups/{group_id}` — update metadata, mode, exposure caps, router config
- `DELETE /api/v2/strategy-groups/{group_id}` — delete (returns `409` if `paper`/`live` runs exist)
- `POST /api/v2/strategy-groups/{group_id}/members` — attach strategy leg (same-tenant checked)
- `PATCH /api/v2/strategy-groups/{group_id}/members/{member_id}` — toggle `enabled`, adjust weight/cap/role
- `DELETE /api/v2/strategy-groups/{group_id}/members/{member_id}` — detach leg
- `POST /api/v2/strategy-groups/{group_id}/rebalance-preview` — dry-run netting preview persisted as `mode="preview"`
- `POST /api/v2/strategy-groups/{group_id}/compare` — side-by-side comparison across `shared_slot`, `equal_weight`, `soft_router`, and `custom_weight`, persisted as `mode="compare"`
- `GET /api/v2/strategy-groups/{group_id}/runs` — paginated audit history

### Phase 2 (Deferred)
- `POST /api/v2/strategy-groups/{group_id}/rebalance-runs` dispatching through `CommandBusService` (`aggregate_type="strategy_group"`), gated by `EmergencyStopService`, `AccountRiskFirewall`, and `TradeIntentService` four-layer position clipping.
- Multi-stock historical equity curve comparison via `UniverseBacktestService`.
- iOS read-only portfolio summary view (`macos-app/AlphaLoopIOS/`).

## 4. Web UI Integration

Mounted inside `QuantFactoryPage` → `STEP 1` (`StrategyWorkspacePage`), adding a compact switcher in the list view (`单策略库` | `多策略组合`) backed by `StrategyGroupPanel.tsx`:
- Group cards showing allocation mode badge, enabled leg count, gross exposure cap, and latest netting savings.
- Inline member table with enable/disable toggle, role selector, `base_weight` / `max_weight_cap` controls, and add/remove strategy actions.
- Dry-run netting preview panel and 4-mode comparison table (`shared_slot`, `equal_weight`, `soft_router`, `custom_weight`).
- Optional `soft_router` configuration section displaying inferred/custom benchmark symbol, `confirm_weeks`, soft weight matrix editor, and empirical caution note.

## 5. Verification Strategy
- Backend pytest suite (`tests/test_strategy_groups.py`, `tests/test_qmom_and_portfolio_router.py`): CRUD, cross-tenant isolation, `409` delete protection, netting math, `max_gross_exposure` scaling, `custom_weight` and `soft_router` behavior, benchmark inference.
- OpenAPI parity (`scripts/check-web-openapi-parity.py`): `Unmatched = 0`.
- Web typecheck & build (`npx tsc -b && npm run build`).
