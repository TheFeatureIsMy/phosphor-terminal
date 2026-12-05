import { useState } from "react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import LightRays from "@/components/LightRays";
import SpecularButton from "@/components/SpecularButton";
import { api } from "@/lib/api";
import { useTheme } from "@/theme/ThemeProvider";

/** Public page for accepting a tenant invite link (?invite_token=...). */
export function InviteAcceptPage({ token, onDone }: { token: string; onDone: () => void }) {
  const { isDark } = useTheme();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post("/auth/invites/accept", { token, username, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "邀请无效或已过期");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden bg-bg px-6 text-text">
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <LightRays raysOrigin="top-center" raysColor={isDark ? "#e5a93c" : "#c26d0b"} opacity={isDark ? 0.12 : 0.06} rayLength={1.2} lightSpread={1.1} />
      </div>

      <div className="relative z-10 w-full max-w-[400px]">
        <BorderGlow glowColor="40 76 57" backgroundColor={isDark ? "#0d1017" : "var(--card)"} borderRadius={18}>
          <form onSubmit={submit} className="obsidian-hairline w-full rounded-[18px] border border-border bg-card/95 p-7 shadow-modal">
            <div className="mb-6 flex items-center gap-3">
              <span className="inline-flex size-10 items-center justify-center rounded-[10px] border border-accent/35 bg-accent-soft text-accent-text">
                <ArrowUpRight size={22} strokeWidth={2.8} />
              </span>
              <div>
                <div className="font-display text-[18px] font-black tracking-[0.06em] text-text">ALPHALOOP</div>
                <div className="font-mono text-[10px] tracking-[0.25em] text-text-3">JOIN WORKSPACE</div>
              </div>
            </div>

            {done ? (
              <>
                <p className="mb-4 text-[13px] text-text-2">账号已创建并加入租户工作空间，现在可以登录。</p>
                <SpecularButton
                  type="button"
                  size="sm"
                  tint="#e5a93c"
                  tintOpacity={0.28}
                  className="w-full"
                  onClick={onDone}
                >
                  去登录
                </SpecularButton>
              </>
            ) : (
              <>
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.08em] text-text-2" htmlFor="invite-username">
                  用户名
                </label>
                <input
                  id="invite-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="mb-4 w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-[13px] text-text outline-none transition focus:border-accent"
                />
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.08em] text-text-2" htmlFor="invite-password">
                  设置密码
                </label>
                <input
                  id="invite-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mb-4 w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-[13px] text-text outline-none transition focus:border-accent"
                />
                {error && <div className="mb-3 rounded-lg border border-bear/25 bg-bear/10 px-3 py-2 text-[12px] text-bear">{error}</div>}
                <SpecularButton
                  type="submit"
                  size="sm"
                  tint="#e5a93c"
                  tintOpacity={0.32}
                  disabled={busy || !username || !password}
                  className="flex w-full items-center justify-center gap-2"
                >
                  {busy && <Loader2 className="animate-spin" size={14} />}
                  接受邀请
                </SpecularButton>
              </>
            )}
          </form>
        </BorderGlow>
      </div>
    </div>
  );
}
