import SwiftUI

struct IOSRiskView: View {
    let client: LiveNetworkClient

    @State private var overview: RiskOverviewBFFResponse?
    @State private var rules: RiskRulesResponse?
    @State private var isLoading = false
    @State private var busy = false
    @State private var error: String?
    @State private var confirmBlock = false

    private var api: APIRiskBFF { APIRiskBFF(client: client) }
    private var isBlocked: Bool {
        overview?.activeLocks.contains { $0["lock"] == "manual_block" } ?? false
    }

    var body: some View {
        NavigationStack {
            ZStack {
                IOSTheme.backgroundView
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        headerRow

                        if let overview {
                            stateAndTanksCard(overview)

                            if !overview.activeLocks.isEmpty {
                                locksCard(overview)
                            }
                            if !overview.guards.isEmpty {
                                guardsCard(overview)
                            }
                        }

                        if let rules {
                            rulesCard(rules)
                        }

                        firewallActionCard

                        if let error {
                            Text(error)
                                .font(IOSTheme.mono)
                                .foregroundStyle(IOSTheme.bear)
                                .iosCard(accentBorder: IOSTheme.bear.opacity(0.4))
                        }
                    }
                    .padding(.horizontal, 18)
                    .padding(.top, 10)
                    .padding(.bottom, 100)
                }
                .refreshable { await load() }
            }
            .toolbar(.hidden, for: .navigationBar)
            .task { await load() }
            .confirmationDialog("确认禁止新开仓？", isPresented: $confirmBlock, titleVisibility: .visible) {
                Button("确认禁止", role: .destructive) {
                    Task { await block() }
                }
                Button("取消", role: .cancel) {}
            } message: {
                Text("该操作会立即生效并持久化。")
            }
            .overlay {
                if busy { ProgressView().padding().background(.thinMaterial, in: RoundedRectangle(cornerRadius: 12)) }
            }
        }
    }

    private var headerRow: some View {
        HStack(alignment: .bottom) {
            VStack(alignment: .leading, spacing: 4) {
                IOSSectionLabel(text: "Risk & Stop Firewall")
                Text("风控")
                    .font(IOSTheme.title)
                    .foregroundStyle(IOSTheme.text)
            }
            Spacer()
            if let overview {
                ObsidianPill(
                    text: overview.state.uppercased(),
                    color: overview.state.lowercased() == "normal" ? IOSTheme.bull : IOSTheme.warning
                )
            }
        }
    }

    private func stateAndTanksCard(_ overview: RiskOverviewBFFResponse) -> some View {
        let maxUsagePct: Double = overview.guards.map {
            max(0, min(100, (1.0 - $0.remainingPct) * 100))
        }.max() ?? 0
        return HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                IOSSectionLabel(text: "防火墙状态")
                Text(overview.accountState.uppercased())
                    .font(.system(size: 16, weight: .bold, design: .monospaced))
                    .foregroundStyle(IOSTheme.text)
                Text("紧急锁定：\(overview.emergencyLocked ? "是" : "否")")
                    .font(IOSTheme.mono)
                    .foregroundStyle(overview.emergencyLocked ? IOSTheme.bear : IOSTheme.bull)
                if !overview.reasonCodes.isEmpty {
                    Text(overview.reasonCodes.joined(separator: ", "))
                        .font(IOSTheme.monoLabel)
                        .foregroundStyle(IOSTheme.textMuted)
                }
            }
            Spacer()
            SloshTankView(
                percent: maxUsagePct,
                liquidColor: maxUsagePct >= 80 ? IOSTheme.bear : maxUsagePct >= 50 ? IOSTheme.warning : IOSTheme.bull
            )
        }
        .iosCard()
    }

    private func locksCard(_ overview: RiskOverviewBFFResponse) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            IOSSectionLabel(text: "生效中的锁")
            ForEach(Array(overview.activeLocks.enumerated()), id: \.offset) { _, lock in
                VStack(alignment: .leading, spacing: 2) {
                    Text(lock["lock"] ?? "unknown")
                        .font(IOSTheme.mono)
                        .foregroundStyle(IOSTheme.warning)
                    if let reason = lock["reason"] {
                        Text(reason).font(IOSTheme.monoLabel).foregroundStyle(IOSTheme.textSecondary)
                    }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(IOSTheme.surface)
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
        }
        .iosCard(accentBorder: IOSTheme.warning.opacity(0.35))
    }

    private func guardsCard(_ overview: RiskOverviewBFFResponse) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            IOSSectionLabel(text: "风控护栏")
            ForEach(overview.guards) { guardItem in
                VStack(alignment: .leading, spacing: 5) {
                    HStack {
                        Text(guardItem.label).font(IOSTheme.mono).foregroundStyle(IOSTheme.text)
                        Spacer()
                        Text(guardItem.status.uppercased())
                            .font(IOSTheme.monoLabel)
                            .foregroundStyle(guardItem.status == "healthy" ? IOSTheme.bull : IOSTheme.warning)
                    }
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(IOSTheme.surface)
                            Capsule()
                                .fill(guardItem.status == "healthy" ? IOSTheme.bull : IOSTheme.warning)
                                .frame(width: geo.size.width * min(max(guardItem.remainingPct, 0), 1))
                        }
                    }
                    .frame(height: 5)
                }
            }
        }
        .iosCard()
    }

    private func rulesCard(_ rules: RiskRulesResponse) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            IOSSectionLabel(text: "规则阈值")
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                ruleTile("日亏损上限", String(format: "%.2f%%", rules.dailyLossLimit))
                ruleTile("周亏损上限", String(format: "%.2f%%", rules.weeklyLossLimit))
                ruleTile("连亏上限", "\(rules.consecutiveLossesLimit)")
                ruleTile("最大回撤", String(format: "%.2f%%", rules.maxDrawdown))
                ruleTile("相关性阈值", String(format: "%.2f", rules.correlationThreshold))
                ruleTile("Kill Switch", rules.killSwitch.active ? "开启" : "关闭")
            }
        }
        .iosCard()
    }

    private func ruleTile(_ k: String, _ v: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(k).font(IOSTheme.monoLabel).foregroundStyle(IOSTheme.textMuted)
            Text(v).font(.system(size: 14, weight: .bold, design: .monospaced)).foregroundStyle(IOSTheme.text)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(IOSTheme.surface)
        .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    private var firewallActionCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            if isBlocked {
                Button {
                    Task { await unblock() }
                } label: {
                    Text("解除禁止新开仓")
                        .font(.system(size: 14, weight: .bold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .background(IOSTheme.bull.opacity(0.16))
                        .foregroundStyle(IOSTheme.bull)
                        .clipShape(RoundedRectangle(cornerRadius: 9))
                }
                .disabled(busy)
            } else {
                Button(role: .destructive) {
                    confirmBlock = true
                } label: {
                    Text("禁止新开仓")
                        .font(.system(size: 14, weight: .bold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .background(IOSTheme.bear.opacity(0.18))
                        .foregroundStyle(IOSTheme.bear)
                        .overlay(RoundedRectangle(cornerRadius: 9).stroke(IOSTheme.bear.opacity(0.45), lineWidth: 1))
                        .clipShape(RoundedRectangle(cornerRadius: 9))
                }
                .disabled(busy)
            }
            Text("禁止新开仓会持久化到服务端，重启后仍然生效，必须显式解除。")
                .font(IOSTheme.monoLabel)
                .foregroundStyle(IOSTheme.textMuted)
        }
        .iosCard()
    }

    private func load() async {
        isLoading = true
        error = nil
        do {
            async let overviewTask = api.getOverview()
            async let rulesTask = api.getRiskRules()
            overview = try await overviewTask
            rules = try await rulesTask
        } catch {
            self.error = error.localizedDescription
        }
        isLoading = false
    }

    private func block() async {
        busy = true
        error = nil
        do {
            _ = try await api.blockNewEntries(reason: "ios_manual")
            await load()
        } catch {
            self.error = error.localizedDescription
        }
        busy = false
    }

    private func unblock() async {
        busy = true
        error = nil
        do {
            _ = try await api.unblock()
            await load()
        } catch {
            self.error = error.localizedDescription
        }
        busy = false
    }
}
