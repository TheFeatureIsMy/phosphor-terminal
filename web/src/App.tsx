import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import AnimatedContent from "@/components/AnimatedContent";
import GradualBlur from "@/components/GradualBlur";
import LatticeLoader from "@/components/LatticeLoader";
import LightRays from "@/components/LightRays";
import Noise from "@/components/Noise";
import { CommandDock } from "@/components/shell/CommandDock";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { ErrorBoundary } from "@/components/shell/ErrorBoundary";
import { GlobalStatusBar } from "@/components/shell/GlobalStatusBar";
import { LiveIgnitionDrawer } from "@/components/shell/LiveIgnitionDrawer";
import { PageHeader } from "@/components/shell/PageHeader";
import { QuantPipelineRail } from "@/components/shell/QuantPipelineRail";
import { InviteAcceptPage, LoginPage } from "@/features/auth";
import { getAuthToken } from "@/lib/api";
import { MarketScopeProvider } from "@/lib/market";
import { ALL_ROUTES } from "@/lib/nav";
import { QuantFlowProvider } from "@/lib/quantFlow";
import { ToastProvider } from "@/lib/toast";
import { useZenMode, ZenProvider } from "@/lib/zen";
import { LandingPage } from "@/pages/Landing/LandingPage";
import { useTheme } from "@/theme/ThemeProvider";

const DesignPreviews = lazy(() => import("@/pages/Previews/DesignPreviews"));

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
    <div className="flex h-full items-center justify-center py-24">
      <LatticeLoader
        pattern="orbit"
        grid={3}
        color="#e5a93c"
        cellSize={6}
        gap={3}
        label="LOADING MODULE"
        fontSize={11}
      />
    </div>
  );
}

const LEGACY_REDIRECTS: Array<[string, string]> = [
  ["/data-sources", "/settings?tab=connections"],
  ["/connections", "/settings?tab=connections"],
  ["/services", "/settings?tab=services"],
  ["/live-readiness", "/factory?tab=readiness"],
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
  ["/stop-protection", "/trade?tab=risk"],
  ["/circuit-breakers", "/trade?tab=risk"],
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

/** 全量阶段前的占位页 */
function PlaceholderPage({ title }: { title: string }) {
  return (
    <div className="w-full px-5 py-6 xl:px-7 2xl:px-8">
      <PageHeader eyebrow="COMING SOON" title={title} subtitle="该页面将在全量迁移阶段交付" />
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
  const { isDark } = useTheme();
  const { zenMode } = useZenMode();
  const [entered, setEntered] = useState(
    () => sessionStorage.getItem("alphaloop-launched") === "1"
  );
  useEffect(() => {
    if (!entered) {
      const t = window.setTimeout(() => setEntered(true), 30);
      return () => window.clearTimeout(t);
    }
  }, [entered]);

  return (
    <div
      className="relative flex h-full flex-col overflow-hidden bg-bg text-text transition-opacity duration-400 ease-out"
      style={{ opacity: entered ? 1 : 0 }}
    >
      {/* Obsidian atmospheric lighting backdrop (dark mode only, hidden in Zen Focus mode) */}
      {isDark && !zenMode && (
        <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
          <LightRays
            raysOrigin="top-center"
            raysColor="#cbd5e1"
            opacity={0.06}
            rayLength={1.25}
            lightSpread={1.15}
            fadeDistance={1.1}
            followMouse
            mouseInfluence={0.05}
          />
          <Noise opacity={0.018} fps={10} blendMode="overlay" />
        </div>
      )}

      <GlobalStatusBar
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenIgnition={() => setIgnitionOpen(true)}
      />

      <QuantPipelineRail />

      <main className={`relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto ${zenMode ? "pb-[24px]" : "pb-[102px]"}`}>
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<PageLoader />}>
            <AnimatedContent
              key={pathname}
              trigger="mount"
              distance={6}
              duration={0.2}
              blur={0}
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
            </AnimatedContent>
          </Suspense>
        </ErrorBoundary>
      </main>

      {!zenMode && (
        <GradualBlur
          position="bottom"
          target="parent"
          height="42px"
          strength={1.3}
          opacity={0.78}
          tint={isDark ? "rgba(7, 9, 13, 0.84)" : "rgba(243, 245, 248, 0.88)"}
          zIndex={30}
        />
      )}

      <CommandDock />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenIgnition={() => setIgnitionOpen(true)}
      />
      <LiveIgnitionDrawer open={ignitionOpen} onClose={() => setIgnitionOpen(false)} />
    </div>
  );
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
        <QuantFlowProvider>
          <ZenProvider>
            <ShellFrame
              paletteOpen={paletteOpen}
              setPaletteOpen={setPaletteOpen}
              ignitionOpen={ignitionOpen}
              setIgnitionOpen={setIgnitionOpen}
            />
          </ZenProvider>
        </QuantFlowProvider>
      </MarketScopeProvider>
    </ToastProvider>
  );
}

function AppFrame() {
  const { pathname } = useLocation();
  if (pathname.startsWith("/previews")) {
    return (
      <Suspense fallback={<PageLoader />}>
        <DesignPreviews />
      </Suspense>
    );
  }
  return <Shell />;
}

export default function App() {
  const preview = window.location.pathname.startsWith("/previews");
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
