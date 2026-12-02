# Documentation Index

当前主线架构：**Web + iOS 优先，多租户 SaaS 服务端**（`docs/superpowers/specs/` + `docs/architecture/` 核心契约）。

> 📖 **面向最终用户**：完整的中英双语用户指南在 [`user-guide/`](user-guide/index.html)（10 概念章 + 25 页面章 + 5 走查）。

## 🏛 architecture/ — 核心架构与运行时契约

| 文件 | 内容 |
|---|---|
| `00_master_architecture_decision_v2_5.md` | **主架构决策（v2.5）** — 引擎与 DSL 不可违反的最高契约 |
| `10_database_erd_v2_5.md` | 数据库 ERD（v2.5） |
| `13_strategyruledsl_semantics_v2_5.md` | 策略规则 DSL 语义 |
| `14_command_bus_worker_contract_v2_5.md` | Command Bus + Worker 合约 |
| `15_execution_ledger_contract_v2_5.md` | 执行账本合约 |
| `16_freqtrade_runtime_contract_v2_5.md` | Freqtrade 运行时合约 |
| `18_componentization_web_ios_server.md` | **组件化与结构分析（Web + iOS + Server）** |
| `19_tenant_rls_design.md` | 多租户 PostgreSQL RLS 设计 |
| `20_tenant_runtime_provisioning.md` | 按租户执行运行时编排设计 |

## ✨ superpowers/specs/ — 现行目标架构

- [`2026-11-15-multi-client-saas-architecture-design.md`](superpowers/specs/2026-11-15-multi-client-saas-architecture-design.md) — 远程多租户 SaaS 与执行隔离设计
- [`2026-11-15-web-ios-first-architecture-design.md`](superpowers/specs/2026-11-15-web-ios-first-architecture-design.md) — **Web + iOS 优先（当前方向）**

## 📅 planning/ — 当前计划与状态报告

- [`2026-11-15-p0-remediation-plan.md`](planning/2026-11-15-p0-remediation-plan.md) — P0 安全与准入修复批次
- [`2026-11-17-multi-tenant-completion-matrix.md`](planning/2026-11-17-multi-tenant-completion-matrix.md) — 多租户完成度矩阵
- [`2026-11-18-saas-readiness-report.md`](planning/2026-11-18-saas-readiness-report.md) — SaaS 就绪评估报告
- [`2026-11-18-external-blockers.md`](planning/2026-11-18-external-blockers.md) — 外部阻塞项与上线前检查清单

## 🔧 后端 / 配置 / 运维参考

- [`backend/api-contracts.md`](backend/api-contracts.md) — Provider Admin API 契约
- [`database/schema-notes.md`](database/schema-notes.md) — `provider_configs` / `provider_audit_logs` Schema 说明
- [`integrations/api-audit.md`](integrations/api-audit.md) — 外部 Provider 集成审计
- [`settings/configuration-model.md`](settings/configuration-model.md) — Provider 与系统设置配置模型
- [`operations/local-docker-validation.md`](operations/local-docker-validation.md) — 本地 Docker / K8s 验证记录
- [`operations/multi-tenant-upgrade.md`](operations/multi-tenant-upgrade.md) — 多租户 RLS 升级步骤
- [`operations/production-compose.md`](operations/production-compose.md) — 生产 Docker Compose 说明
- [`operations/kubernetes.md`](operations/kubernetes.md) — Kubernetes 部署清单说明
