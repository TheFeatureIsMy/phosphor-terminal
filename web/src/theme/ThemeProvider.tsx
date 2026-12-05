import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Theme = "dark" | "light";
export type ThemePreference = "system" | "dark" | "light";

export interface ThemeOrigin {
  clientX: number;
  clientY: number;
}

interface ThemeContextValue {
  theme: Theme;
  preference: ThemePreference;
  isDark: boolean;
  toggle: (origin?: ThemeOrigin) => void;
  setTheme: (next: ThemePreference, origin?: ThemeOrigin) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = "alphaloop-theme";

function getSystemTheme(): Theme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function resolveInitialPreference(): ThemePreference {
  if (typeof window === "undefined") return "dark";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") return saved;
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
  return "dark";
}

function applyDocumentTheme(resolved: Theme) {
  document.documentElement.dataset.theme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", resolved === "light" ? "#f6f7f9" : "#07090d");
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(resolveInitialPreference);
  const [systemTheme, setSystemTheme] = useState<Theme>(getSystemTheme);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => setSystemTheme(mq.matches ? "light" : "dark");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const theme: Theme = preference === "system" ? systemTheme : preference;

  useEffect(() => {
    applyDocumentTheme(theme);
    try {
      window.localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // ignore storage errors
    }
  }, [theme, preference]);

  const setTheme = useCallback(
    (next: ThemePreference, origin?: ThemeOrigin) => {
      const nextResolved: Theme = next === "system" ? getSystemTheme() : next;
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
      };

      if (nextResolved === theme || reduced || !doc.startViewTransition) {
        setPreference(next);
        return;
      }

      if (origin && Number.isFinite(origin.clientX) && Number.isFinite(origin.clientY)) {
        document.documentElement.style.setProperty("--vt-x", `${Math.round(origin.clientX)}px`);
        document.documentElement.style.setProperty("--vt-y", `${Math.round(origin.clientY)}px`);
      } else {
        document.documentElement.style.setProperty("--vt-x", "92%");
        document.documentElement.style.setProperty("--vt-y", "24px");
      }

      const transition = doc.startViewTransition(() => {
        applyDocumentTheme(nextResolved);
        setPreference(next);
      });
      transition.ready.catch(() => {});
    },
    [theme]
  );

  const toggle = useCallback(
    (origin?: ThemeOrigin) => {
      setTheme(theme === "dark" ? "light" : "dark", origin);
    },
    [theme, setTheme]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      preference,
      isDark: theme === "dark",
      toggle,
      setTheme,
    }),
    [theme, preference, toggle, setTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
