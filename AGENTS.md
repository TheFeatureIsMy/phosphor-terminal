# AGENTS.md

This file provides guidance for AI coding agents working in this repository.

AlphaLoop (`phosphor-terminal`, backend app title `PulseDesk` v2.5.0) is an AI-driven crypto quant trading terminal and multi-tenant SaaS platform.

> **Current direction (2026-11-15+):** **Web (`web/`) + iOS (`macos-app/AlphaLoopIOS/`) first** against a remote multi-tenant FastAPI server with PostgreSQL RLS and per-tenant execution isolation. `macos-app/AlphaLoop/` (macOS native UI) is paused (still compiled in CI and reused as shared Swift source for iOS). Android/Windows clients are deferred. See `docs/superpowers/specs/2026-11-15-web-ios-first-architecture-design.md` (supersedes the Flutter client plan in `2026-11-15-multi-client-saas-architecture-design.md`).

## Project Structure

```
phosphor-terminal/
├── backend/              Python 3.11 (CI) / 3.12 · FastAPI · SQLAlchemy · Pydantic v2 · Alembic
│   ├── app/              routers/ (+ admin/), services/, schemas/, domain/, models/, security/, workers/, middleware/
│   │   ├── runtime_loops.py  9 background loops/schedulers shared by API & worker_main.py
│   │   └── worker_main.py    Dedicated production worker process entrypoint
│   ├── alembic/          DB migrations (versions/); alembic.ini at backend root
│   └── tests/            pytest files mirroring service/router names (~1577 PG / ~1574 SQLite tests)
├── web/                  Primary Web client (React 19 · TS 5.8 · Vite 6 · Tailwind v4 · TanStack Query · optional Tauri 2 shell)
│   ├── src/features/     16 feature modules (auth, dashboard, backtest, execution, risk, strategy-workspace, ...)
│   └── e2e/              Playwright E2E tests
├── macos-app/            Swift 6.2 · SwiftUI (no SPM deps)
│   ├── AlphaLoop/        Paused macOS executable target + shared Swift source for iOS
│   ├── AlphaLoopIOS/     iOS SwiftUI app (generated via XcodeGen `project.yml`; `.xcodeproj` is gitignored)
│   ├── AlphaLoopIOSUITests/  iOS Simulator UI tests
│   └── Tests/            macOS XCTest target
├── canvas-web/           React 19 · Vite · @xyflow/react · dagre strategy DAG editor (embedded in WKWebView)
├── freqtrade/            Freqtrade user_data + PulseDeskUniversalStrategy (runs as docker-compose service)
├── deploy/               deploy/k8s/base/ (Kustomize) + deploy/postgres/init-tenant-roles.sh
├── scripts/              deploy.sh, preflight.sh, verify-tenant-isolation.sh, verify-migrations-postgres.sh, audit-tenant-schema.py, etc.
├── docs/                 architecture/ (00–20), product/, planning/, operations/, superpowers/specs/, user-guide/
└── docker-compose*.yml   Dev (`docker-compose.yml`), Prod (`docker-compose.prod.yml`), Runtime (`docker-compose.runtime.yml`)
```

## Build, Test, and Development Commands

**Backend** (`backend/`):
- `pip3 install -r requirements.txt` — first-time setup (also `requirements-ai.txt` / `requirements-ml.txt` for AI/ML extras)
- `python3 run.py` — start FastAPI on `:8000`
- `python3 -m pytest tests/ -q --cov=app --timeout=300 -n 2` — SQLite test suite (CI gate `--cov-fail-under=65`)
- `TEST_DATABASE_URL=postgresql://... python3 -m pytest tests/ -q --timeout=300` — PostgreSQL test suite
- `python3 -m pytest tests/test_risk_rules.py -q` — single file; add `-k "pattern"` to filter by name
- Tenant & DB verification: `scripts/verify-tenant-isolation.sh`, `scripts/verify-migrations-postgres.sh`, `DATABASE_URL=... python3 scripts/audit-tenant-schema.py`, `APP_ENV=production scripts/preflight.sh`
- DB migrations: Alembic (`backend/alembic/versions/`); `init_db()` in `app/main.py` lifespan also runs `create_all`. New ORM models must be imported in `main.py` lifespan before `init_db()`.

