import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useMarketScope, type MarketScopeId } from "@/lib/market";

export interface QuantFlowVerdict {
  symbol: string;
  rating: string;
  direction: string;
  confidence: number;
  summary: string;
}

export interface QuantFlowBacktestSummary {
  id: number;
  totalReturn: number;
  sharpe: number;
  maxDrawdown: number;
  sectorId?: string;
}

export interface QuantFlowState {
  market: MarketScopeId;
  sector: string;
  basketSymbols: string[];
  excludedSymbols: string[];
  radarAudited: boolean;
  researchRunId: number | null;
  researchVerdict: QuantFlowVerdict | null;
  strategyId: string | null;
  strategyName: string | null;
  backtestSummary: QuantFlowBacktestSummary | null;
}

interface QuantFlowContextValue {
  flow: QuantFlowState;
  cleanBasket: string[];
  setBasket: (symbols: string[]) => void;
  toggleBasketSymbol: (symbol: string) => void;
  toggleExcludeSymbol: (symbol: string) => void;
  setExcludedSymbols: (symbols: string[], audited?: boolean) => void;
  markRadarAudited: () => void;
  setResearchOutcome: (runId: number, verdict: QuantFlowVerdict | null) => void;
  setActiveStrategy: (id: string, name?: string) => void;
  setBacktestOutcome: (summary: QuantFlowBacktestSummary) => void;
  resetFlow: () => void;
}

const STORAGE_KEY = "alphaloop_quant_flow_v1";

function loadStored(fallbackMarket: MarketScopeId, fallbackSector: string, fallbackBasket: string[]): QuantFlowState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<QuantFlowState>;
      if (parsed && Array.isArray(parsed.basketSymbols)) {
        return {
          market: (parsed.market as MarketScopeId) || fallbackMarket,
          sector: parsed.sector || fallbackSector,
          basketSymbols: parsed.basketSymbols.length > 0 ? parsed.basketSymbols : fallbackBasket.slice(0, 5),
          excludedSymbols: Array.isArray(parsed.excludedSymbols) ? parsed.excludedSymbols : [],
          radarAudited: Boolean(parsed.radarAudited),
          researchRunId: typeof parsed.researchRunId === "number" ? parsed.researchRunId : null,
          researchVerdict: parsed.researchVerdict ?? null,
          strategyId: typeof parsed.strategyId === "string" ? parsed.strategyId : null,
          strategyName: typeof parsed.strategyName === "string" ? parsed.strategyName : null,
          backtestSummary: parsed.backtestSummary ?? null,
        };
      }
    }
  } catch {
    // Ignore storage read failure in private browsing
  }
  return {
    market: fallbackMarket,
    sector: fallbackSector,
    basketSymbols: fallbackBasket.slice(0, 5),
    excludedSymbols: [],
    radarAudited: false,
    researchRunId: null,
    researchVerdict: null,
    strategyId: null,
    strategyName: null,
    backtestSummary: null,
  };
}

const QuantFlowContext = createContext<QuantFlowContextValue | null>(null);

export function QuantFlowProvider({ children }: { children: ReactNode }) {
  const { market, sector, activeBasket } = useMarketScope();
  const [flow, setFlow] = useState<QuantFlowState>(() => loadStored(market, sector, activeBasket));

  // Auto-align basket when top-bar Market or Sector changes explicitly
  useEffect(() => {
    setFlow((prev) => {
      if (prev.market === market && prev.sector === sector) return prev;
      return {
        ...prev,
        market,
        sector,
        basketSymbols: activeBasket.slice(0, 5),
        excludedSymbols: [],
        radarAudited: false,
      };
    });
  }, [market, sector, activeBasket]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(flow));
    } catch {
      // Ignore quota errors
    }
  }, [flow]);

  const setBasket = useCallback((symbols: string[]) => {
    const clean = Array.from(new Set(symbols.map((s) => s.trim()).filter(Boolean)));
    setFlow((prev) => ({ ...prev, basketSymbols: clean }));
  }, []);

  const toggleBasketSymbol = useCallback((symbol: string) => {
    setFlow((prev) => {
      const exists = prev.basketSymbols.includes(symbol);
      const next = exists
        ? prev.basketSymbols.filter((s) => s !== symbol)
        : [...prev.basketSymbols, symbol];
      return { ...prev, basketSymbols: next };
    });
  }, []);

  const toggleExcludeSymbol = useCallback((symbol: string) => {
    setFlow((prev) => {
      const exists = prev.excludedSymbols.includes(symbol);
      const next = exists
        ? prev.excludedSymbols.filter((s) => s !== symbol)
        : [...prev.excludedSymbols, symbol];
      return { ...prev, excludedSymbols: next, radarAudited: true };
    });
  }, []);

  const setExcludedSymbols = useCallback((symbols: string[], audited = true) => {
    const clean = Array.from(new Set(symbols.map((s) => s.trim()).filter(Boolean)));
    setFlow((prev) => ({ ...prev, excludedSymbols: clean, radarAudited: audited }));
  }, []);

  const markRadarAudited = useCallback(() => {
    setFlow((prev) => ({ ...prev, radarAudited: true }));
  }, []);

  const setResearchOutcome = useCallback((runId: number, verdict: QuantFlowVerdict | null) => {
    setFlow((prev) => ({ ...prev, researchRunId: runId, researchVerdict: verdict }));
  }, []);

  const setActiveStrategy = useCallback((id: string, name?: string) => {
    setFlow((prev) => ({
      ...prev,
      strategyId: id,
      strategyName: name ?? prev.strategyName,
    }));
  }, []);

  const setBacktestOutcome = useCallback((summary: QuantFlowBacktestSummary) => {
    setFlow((prev) => ({ ...prev, backtestSummary: summary }));
  }, []);

  const resetFlow = useCallback(() => {
    setFlow({
      market,
      sector,
      basketSymbols: activeBasket.slice(0, 5),
      excludedSymbols: [],
      radarAudited: false,
      researchRunId: null,
      researchVerdict: null,
      strategyId: null,
      strategyName: null,
      backtestSummary: null,
    });
  }, [market, sector, activeBasket]);

  const cleanBasket = useMemo(() => {
    const base = flow.basketSymbols.length > 0 ? flow.basketSymbols : activeBasket.slice(0, 5);
    const filtered = base.filter((s) => !flow.excludedSymbols.includes(s));
    return filtered.length > 0 ? filtered : base;
  }, [flow.basketSymbols, flow.excludedSymbols, activeBasket]);

  return (
    <QuantFlowContext.Provider
      value={{
        flow,
        cleanBasket,
        setBasket,
        toggleBasketSymbol,
        toggleExcludeSymbol,
        setExcludedSymbols,
        markRadarAudited,
        setResearchOutcome,
        setActiveStrategy,
        setBacktestOutcome,
        resetFlow,
      }}
    >
      {children}
    </QuantFlowContext.Provider>
  );
}

export function useQuantFlow() {
  const ctx = useContext(QuantFlowContext);
  if (!ctx) {
    throw new Error("useQuantFlow must be used within QuantFlowProvider");
  }
  return ctx;
}
