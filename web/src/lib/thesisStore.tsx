import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

interface ThesisSnapshot {
  demoMode: boolean;
  excludedSymbols: string[];
  basketSymbols: string[];
}

interface ThesisContextValue extends ThesisSnapshot {
  cleanBasket: string[];
  setDemoMode: (next: boolean) => void;
  toggleExclude: (symbol: string) => void;
  setExcludedSymbols: (symbols: string[]) => void;
  toggleBasketSymbol: (symbol: string) => void;
  setBasketSymbols: (symbols: string[]) => void;
}

const STORAGE_KEY = "alphaloop_thesis_v1";

function loadInitial(): ThesisSnapshot {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ThesisSnapshot>;
      return {
        demoMode: Boolean(parsed.demoMode),
        excludedSymbols: Array.isArray(parsed.excludedSymbols) ? parsed.excludedSymbols : [],
        basketSymbols: Array.isArray(parsed.basketSymbols) ? parsed.basketSymbols : [],
      };
    }
  } catch {
    // Ignore storage parse failure
  }
  return { demoMode: false, excludedSymbols: [], basketSymbols: [] };
}

function persist(next: ThesisSnapshot) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota failure
  }
}

const ThesisContext = createContext<ThesisContextValue>({
  demoMode: false,
  excludedSymbols: [],
  basketSymbols: [],
  cleanBasket: [],
  setDemoMode: () => {},
  toggleExclude: () => {},
  setExcludedSymbols: () => {},
  toggleBasketSymbol: () => {},
  setBasketSymbols: () => {},
});

export function ThesisProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ThesisSnapshot>(loadInitial);

  const update = useCallback((updater: (prev: ThesisSnapshot) => ThesisSnapshot) => {
    setState((prev) => {
      const next = updater(prev);
      persist(next);
      return next;
    });
  }, []);

  const setDemoMode = useCallback(
    (demoMode: boolean) => update((s) => ({ ...s, demoMode })),
    [update]
  );

  const toggleExclude = useCallback(
    (symbol: string) =>
      update((s) => {
        const exists = s.excludedSymbols.includes(symbol);
        return {
          ...s,
          excludedSymbols: exists
            ? s.excludedSymbols.filter((x) => x !== symbol)
            : [...s.excludedSymbols, symbol],
        };
      }),
    [update]
  );

  const setExcludedSymbols = useCallback(
    (excludedSymbols: string[]) =>
      update((s) => ({ ...s, excludedSymbols: Array.from(new Set(excludedSymbols)) })),
    [update]
  );

  const toggleBasketSymbol = useCallback(
    (symbol: string) =>
      update((s) => {
        const exists = s.basketSymbols.includes(symbol);
        return {
          ...s,
          basketSymbols: exists
            ? s.basketSymbols.filter((x) => x !== symbol)
            : [...s.basketSymbols, symbol],
        };
      }),
    [update]
  );

  const setBasketSymbols = useCallback(
    (basketSymbols: string[]) =>
      update((s) => ({ ...s, basketSymbols: Array.from(new Set(basketSymbols)) })),
    [update]
  );

  const cleanBasket = useMemo(
    () => state.basketSymbols.filter((s) => !state.excludedSymbols.includes(s)),
    [state.basketSymbols, state.excludedSymbols]
  );

  const value = useMemo<ThesisContextValue>(
    () => ({
      ...state,
      cleanBasket,
      setDemoMode,
      toggleExclude,
      setExcludedSymbols,
      toggleBasketSymbol,
      setBasketSymbols,
    }),
    [state, cleanBasket, setDemoMode, toggleExclude, setExcludedSymbols, toggleBasketSymbol, setBasketSymbols]
  );

  return <ThesisContext.Provider value={value}>{children}</ThesisContext.Provider>;
}

export function useThesisStore() {
  return useContext(ThesisContext);
}