**Web** (`web/`, requires Node `>=20.19`; CI uses Node 22):
- `npm ci && npm run dev` — Vite dev server on `:5173`
- `npx tsc -b && npm run build` — typecheck & production build
- `npm run test:e2e` — Playwright E2E tests
- API base resolution: `window.__ALPHALOOP_CONFIG__.apiBase` → `VITE_API_BASE` → same-origin (no hardcoded `localhost` in production).

**iOS & macOS** (`macos-app/`):
- iOS: `xcodegen generate --spec project.yml`, then `xcodebuild` for scheme `AlphaLoopIOS` (see `macos-app/IOS.md`)
- macOS (paused, still built in CI): `swift build && swift test`

**Canvas Web** (`canvas-web/`):
- `npm run dev` — Vite dev server; `npm run build` — `tsc && vite build`; `npm test` — vitest

**Docker stack**:
- Dev: `docker compose up` (postgres :5432, redis :6379, web :3000, api :8000, freqtrade `--dry-run` :8080)
- Prod: `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d` (adds `migrate` + dedicated `worker` container; requires `DATABASE_URL`, `DATABASE_URL_WORKER`, `SECRET_KEY`, `PULSEDESK_ENCRYPTION_KEY`, `CORS_ORIGINS`, `PUBLIC_BASE_URL`)

## Backend Architecture (the non-obvious parts)

- **Thin routers, logic in services**: `routers/` only validate/serialize and delegate; business logic lives in `services/`. `schemas/` holds Pydantic v2 response models; `domain/` holds enums and pure domain types (`domain/enums.py` is the source of truth for `MTFGuardState`/`MTFGuardAction`).
- **Multi-tenant SaaS & PostgreSQL RLS**: Tenant models live in `models/tenant.py` (`Tenant`, `Membership`, `TenantExecutionProfile`, `DeviceSession`, `TenantInvite`, `TenantAuditLog`, `TenantSubscription`, `BillingEvent`). `AuthMiddleware` (`security/auth_middleware.py`) populates `request.state.tenant_id` from JWT (`sub`, `tid`, `role`, `sid`), and API DB sessions set `set_config('app.tenant_id', ..., true)` per transaction. PostgreSQL uses two roles: `alphaloop_app` (RLS enforced across 42/47 tenant tables) and `alphaloop_worker` (`BYPASSRLS`, via `DATABASE_URL_WORKER`).
- **Security fail-fast & encryption**: `AUTH_REQUIRED=true`, `ALLOW_PUBLIC_REGISTRATION=false` (first user bootstraps superuser). In `APP_ENV=production`, `lifespan` refuses to start if `SECRET_KEY` is default or `PULSEDESK_ENCRYPTION_KEY` is unset. Provider credentials use per-tenant HKDF-derived Fernet keys (fail closed).
- **Command Bus & Background Loops**: `app/runtime_loops.py` manages 9 loops/schedulers (`CommandWorkerLoop`, `TradeSyncLoop`, `ProviderHealthScheduler`, `TenantRuntimeHealthScheduler`, `SessionCleanupScheduler`, `AuditCleanupScheduler`, `QuotaWarningScheduler`, `SubscriptionExpiryScheduler`, `run_binance_ticker_stream`). Controlled by `BACKGROUND_LOOPS_ENABLED` (`true` in dev/single-container; `false` on prod API where `python -m app.worker_main` runs them). Contract: `docs/architecture/14_command_bus_worker_contract_v2_5.md`.
- **Strategy Rule DSL**: strategies are defined as a rule DSL (`domain/dsl.py`) interpreted/validated/migrated by `services/dsl_interpreter.py` / `dsl_validator.py` / `dsl_migrator.py` (+ `dsl_hasher`, `dsl_patch`). Semantics: `docs/architecture/13_strategyruledsl_semantics_v2_5.md`. Backtest/dryrun v2 APIs require the `dsl` payload.
- **Three-tier BFF pattern**: BFF routers (`*_bff.py`, `overview_aggregator`) read Redis runtime store (`runtime_redis_store.py`) → fall back to service computation → fall back to fallback payload. Preserve this when adding BFF endpoints.
- **Freqtrade dual-channel & execution isolation**: REST via `services/freqtrade_client.py` for control/orders; direct SQLite via `services/freqtrade_db.py` for trade history. Global execution routes require platform admin unless the tenant has an enabled `dedicated` `TenantExecutionProfile`.
- **Provider Adapter Foundation**: `services/providers/` holds `ProviderAdapter`, registry, config/health services; 8 categories (`llm/cex/dex/notification/market_data/onchain/social/news`) register at startup (`providers/categories.register_all()`). Persists in `provider_configs`; admin API `/api/admin/providers/*`.
- **Safety gates**:
  - Emergency stop: single real endpoint `POST /api/v2/emergency/stop` (`EmergencyStopService`). Legacy `/api/execution/emergency-stop` and `/api/risk/emergency-stop` return 410.
  - Manual block new entries persists across restarts (`AccountRiskFirewall.load_persisted_block()`).
  - Trading control (`routers/trading.py`): `POST /api/trading/start-paper`, `/start-live-small` (gated by `LIVE_SMALL_ENABLED=false` by default), `/disable-auto`. `TENANT_RUNTIME_PROVISIONING_ENABLED=false` and `BILLING_ENABLED=false` by default.
