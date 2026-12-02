import SwiftUI

/// Native SwiftUI Comet ring dial matching Web React Bits CometDial.
struct CometDialView: View {
    let value: Double
    let maxValue: Double
    let unit: String
    let label: String
    var accent: Color = IOSTheme.accent
    var size: CGFloat = 84

    private var ratio: Double {
        guard maxValue > 0 else { return 0 }
        return min(max(value / maxValue, 0), 1)
    }

    var body: some View {
        ZStack {
            Circle()
                .stroke(Color.white.opacity(0.08), lineWidth: 6)

            Circle()
                .trim(from: 0, to: ratio)
                .stroke(
                    AngularGradient(
                        colors: [accent.opacity(0.25), accent],
                        center: .center
                    ),
                    style: StrokeStyle(lineWidth: 6, lineCap: .round)
                )
                .rotationEffect(.degrees(-90))

            VStack(spacing: 1) {
                HStack(alignment: .firstTextBaseline, spacing: 1) {
                    Text("\(Int(value.rounded()))")
                        .font(.system(size: size * 0.25, weight: .bold, design: .monospaced))
                        .foregroundStyle(IOSTheme.text)
                    Text(unit)
                        .font(.system(size: size * 0.12, weight: .medium, design: .monospaced))
                        .foregroundStyle(IOSTheme.textMuted)
                }
                Text(label)
                    .font(.system(size: max(8, size * 0.1), weight: .semibold, design: .monospaced))
                    .foregroundStyle(IOSTheme.textMuted)
            }
        }
        .frame(width: size, height: size)
    }
}

/// Native SwiftUI liquid tank gauge matching Web React Bits SloshGauge.
struct SloshTankView: View {
    let percent: Double
    var liquidColor: Color = IOSTheme.bull
    var width: CGFloat = 68
    var height: CGFloat = 84

    private var clamped: Double { min(max(percent, 0), 100) }

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 24.0)) { timeline in
            let phase = timeline.date.timeIntervalSinceReferenceDate * 2.4
            ZStack {
                RoundedRectangle(cornerRadius: 12)
                    .fill(IOSTheme.surface)

                WaveShape(progress: clamped / 100.0, phase: phase)
                    .fill(
                        LinearGradient(
                            colors: [liquidColor.opacity(0.95), liquidColor.opacity(0.6)],
                            startPoint: .top,
                            endPoint: .bottom
                        )
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 12))

                Text("\(Int(clamped.rounded()))%")
                    .font(.system(size: 13, weight: .bold, design: .monospaced))
                    .foregroundStyle(clamped > 55 ? IOSTheme.onAccent : IOSTheme.text)
            }
            .frame(width: width, height: height)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color.white.opacity(0.1), lineWidth: 1)
            )
        }
    }
}

private struct WaveShape: Shape {
    var progress: Double
    var phase: Double

    func path(in rect: CGRect) -> Path {
        var path = Path()
        let waterTop = rect.height * (1.0 - max(0.06, min(progress, 0.96)))
        let amp: CGFloat = progress <= 0.02 || progress >= 0.98 ? 0 : 2.8

        path.move(to: CGPoint(x: 0, y: rect.height))
        path.addLine(to: CGPoint(x: 0, y: waterTop))
        for x in stride(from: 0.0, through: Double(rect.width), by: 3.0) {
            let rel = x / Double(max(rect.width, 1))
            let y = waterTop + CGFloat(sin(rel * .pi * 2.2 + phase)) * amp
            path.addLine(to: CGPoint(x: x, y: y))
        }
        path.addLine(to: CGPoint(x: rect.width, y: rect.height))
        path.closeSubpath()
        return path
    }
}

/// Obsidian pill chip for statuses and mode tags.
struct ObsidianPill: View {
    let text: String
    var color: Color = IOSTheme.accent

    var body: some View {
        Text(text)
            .font(IOSTheme.monoLabel)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(color.opacity(0.14))
            .overlay(
                Capsule().stroke(color.opacity(0.35), lineWidth: 0.8)
            )
            .foregroundStyle(color)
            .clipShape(Capsule())
    }
}
