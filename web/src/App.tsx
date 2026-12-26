import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { AppSidebar } from "@/components/shell/AppSidebar";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { ErrorBoundary } from "@/components/shell/ErrorBoundary";
import { GlobalStatusBar } from "@/components/shell/GlobalStatusBar";
import { ReleaseUpdateBanner } from "@/components/shell/ReleaseUpdateBanner";
import { LiveIgnitionDrawer } from "@/components/shell/LiveIgnitionDrawer";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltTickerTape } from "@/components/shell/VoltTickerTape";
import { InviteAcceptPage, LoginPage } from "@/features/auth";
import { getAuthToken } from "@/lib/api";
import { MarketScopeProvider } from "@/lib/market";
import { ALL_ROUTES } from "@/lib/nav";
import { ThesisProvider } from "@/lib/thesisStore";
import { ToastProvider } from "@/lib/toast";
import { ZenProvider } from "@/lib/zen";
import { LandingPage } from "@/pages/Landing/LandingPage";
import { useTheme } from "@/theme/ThemeProvider";

const DesignPreviews = import.meta.env.DEV
  ? lazy(() => import("@/pages/Previews/DesignPreviews"))
  : null;

const CombatTerminalPage = lazy(() =>
  import("@/features/workbenches").then((m) => ({ default: m.CombatTerminalPage }))
);
const QuantFactoryPage = lazy(() =>
  import("@/features/workbenches").then((m) => ({ default: m.QuantFactoryPage }))
);
const TradeRiskPage = lazy(() =>
  import("@/features/workbenches").then((m) => ({ default: m.TradeRiskPage }))
);
const ResearchStatsPage = lazy(() =>
  import("@/features/workbenches").then((m) => ({ default: m.ResearchStatsPage }))
);
const SettingsHubPage = lazy(() =>
  import("@/features/workbenches").then((m) => ({ default: m.SettingsHubPage }))
);
const ManipulationRadarPage = lazy(() =>
  import("@/features/manipulation").then((m) => ({ default: m.ManipulationRadarPage }))
);

function PageLoader() {
  return (
    <div className="flex flex-1 items-center justify-center py-24">
      <div className="flex items-center gap-2.5 rounded-[10px] border border-border bg-card px-4 py-2 font-mono text-[12px] font-semibold tracking-wider text-text-2 shadow-card">
        <span className="volt-led" />
        <span>正在加载工作台…</span>
      </div>
    </div>
  );
}

const LEGACY_REDIRECTS: Array<[string, string]> = [
  ["/data-sources", "/settings?tab=connections"],
  ["/connections", "/settings?tab=connections"],
  ["/services", "/settings?tab=services"],
  ["/live-readiness", "/trade?tab=readiness"],
  ["/strategy", "/factory?tab=compose"],
  ["/backtest", "/factory?tab=backtest"],
  ["/growth", "/factory?tab=evolve"],
  ["/failure-clustering", "/factory?tab=evolve"],
  ["/optimization", "/factory?tab=evolve"],
  ["/market-structure", "/?tab=structure"],
  ["/structure-matrix", "/?tab=structure"],
  ["/manipulation", "/radar"],
  ["/execution", "/trade?tab=execution"],
  ["/orders", "/trade?tab=execution"],
  ["/reconciliation", "/trade?tab=reconcile"],
  ["/risk", "/trade?tab=risk"],
  ["/stop-protection", "/trade?tab=risk&sub=stops"],
  ["/circuit-breakers", "/trade?tab=risk&sub=breakers"],
  ["/signals", "/research?tab=signals"],
  ["/ai-research", "/research?tab=ai"],
  ["/agent-platform", "/research?tab=ai"],
  ["/sentiment", "/research?tab=sentiment"],
];

const EXTRA_ROUTES: Record<string, ComponentType> = {
  radar: ManipulationRadarPage,
  quantFactory: QuantFactoryPage,
  tradeRisk: TradeRiskPage,
  researchStats: ResearchStatsPage,
  settingsHub: SettingsHubPage,
};

function PlaceholderPage({ title }: { title: string }) {
  return (
    <div className="w-full px-6 py-6">
      <PageHeader eyebrow="COMING SOON" title={title} subtitle="该页面将在后续阶段交付" />
    </div>
  );
}

