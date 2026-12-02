import { useState } from "react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import LightRays from "@/components/LightRays";
import SpecularButton from "@/components/SpecularButton";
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
    <div className="relative flex h-full items-center justify-center overflow-hidden bg-[#07090d] px-6 text-text">
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <LightRays raysOrigin="top-center" raysColor="#e5a93c" opacity={0.12} rayLength={1.2} lightSpread={1.1} />
      </div>

      <div className="relative z-10 w-full max-w-[400px]">
        <BorderGlow glowColor="40 76 57" backgroundColor="#0d1017" borderRadius={18}>
          <form onSubmit={submit} className="obsidian-hairline w-full rounded-[18px] bg-[#0d1017]/95 p-7 shadow-modal">
            <div className="mb-6 flex items-center gap-3">
              <span className="inline-flex size-10 items-center justify-center rounded-[10px] border border-[#e5a93c]/35 bg-[#e5a93c]/15 text-[#e5a93c]">
                <ArrowUpRight size={22} strokeWidth={2.8} />
              </span>
              <div>
                <div className="font-display text-[18px] font-black tracking-[0.06em] text-[#eef0f3]">ALPHALOOP</div>
                <div className="font-mono text-[10px] tracking-[0.25em] text-[#6b7280]">JOIN WORKSPACE</div>
              </div>
            </div>

            {done ? (
              <>
                <p className="mb-4 text-[13px] text-[#949ba6]">账号已创建并加入租户工作空间，现在可以登录。</p>
                <SpecularButton
                  type="button"
                  size="sm"
                  tint="#e5a93c"
                  tintOpacity={0.28}
                  className="w-full"
                  onClick={onDone}
                >
                  前往登录
                </SpecularButton>
              </>
            ) : (
              <>
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.08em] text-[#949ba6]" htmlFor="invite-username">
                  用户名
                </label>
                <input
                  id="invite-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="mb-4 w-full rounded-lg border border-white/10 bg-[#141821] px-3 py-2.5 text-[13px] text-[#eef0f3] outline-none transition focus:border-[#e5a93c]/60"
                />
                <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.08em] text-[#949ba6]" htmlFor="invite-password">
                  设置密码
                </label>
                <input
                  id="invite-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mb-4 w-full rounded-lg border border-white/10 bg-[#141821] px-3 py-2.5 text-[13px] text-[#eef0f3] outline-none transition focus:border-[#e5a93c]/60"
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
