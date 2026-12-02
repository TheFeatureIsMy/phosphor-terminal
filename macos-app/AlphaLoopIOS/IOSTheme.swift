import SwiftUI

/// Shared visual language aligned with Web Obsidian & Tungsten Amber terminal.
enum IOSTheme {
    static let background = Color(hex: "07090D")
    static let card = Color(hex: "0F1218")
    static let surface = Color(hex: "141821")
    static let border = Color.white.opacity(0.08)
    static let accent = Color(hex: "E5A93C")
    static let onAccent = Color(hex: "08090C")
    static let platinum = Color(hex: "F8FAFC")
    static let text = Color(hex: "EEF0F3")
    static let textSecondary = Color(hex: "949BA6")
    static let textMuted = Color(hex: "6B7280")
    static let bull = Color(hex: "14C878")
    static let bear = Color(hex: "EF455A")
    static let warning = Color(hex: "F59E0B")
    static let info = Color(hex: "60A5FA")

    static let monoLabel = Font.system(size: 10, weight: .semibold, design: .monospaced)
    static let mono = Font.system(size: 12, weight: .medium, design: .monospaced)
    static let title = Font.system(size: 26, weight: .bold, design: .rounded)

    static var backgroundView: some View {
        ZStack {
            background.ignoresSafeArea()
            RadialGradient(
                colors: [accent.opacity(0.07), .clear],
                center: .top,
                startRadius: 10,
                endRadius: 420
            )
            .ignoresSafeArea()
        }
    }
}

struct IOSCardModifier: ViewModifier {
    var accentBorder: Color? = nil

    func body(content: Content) -> some View {
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(IOSTheme.card)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(accentBorder ?? IOSTheme.border, lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

extension View {
    func iosCard(accentBorder: Color? = nil) -> some View {
        modifier(IOSCardModifier(accentBorder: accentBorder))
    }

    func iosPageBackground() -> some View {
        self
            .scrollContentBackground(.hidden)
            .background(IOSTheme.background)
    }
}

struct IOSSectionLabel: View {
    let text: String
    var body: some View {
        Text(text.uppercased())
            .font(IOSTheme.monoLabel)
            .tracking(1.2)
            .foregroundStyle(IOSTheme.textMuted)
    }
}