- Config: `app/config.py` Pydantic `Settings` from `.env` (see `.env.example`).

## Swift (iOS & Shared macOS) Architecture

- **Shared source model**: `AlphaLoopIOS` compiles shared Models, Services, ViewModels, DesignSystem, Localization, and State directly from `macos-app/AlphaLoop/` (macOS-only files excluded in `project.yml`). Do not introduce unguarded `AppKit` imports into shared folders.
- **Data flow**: View → ViewModel (`@Observable` `@MainActor`) → `Services/API<Domain>.swift` → `LiveNetworkClient` (Bearer auth; Keychain persistence on iOS). Get the client via `@Environment(\.networkClient)` or DI; never rely on `MockNetworkClient` at runtime (it `fatalError`s).
- **L10n**: user-visible strings in shared/macOS code go through `L10n.<Domain>` (`Localization/L10n+<Domain>.swift`); iOS views follow `IOSTheme.swift` aligned with the Web VOLT terminal language.
- **canvas-web bundling**: built dist is copied to `macos-app/AlphaLoop/Resources/canvas-web/` and loaded via `Bundle.main` / `WKWebView`. `Package.swift` uses `.copy()` (NOT `.process()` — it flattens the tree and breaks `index.html` relative paths). Rebuild `canvas-web` → copy dist → build Swift.
- **User guide**: `docs/user-guide/` (bilingual static HTML).

## Testing Guidelines

- Backend: `backend/tests/`, filenames mirror the module under test (`test_<module>.py`), pytest-asyncio for async code. HTTP test fixtures must isolate maintenance schedulers, disable Redis network in unit suites, and stop real ticker streams to avoid hanging tests.
- Web: Playwright E2E in `web/e2e/smoke.spec.ts` + `npx tsc -b`. Canvas: vitest in `canvas-web/`.
- iOS/macOS: `AlphaLoopIOSUITests` (simulator) + macOS XCTest in `macos-app/Tests/`.
- CI (`.github/workflows/ci.yml`): 7 jobs — `backend`, `postgres-tests`, `tenant-isolation`, `web-e2e`, `macos-app` (macOS + iOS build + iOS UI tests), `web` (typecheck), `canvas` (vitest).

## Commit & PR Conventions

Conventional Commits with scopes — `feat(web): ...`, `feat(ios): ...`, `fix(backend): ...`, `test: ...`, `ci: ...`, `docs: ...`. PRs target `main`.

Page/architecture redesigns get a spec at `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`, committed before implementation; supersede old specs via a `Supersedes:` frontmatter line instead of deleting them.

**Reply language**: respond to the user in Chinese; keep code, identifiers, and committed docs in English.
