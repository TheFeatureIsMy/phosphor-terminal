import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

interface ZenContextValue {
  zenMode: boolean;
  setZenMode: (v: boolean) => void;
  toggleZen: () => void;
}

const STORAGE_KEY = "alphaloop-zen";

const ZenContext = createContext<ZenContextValue>({
  zenMode: false,
  setZenMode: () => {},
  toggleZen: () => {},
});

export function ZenProvider({ children }: { children: ReactNode }) {
  const [zenMode, setZenState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.sessionStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const setZenMode = useCallback((next: boolean) => {
    setZenState(next);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const toggleZen = useCallback(() => {
    setZenState((prev) => {
      const next = !prev;
      try {
        window.sessionStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.zen = zenMode ? "on" : "off";
  }, [zenMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!zenMode || e.key !== "Escape") return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      setZenMode(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [zenMode, setZenMode]);

  return (
    <ZenContext.Provider
      value={{
        zenMode,
        setZenMode,
        toggleZen,
      }}
    >
      {children}
    </ZenContext.Provider>
  );
}

export function useZenMode() {
  return useContext(ZenContext);
}
