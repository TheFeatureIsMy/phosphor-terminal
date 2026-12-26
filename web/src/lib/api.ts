// AlphaLoop BFF fetch client — dev 经 vite proxy 转发; 生产同源或运行时配置

import { apiUrl } from "@/shared/config";

const TOKEN_KEY = "alphaloop_token";
const REFRESH_TOKEN_KEY = "alphaloop_refresh_token";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function getAuthToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  try {
    return window.localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string, refreshToken?: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
  if (refreshToken) {
    window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
}

export function clearAuthToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
}

let inflightRefresh: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (inflightRefresh) return inflightRefresh;
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;

  inflightRefresh = (async () => {
    try {
      const res = await fetch(apiUrl("/auth/refresh"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { access_token?: string; refresh_token?: string };
      if (!data.access_token) return false;
      setAuthToken(data.access_token, data.refresh_token);
      return true;
    } catch {
      return false;
    } finally {
      inflightRefresh = null;
    }
  })();
  return inflightRefresh;
}

/** Login against the backend OAuth2 password flow. */
export async function login(username: string, password: string): Promise<void> {
  const res = await fetch(apiUrl("/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username, password }).toString(),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let message = body || res.statusText;
    try {
      const parsed = JSON.parse(body) as { detail?: unknown };
      if (typeof parsed.detail === "string") message = parsed.detail;
    } catch {
      // keep the raw body
    }
    throw new ApiError(res.status, message);
  }
  const data = (await res.json()) as { access_token?: string; refresh_token?: string };
  if (!data.access_token) throw new ApiError(500, "login response missing access_token");
  setAuthToken(data.access_token, data.refresh_token);
}

/** Register an account (bootstraps the first superuser or uses open registration). */
export async function registerAccount(
  username: string,
  email: string,
  password: string
): Promise<void> {
  const res = await fetch(apiUrl("/auth/register"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, email, password }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 403) {
      throw new ApiError(403, "当前环境已关闭公开注册，请联系管理员发送邀请链接。");
    }
    throw new ApiError(res.status, formatApiErrorMessage(body, res.status, res.statusText));
  }
}

/** Revoke active session best-effort on the backend and clear local credentials. */
export async function logout(): Promise<void> {
  const token = getAuthToken();
  try {
    if (token) {
      await fetch(apiUrl("/auth/logout"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
    }
  } catch {
    // Best-effort revocation; always clear local session regardless of network errors.
  } finally {
    clearAuthToken();
    window.dispatchEvent(new Event("alphaloop:unauthorized"));
  }
}

/** Issue a short-lived WebSocket handshake ticket using the active session. */
export async function fetchWsTicket(): Promise<string> {
  const res = await request<{ ticket: string }>("/auth/ws-ticket", { method: "POST" });
  return res.ticket;
}

async function doFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = getAuthToken();
  try {
    const res = await fetch(apiUrl(path), {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("alphaloop:backend-unavailable", { detail: { status: res.status } }));
      }
    } else if (res.ok && typeof window !== "undefined") {
      window.dispatchEvent(new Event("alphaloop:backend-reachable"));
    }
    return res;
  } catch {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("alphaloop:backend-unavailable", { detail: { status: 0 } }));
    }
    throw new ApiError(0, "backend unreachable");
  }
}

const FIELD_LABELS: Record<string, string> = {
  rank_by: "选股排序因子",
  timeframe: "K线周期",
  rebalance_interval: "换仓周期",
  top_k: "窗口池 Top-K",
  max_open_trades: "并发持仓上限",
  initial_capital: "初始资金",
  stake_amount: "单槽投入金额",
  symbols: "标的列表",
  stoploss: "硬止损比例",
  strategy_version_id: "策略版本",
  market_id: "目标市场",
  sector_id: "行业赛道",
  confirmation_phrase: "实盘确认口令",
};

/** Parse FastAPI / Pydantic error bodies into concise, user-friendly Chinese messages. */
export function formatApiErrorMessage(rawBody: string, status: number, fallback: string): string {
  const trimmed = rawBody.trim();
  if (!trimmed) return fallback || `请求失败 (${status})`;
  try {
    const parsed = JSON.parse(trimmed) as { detail?: unknown; message?: string; error?: string };
    if (typeof parsed.detail === "string" && parsed.detail.trim()) {
      return parsed.detail.trim();
    }
    if (Array.isArray(parsed.detail) && parsed.detail.length > 0) {
      const lines = parsed.detail.slice(0, 3).map((item) => {
        if (!item || typeof item !== "object") return String(item);
        const rec = item as { loc?: unknown[]; msg?: string; type?: string; input?: unknown; ctx?: { expected?: string } };
        const locArr = Array.isArray(rec.loc) ? rec.loc.filter((k) => k !== "body" && k !== "query") : [];
        const rawField = locArr.length > 0 ? String(locArr[locArr.length - 1]) : "";
        const fieldLabel = FIELD_LABELS[rawField] ?? (rawField || "请求参数");
        if (rec.type === "literal_error") {
          const val = rec.input != null ? `「${String(rec.input)}」` : "";
          const exp = rec.ctx?.expected ? `（允许值：${rec.ctx.expected}）` : "";
          return `${fieldLabel}取值${val}暂不受后端支持${exp}`;
        }
        if (rec.type === "missing") {
          return `缺少必填参数：${fieldLabel}`;
        }
        if (rec.type?.includes("greater_than") || rec.type?.includes("less_than")) {
          return `${fieldLabel}超出有效数值范围（${rec.msg ?? "请检查输入"}）`;
        }
        return `${fieldLabel}校验失败：${rec.msg ?? "格式不正确"}`;
      });
      return lines.join("；");
    }
    if (typeof parsed.message === "string" && parsed.message.trim()) return parsed.message.trim();
    if (typeof parsed.error === "string" && parsed.error.trim()) return parsed.error.trim();
  } catch {
    // Plain text error body
  }
  return trimmed.length > 240 ? `${trimmed.slice(0, 240)}…` : trimmed;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res = await doFetch(path, init);
  if (res.status === 401 && (await refreshAccessToken())) {
    res = await doFetch(path, init);
  }
  if (res.status === 401) {
    clearAuthToken();
    window.dispatchEvent(new Event("alphaloop:unauthorized"));
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ApiError(res.status, formatApiErrorMessage(body, res.status, res.statusText));
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PATCH", body: body ? JSON.stringify(body) : undefined }),
  del: <T,>(path: string) => request<T>(path, { method: "DELETE" }),
};

// Dev-only E2E bootstrap: allow `?e2e_token=<jwt>` to seed the token once.
if (import.meta.env.DEV && typeof window !== "undefined") {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("e2e_token");
  if (token) {
    setAuthToken(token);
    sessionStorage.setItem("alphaloop-launched", "1");
    params.delete("e2e_token");
    const query = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }
}
