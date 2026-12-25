import { useState } from "react";
import { ArrowUpRight, Loader2, Terminal } from "lucide-react";
import DecryptedText from "@/components/DecryptedText";
import { CyberDepthCard } from "@/components/shell/CyberDepthCard";
import { login, registerAccount } from "@/lib/api";
import { THEME_PALETTE_META, useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

/** Login gate supporting both VOLT Terminal and Cyber Terminal Glass themes. */
export function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const { palette, isCyber, setPalette } = useTheme();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const cleanUser = username.trim();
      if (mode === "register") {
        await registerAccount(cleanUser, email.trim(), password);
      }
      await login(cleanUser, password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : mode === "register" ? "初始化失败" : "登录失败");
    } finally {
      setBusy(false);
    }
  }

  const cardForm = (
        <form onSubmit={submit} className="space-y-4">
          <div className="mb-6 flex items-center justify-between gap-3">
            {isCyber ? (
              <div className="flex items-center gap-2.5">
                <span className="cyber-logo-box grid size-9 shrink-0 place-items-center">
                  <Terminal className="size-4" />
                </span>
                <div>
                  <div className="font-mono text-[15px] font-bold tracking-[0.06em] text-text">
                    <DecryptedText text="ALPHALOOP" speed={34} maxIterations={8} animateOn="view" scrambleColor="#00ff9d" />
                  </div>
                  <div className="volt-eyebrow mt-0.5">
                    CYBER TERMINAL<span className="cyber-blink ml-1 text-accent-text">█</span>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <span className="volt-logo-mark inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[15px] leading-none">
                  ALPHALOOP
                  <ArrowUpRight size={15} strokeWidth={2.8} />
                </span>
                <div className="mt-2 font-mono text-[11px] uppercase tracking-[0.14em] text-text-3">
                  VOLT QUANT TERMINAL
                </div>
              </div>
            )}
            <div className="inline-flex items-center gap-0.5 rounded-[4px] border border-border bg-surface p-0.5">
              {THEME_PALETTE_META.map((item) => {
                const active = palette === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => setPalette(item.id, { clientX: e.clientX, clientY: e.clientY })}
                    className={cn(
                      "rounded-[4px] px-2.5 py-1 font-mono text-[11px] font-bold transition-colors",
                      active ? "volt-nav-active bg-nav-sel text-on-nav-sel" : "text-text-3 hover:text-text"
                    )}
                  >
                    {item.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-semibold text-text-2" htmlFor="username">
              用户名
            </label>
            <input
              id="username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-[10px] border border-border bg-surface px-3.5 py-2.5 font-mono text-[13.5px] text-text transition-colors focus:border-accent focus:bg-card"
            />
          </div>

          {mode === "register" && (
            <div>
              <label className="mb-1.5 block text-[12px] font-semibold text-text-2" htmlFor="email">
                邮箱
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="admin@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-[10px] border border-border bg-surface px-3.5 py-2.5 font-mono text-[13.5px] text-text placeholder:text-text-3 transition-colors focus:border-accent focus:bg-card"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-[12px] font-semibold text-text-2" htmlFor="password">
              密码
            </label>
            <input
              id="password"
              type="password"
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-[10px] border border-border bg-surface px-3.5 py-2.5 font-mono text-[13.5px] text-text transition-colors focus:border-accent focus:bg-card"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-bear/25 bg-bear-soft px-3 py-2 text-[12px] font-medium text-bear">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !username.trim() || !password || (mode === "register" && !email.trim())}
            className="quant-btn-primary flex h-10 w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[13.5px] font-bold disabled:opacity-45"
          >
            {busy && <Loader2 className="animate-spin" size={14} />}
            {mode === "register" ? "初始化管理员并进入 →" : "登录工作台 →"}
          </button>

          <div className="flex items-center justify-between gap-2 pt-1 text-[11.5px] text-text-3">
            <span>{mode === "register" ? "仅首次部署或开放注册环境可用" : "如需团队成员权限，请通过邀请链接加入"}</span>
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setError("");
              }}
              className="shrink-0 font-medium text-accent-text hover:underline"
            >
              {mode === "register" ? "返回登录" : "初始化账号"}
            </button>
          </div>
        </form>
  );

  return (
    <div className="relative flex h-full items-center justify-center bg-bg px-6 text-text">
      {isCyber && (
        <>
          <div className="cyber-bg-mesh" aria-hidden="true" />
          <div className="cyber-grid-overlay" aria-hidden="true" />
          <div className="cyber-noise-overlay" aria-hidden="true" />
        </>
      )}
      {isCyber ? (
        <CyberDepthCard tilt maxRotation={3} sheen className="quant-card volt-border-card relative z-10 w-full max-w-[400px] rounded-[8px] border p-7 shadow-modal">
          {cardForm}
        </CyberDepthCard>
      ) : (
        <div className="quant-card volt-border-card relative z-10 w-full max-w-[400px] rounded-[14px] border p-7 shadow-modal">
          {cardForm}
        </div>
      )}
    </div>
  );
}
