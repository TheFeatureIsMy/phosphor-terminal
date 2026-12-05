/**
 * Map Obsidian Dark legacy inline color tokens passed via component props
 * (`backgroundColor`, `trackColor`, `surfaceColor`, `background`, `textColor`, etc.)
 * to theme-aware CSS variables (`var(--bg)`, `var(--card)`, `var(--surface)`, etc.)
 * so both `Obsidian Dark` and `Warm Daylight` render consistently across all pages.
 */
const DARK_TOKEN_MAP: Record<string, string> = {
  // Primary dark page backgrounds
  "#07090d": "var(--bg)",
  "#08090c": "var(--bg)",
  "#080a0f": "var(--bg)",
  "#080b10": "var(--bg)",
  "#090b0f": "var(--bg)",
  "#090b10": "var(--bg)",
  "#090c12": "var(--bg)",
  // Card surfaces
  "#0a0c11": "var(--card)",
  "#0a0d13": "var(--card)",
  "#0a0d14": "var(--card)",
  "#0b0e14": "var(--card)",
  "#0b0e15": "var(--card)",
  "#0c0f15": "var(--card)",
  "#0c1018": "var(--card)",
  "#0d1017": "var(--card)",
  "#0f1218": "var(--card)",
  "#0f131c": "var(--card)",
  "#0f131d": "var(--card)",
  // Elevated / recessed track surfaces
  "#10141d": "var(--surface)",
  "#11151f": "var(--surface)",
  "#12151c": "var(--surface)",
  "#121620": "var(--surface)",
  "#131823": "var(--surface)",
  "#141720": "var(--surface)",
  "#141821": "var(--surface)",
  "#141824": "var(--surface)",
  "#141923": "var(--surface)",
  "#161b26": "var(--surface-elevated)",
  "#181c26": "var(--surface-elevated)",
  "#181d28": "var(--surface-elevated)",
  "#181d29": "var(--surface-elevated)",
  "#1a1f2b": "var(--surface-elevated)",
  "#1c1917": "color-mix(in srgb, var(--warn) 10%, var(--card))",
  "#1d222e": "var(--surface-elevated)",
  "#1d2330": "var(--surface-hover)",
  "#262626": "var(--surface)",
  "#27272a": "var(--surface)",
  // Semantic danger / bull tinted pill surfaces
  "#12211a": "color-mix(in srgb, var(--bull) 12%, var(--card))",
  "#1f1216": "color-mix(in srgb, var(--bear) 10%, var(--card))",
  "#241318": "color-mix(in srgb, var(--bear) 10%, var(--card))",
  "#261217": "color-mix(in srgb, var(--bear) 10%, var(--card))",
  // Text tokens
  "#eef0f3": "var(--text)",
  "#f1f5f9": "var(--text)",
  "#e2e8f0": "var(--text)",
  "#cbd5e1": "var(--text-2)",
  "#949ba6": "var(--text-2)",
  "#94a3b8": "var(--text-2)",
  "#8892a0": "var(--text-3)",
  "#6b7280": "var(--text-3)",
  "#f5f5f5": "var(--text)",
  "#f5c96e": "var(--accent-text)",
  "#fda4af": "var(--bear)",
  "#6ee7b7": "var(--bull)",
  // Borders
  "rgba(255,255,255,0.08)": "var(--border)",
  "rgba(255, 255, 255, 0.08)": "var(--border)",
  "rgba(255,255,255,0.07)": "var(--border)",
  "rgba(255, 255, 255, 0.07)": "var(--border)",
  "rgba(255,255,255,0.1)": "var(--border-hover)",
  "rgba(255, 255, 255, 0.1)": "var(--border-hover)",
};

export function resolveThemeColor(color: string | undefined, fallback?: string): string {
  if (!color) return fallback ?? "";
  const normalized = color.trim().toLowerCase();
  if (normalized in DARK_TOKEN_MAP) {
    return DARK_TOKEN_MAP[normalized];
  }
  return color;
}
