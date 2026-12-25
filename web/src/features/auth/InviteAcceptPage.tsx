import { useState } from "react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { VoltButton } from "@/components/shell/VoltButton";
import { api } from "@/lib/api";

/** Public page for accepting a tenant invite link (?invite_token=...). */
export function InviteAcceptPage({ token, onDone }: { token: string; onDone: () => void }) {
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
    <div className="flex min-h-screen items-center justify-center bg-bg px-6 py-10 text-text">
      <div className="w-full max-w-[400px]">
        <form onSubmit={submit} className="w-full rounded-[20px] border border-border bg-card p-7 shadow-elevated">
          <div className="mb-6 flex items-center gap-3">
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
              <ArrowUpRight size={22} strokeWidth={2.5} />
            </span>
            <div>
              <div className="font-display text-[18px] font-bold tracking-tight text-text">AlphaLoop</div>
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-3">JOIN WORKSPACE</div>
            </div>
          </div>

          {done ? (
            <>
              <p className="mb-5 text-[13.5px] leading-relaxed text-text-2">
                账号已创建并加入租户工作空间，现在可以登录使用。
              </p>
              <VoltButton type="button" variant="primary" size="md" className="w-full" onClick={onDone}>
                去登录
              </VoltButton>
            </>
          ) : (
            <>
              <label className="mb-1.5 block text-xs font-medium text-text-2" htmlFor="invite-username">
                用户名
              </label>
              <input
                id="invite-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mb-4 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[13.5px] text-text transition focus:border-accent"
              />
              <label className="mb-1.5 block text-xs font-medium text-text-2" htmlFor="invite-password">
                设置密码
              </label>
              <input
                id="invite-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mb-4 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[13.5px] text-text transition focus:border-accent"
              />
              {error && (
                <div className="mb-4 rounded-xl border border-bear/25 bg-bear-soft px-3.5 py-2 text-[12px] text-bear">
                  {error}
                </div>
              )}
              <VoltButton
                type="submit"
                variant="primary"
                size="md"
                disabled={busy || !username.trim() || !password}
                className="w-full"
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                接受邀请
              </VoltButton>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
