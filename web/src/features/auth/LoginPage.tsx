import { useState } from "react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import LightRays from "@/components/LightRays";
import { login } from "@/lib/api";

/** Minimal login gate: the backend requires a Bearer token for every API call. */
export function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await login(username.trim(), password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden bg-[#07090d] px-6 text-text">
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <LightRays raysOrigin="top-center" raysColor="#e5a93c" opacity={0.07} rayLength={1.2} />
      </div>
      <div className="relative z-10 w-full max-w-[390px]">
        <BorderGlow glowColor="40 76 57" backgroundColor="#0f1218" borderRadius={16}>
          <form onSubmit={submit} className="p-7">
            <div className="mb-6 flex items-center gap-3">
              <span className="inline-flex size-10 items-center justify-center rounded-[10px] border border-[#e5a93c]/40 bg-[#171921] text-[#e5a93c]">
                <ArrowUpRight size={22} strokeWidth={2.6} />
              </span>
              <div>
                <div className="font-display text-[18px] font-black tracking-[0.06em] text-white">ALPHALOOP</div>
                <div className="font-mono text-[10px] tracking-[0.25em] text-text-3">OBSIDIAN QUANT TERMINAL</div>
              </div>
            </div>

            <label className="mb-1 block text-[12px] text-text-2" htmlFor="username">用户名</label>
            <input
              id="username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mb-4 w-full rounded-[8px] border border-white/[0.1] bg-[#141821] px-3 py-2 text-[13px] text-white outline-none focus:border-[#e5a93c]"
            />

            <label className="mb-1 block text-[12px] text-text-2" htmlFor="password">密码</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mb-4 w-full rounded-[8px] border border-white/[0.1] bg-[#141821] px-3 py-2 text-[13px] text-white outline-none focus:border-[#e5a93c]"
            />

            {error && <div className="mb-3 text-[12px] text-bear">{error}</div>}

            <button
              type="submit"
              disabled={busy || !username || !password}
              className="flex w-full items-center justify-center gap-2 rounded-[8px] bg-[#e5a93c] px-3 py-2.5 text-[13px] font-bold text-[#08090c] transition hover:brightness-110 disabled:opacity-50"
            >
              {busy && <Loader2 className="animate-spin" size={14} />}
              登录
            </button>

            <p className="mt-4 font-mono text-[10px] leading-5 text-text-3">
              后端开启了鉴权。没有账号时先调用 POST /auth/register 创建。
            </p>
          </form>
        </BorderGlow>
      </div>
    </div>
  );
}