function ShellFrame({
  paletteOpen,
  setPaletteOpen,
  ignitionOpen,
  setIgnitionOpen,
}: {
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;
  ignitionOpen: boolean;
  setIgnitionOpen: (v: boolean) => void;
}) {
  const { pathname } = useLocation();
  const { isCyber } = useTheme();
  const reduce = useReducedMotion();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    const onOpenMobileNav = () => setMobileNavOpen(true);
    window.addEventListener("alphaloop:open-mobile-nav", onOpenMobileNav);
    return () => window.removeEventListener("alphaloop:open-mobile-nav", onOpenMobileNav);
  }, []);

  const hasDedicatedTopBar =
    pathname === "/" ||
    pathname.startsWith("/factory") ||
    pathname.startsWith("/radar") ||
    pathname.startsWith("/research") ||
    pathname.startsWith("/trade") ||
    pathname.startsWith("/settings");

  const shellBody = (
    <div className="relative flex h-full w-full overflow-hidden text-text">
      {isCyber && (
        <>
          <div className="cyber-bg-mesh" aria-hidden="true" />
          <div className="cyber-grid-overlay" aria-hidden="true" />
          <div className="cyber-noise-overlay" aria-hidden="true" />
        </>
      )}
      <div className="relative z-10 flex h-full w-full overflow-hidden">
        <AppSidebar
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenIgnition={() => setIgnitionOpen(true)}
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <VoltTickerTape />
          <ReleaseUpdateBanner />
          {!hasDedicatedTopBar && (
            <GlobalStatusBar
              onOpenPalette={() => setPaletteOpen(true)}
              onOpenIgnition={() => setIgnitionOpen(true)}
              onOpenMobileNav={() => setMobileNavOpen(true)}
            />
          )}

          <main id="main-content" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <ErrorBoundary resetKey={pathname}>
              <Suspense fallback={<PageLoader />}>
                {isCyber && !reduce ? (
                  <motion.div
                    key={pathname}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="flex min-h-0 w-full flex-1 flex-col"
                  >
                    <Routes>
                      <Route path="/" element={<CombatTerminalPage />} />
                      {ALL_ROUTES.filter((r) => r.id !== "dashboard").map((r) => {
                        const Impl = EXTRA_ROUTES[r.id];
                        return (
                          <Route
                            key={r.id}
                            path={r.path}
                            element={Impl ? <Impl /> : <PlaceholderPage title={r.label} />}
                          />
                        );
                      })}
                      {LEGACY_REDIRECTS.map(([from, to]) => (
                        <Route key={from} path={from} element={<Navigate to={to} replace />} />
                      ))}
                    </Routes>
                  </motion.div>
                ) : (
                  <div key={pathname} className="flex min-h-0 w-full flex-1 flex-col">
                    <Routes>
                      <Route path="/" element={<CombatTerminalPage />} />
                      {ALL_ROUTES.filter((r) => r.id !== "dashboard").map((r) => {
                        const Impl = EXTRA_ROUTES[r.id];
                        return (
                          <Route
                            key={r.id}
                            path={r.path}
                            element={Impl ? <Impl /> : <PlaceholderPage title={r.label} />}
                          />
                        );
                      })}
                      {LEGACY_REDIRECTS.map(([from, to]) => (
                        <Route key={from} path={from} element={<Navigate to={to} replace />} />
                      ))}
                    </Routes>
                  </div>
                )}
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenIgnition={() => setIgnitionOpen(true)}
      />
      <LiveIgnitionDrawer open={ignitionOpen} onClose={() => setIgnitionOpen(false)} />
    </div>
  );

  return shellBody;
}

function Shell() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [ignitionOpen, setIgnitionOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key >= "1" && e.key <= "9") {
        const idx = parseInt(e.key, 10);
        const target = ALL_ROUTES.find((r) => r.shortcut === idx);
        if (target) {
          e.preventDefault();
          navigate(target.path);
        }
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [navigate]);

  return (
    <ToastProvider>
      <MarketScopeProvider>
        <ThesisProvider>
          <ZenProvider>
            <ShellFrame
              paletteOpen={paletteOpen}
              setPaletteOpen={setPaletteOpen}
              ignitionOpen={ignitionOpen}
              setIgnitionOpen={setIgnitionOpen}
            />
          </ZenProvider>
        </ThesisProvider>
      </MarketScopeProvider>
    </ToastProvider>
  );
}

function AppFrame() {
  const { pathname } = useLocation();
  if (import.meta.env.DEV && DesignPreviews && pathname.startsWith("/previews")) {
    return (
      <Suspense fallback={<PageLoader />}>
        <DesignPreviews />
      </Suspense>
    );
  }
  return <Shell />;
}

export default function App() {
  const preview = import.meta.env.DEV && window.location.pathname.startsWith("/previews");
  const [launched, setLaunched] = useState(
    () => preview || sessionStorage.getItem("alphaloop-launched") === "1"
  );
  const [authed, setAuthed] = useState(() => Boolean(getAuthToken()));

  useEffect(() => {
    const onUnauthorized = () => setAuthed(false);
    window.addEventListener("alphaloop:unauthorized", onUnauthorized);
    return () => window.removeEventListener("alphaloop:unauthorized", onUnauthorized);
  }, []);

  const inviteToken = new URLSearchParams(window.location.search).get("invite_token");
  if (inviteToken) {
    return (
      <InviteAcceptPage
        token={inviteToken}
        onDone={() => {
          window.history.replaceState({}, "", "/");
          setLaunched(true);
          setAuthed(false);
        }}
      />
    );
  }

  if (!launched) {
    return (
      <LandingPage
        onDone={() => {
          sessionStorage.setItem("alphaloop-launched", "1");
          setLaunched(true);
        }}
      />
    );
  }
  if (!preview && !authed) {
    return <LoginPage onSuccess={() => setAuthed(true)} />;
  }
  return (
    <BrowserRouter>
      <AppFrame />
    </BrowserRouter>
  );
}
