import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

export type Theme = "dark";
export type ThemePalette = "volt" | "cyber";
export type ThemePreference = ThemePalette | "system" | "dark";
export type ColorPolarity = "intl" | "cn";

export interface ThemeOrigin {
  clientX: number;
  clientY: number;
}

export const THEME_PALETTE_META: ReadonlyArray<{
  id: ThemePalette;
  shortLabel: string;
  name: string;
  enName: string;
  desc: string;
  isDark: boolean;
  bg: string;
  card: string;
  cta: string;
  accent: string;
  bull: string;
}> = [
  {
    id: "volt",
    shortLabel: "电光",
    name: "VOLT 电光终端",
    enName: "VOLT Terminal",
    desc: "高对比深碳哑光界面，以克制的电光黄聚焦核心主操作，适合长时间盘口扫描与深度复盘",
    isDark: true,
    bg: "#0a0a0c",
    card: "#121216",
    cta: "#d8ff3d",
    accent: "#d8ff3d",
    bull: "#3df584",
  },
  {
    id: "cyber",
    shortLabel: "赛博",
    name: "赛博终端玻璃",
    enName: "Cyber Terminal Glass",
    desc: "深空网格画布搭配磨砂黑曜石玻璃面板与翡翠绿信号光效，锐利直角机械风量化终端",
    isDark: true,
    bg: "#09090b",
    card: "rgba(24, 24, 27, 0.55)",
    cta: "#00ff9d",
    accent: "#00ff9d",
    bull: "#00ff9d",
  },
];

interface ThemeContextValue {
  palette: ThemePalette;
  theme: Theme;
  preference: ThemePreference;
  isDark: boolean;
  isCyber: boolean;
  polarity: ColorPolarity;
  isCnPolarity: boolean;
  setPolarity: (next: ColorPolarity) => void;
  togglePolarity: () => void;
  setPalette: (next: ThemePalette, origin?: ThemeOrigin) => void;
  cyclePalette: (origin?: ThemeOrigin) => void;
  toggle: (origin?: ThemeOrigin) => void;
  setTheme: (next: ThemePreference, origin?: ThemeOrigin) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = "alphaloop-theme-v8";
const POLARITY_STORAGE_KEY = "alphaloop-polarity-v1";

function resolveInitialPolarity(): ColorPolarity {
  if (typeof window === "undefined") return "intl";
  try {
    const saved = window.localStorage.getItem(POLARITY_STORAGE_KEY);
    if (saved === "cn" || saved === "intl") return saved;
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
  return "intl";
}

function normalizeToPalette(raw: string | null | undefined): ThemePalette {
  if (raw === "cyber" || raw === "volt") return raw;
  return "volt";
}

function resolveInitialPalette(): ThemePalette {
  if (typeof window === "undefined") return "volt";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "cyber" || saved === "volt") return saved;
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
  return "volt";
}

function applyDocumentPalette(palette: ThemePalette) {
  document.documentElement.dataset.palette = palette;
  document.documentElement.dataset.theme = "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", palette === "cyber" ? "#09090b" : "#0a0a0c");
  }
}

const PALETTE_ORDER: readonly ThemePalette[] = ["volt", "cyber"];

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [palette, setPaletteState] = useState<ThemePalette>(resolveInitialPalette);
  const [polarity, setPolarityState] = useState<ColorPolarity>(resolveInitialPolarity);

  const theme: Theme = "dark";

  useEffect(() => {
    applyDocumentPalette(palette);
    try {
      window.localStorage.setItem(STORAGE_KEY, palette);
    } catch {
      // ignore storage errors
    }
  }, [palette]);

  useEffect(() => {
    document.documentElement.dataset.polarity = polarity;
    try {
      window.localStorage.setItem(POLARITY_STORAGE_KEY, polarity);
    } catch {
      // ignore storage errors
    }
  }, [polarity]);

  const setPolarity = useCallback((next: ColorPolarity) => {
    setPolarityState(next);
  }, []);

  const togglePolarity = useCallback(() => {
    setPolarityState((prev) => (prev === "cn" ? "intl" : "cn"));
  }, []);

  const setPalette = useCallback(
    (next: ThemePalette, origin?: ThemeOrigin) => {
      if (next === palette) return;

      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      if (reduced) {
        applyDocumentPalette(next);
        setPaletteState(next);
        return;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const x =
        origin && Number.isFinite(origin.clientX)
          ? Math.round(origin.clientX)
          : Math.round(vw * 0.12);
      const y =
        origin && Number.isFinite(origin.clientY)
          ? Math.round(origin.clientY)
          : Math.round(vh * 0.88);

      // Furthest corner distance from click origin for exact radial reveal coverage
      const maxR = Math.ceil(Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y)));
      const rootEl = document.documentElement;
      rootEl.style.setProperty("--vt-x", `${x}px`);
      rootEl.style.setProperty("--vt-y", `${y}px`);
      rootEl.style.setProperty("--vt-r", `${maxR}px`);
      rootEl.dataset.vtDir = next === "cyber" ? "to-cyber" : "to-volt";

      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
      };

      if (doc.startViewTransition) {
        try {
          const transition = doc.startViewTransition(() => {
            applyDocumentPalette(next);
            flushSync(() => {
              setPaletteState(next);
            });
          });
          transition.ready.catch(() => {});
          transition.finished
            .catch(() => {})
            .finally(() => {
              delete rootEl.dataset.vtDir;
            });
          return;
        } catch {
          delete rootEl.dataset.vtDir;
          // Fall through to gentle root cross-dissolve if transition cannot start
        }
      }

      delete rootEl.dataset.vtDir;
      // Graceful fallback for browsers without View Transitions API
      const root = document.getElementById("root");
      applyDocumentPalette(next);
      setPaletteState(next);
      root?.animate(
        [
          { opacity: 0.78, filter: "blur(2px)" },
          { opacity: 1, filter: "blur(0px)" },
        ],
        { duration: 320, easing: "cubic-bezier(0.42, 0, 0.2, 1)" }
      );
    },
    [palette]
  );

  const cyclePalette = useCallback(
    (origin?: ThemeOrigin) => {
      const idx = PALETTE_ORDER.indexOf(palette);
      const next = PALETTE_ORDER[(idx + 1) % PALETTE_ORDER.length];
      setPalette(next, origin);
    },
    [palette, setPalette]
  );

  const setTheme = useCallback(
    (next: ThemePreference, origin?: ThemeOrigin) => {
      setPalette(normalizeToPalette(next), origin);
    },
    [setPalette]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      palette,
      theme,
      preference: palette,
      isDark: true,
      isCyber: palette === "cyber",
      polarity,
      isCnPolarity: polarity === "cn",
      setPolarity,
      togglePolarity,
      setPalette,
      cyclePalette,
      toggle: cyclePalette,
      setTheme,
    }),
    [palette, polarity, setPolarity, togglePolarity, setPalette, cyclePalette, setTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
