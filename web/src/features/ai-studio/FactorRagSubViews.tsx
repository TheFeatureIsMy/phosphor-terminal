import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronDown, ChevronRight, FlaskConical, Search, Sparkles, Upload } from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import {
 useFactorList,
 useRagGenerate,
 useRagKnowledge,
 useRagSearch,
 useRunFactorResearch,
 useUploadRagDocument,
} from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const FACTOR_PERIODS = [
  { id: "1M", label: "近 1 月" },
  { id: "3M", label: "近 3 月" },
  { id: "6M", label: "近 6 月" },
  { id: "1Y", label: "近 1 年" },
] as const;

const CRYPTO_FALLBACK_UNIVERSE = [
  "BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "XRP/USDT",
  "DOGE/USDT", "AVAX/USDT", "LINK/USDT", "SUI/USDT", "ARB/USDT",
  "OP/USDT", "APT/USDT",
];

function fmtMetric(val: unknown, suffix = ""): string {
 const n = Number(val);
 if (val === null || val === undefined || !Number.isFinite(n)) return "—";
 return `${n.toFixed(3)}${suffix}`;
}

export function FactorLabPanel() {
 const { notify } = useToast();
 const { market, meta, sectors } = useMarketScope();
 const { data: factors, isLoading } = useFactorList();
 const runFactor = useRunFactorResearch();
 const [selectedFactor, setSelectedFactor] = useState<string>("");
 const [period, setPeriod] = useState<string>("6M");
 const [showRawJson, setShowRawJson] = useState(false);

 const defaultUniverseStr = useMemo(() => {
 const pool = Array.from(
 new Set([
        ...meta.watchSymbols,
        ...sectors.flatMap((s) => s.tickers),
        ...(market === "crypto" || market === "all" ? CRYPTO_FALLBACK_UNIVERSE : []),
 ])
    ).slice(0, 12);
 return pool.join(", ");
  }, [market, meta.watchSymbols, sectors]);

 const [universe, setUniverse] = useState(defaultUniverseStr);
 const [result, setResult] = useState<Record<string, unknown> | null>(null);

 useEffect(() => {
 setUniverse(defaultUniverseStr);
  }, [defaultUniverseStr]);

 const list = factors ?? [];
 const activeFactor = selectedFactor || list[0]?.name || "momentum";
 const assetList = universe
    .split(/[\s,，;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);

 const metricsObj = (
    (result?.metrics && typeof result.metrics === "object" ? result.metrics : result) ?? null
  ) as Record<string, unknown> | null;
 const resultStatus = String(result?.status ?? "").toLowerCase();
 const isInsufficient = resultStatus === "insufficient_data" || Boolean(result?.error);

 return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
      <VoltCard className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
            <FlaskConical className="size-4 text-accent-text" />
            系统因子库 ({list.length})
          </div>
        </div>
        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-[12px] text-text-2">
              <span className="size-2 animate-pulse rounded-full bg-accent" />
              <span>加载因子库…</span>
            </div>
          </div>
        ) : list.length === 0 ? (
          <EmptyState compact icon={<FlaskConical />} title="暂无可用因子" description="后端 Factor Registry 加载后将在这里展示。" />
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {list.map((f) => {
 const active = activeFactor === f.name;
 return (
                <button
 key={f.name}
 type="button"
 onClick={() => setSelectedFactor(f.name)}
 className={cn(
                    "w-full rounded-xl border p-3 text-left transition",
 active
                      ? "border-accent bg-accent-soft/60 shadow-card"
                      : "border-border bg-card hover:border-border-hover hover:bg-surface"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12.5px] font-bold text-text">{f.name}</span>
                    <span className="rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-accent-text">
                      {f.category}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11.5px] text-text-2">{f.description || "量化因子检测"}</p>
                </button>
              );
            })}
          </div>
        )}
      </VoltCard>

      <VoltCard className="space-y-4 p-5">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
          单因子截面回测与 IC 检定
        </div>
        <div>
          <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">
            选中因子
          </label>
          <div className="rounded-xl border border-accent/35 bg-accent-soft px-3.5 py-2 font-mono text-[13px] font-semibold text-accent-text">
            {activeFactor}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">
            <span>评估窗口</span>
            <span>{period}</span>
          </div>
          <div className="inline-flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5">
            {FACTOR_PERIODS.map((p) => (
              <button
 key={p.id}
 type="button"
 onClick={() => setPeriod(p.id)}
 className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition",
 period === p.id ? "bg-card font-semibold text-text shadow-card" : "text-text-2 hover:text-text"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">
            <span>截面资产池（逗号分隔，建议 ≥ 10 只）</span>
            <span className={assetList.length >= 10 ? "text-bull" : "text-warn"}>{assetList.length} 只</span>
          </div>
          <textarea
 rows={3}
 value={universe}
 onChange={(e) => setUniverse(e.target.value)}
 className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[12px] text-text focus:border-accent"
          />
        </div>

        <VoltButton
 size="md"
 variant="primary"
 className="w-full"
 disabled={runFactor.isPending || assetList.length === 0}
 onClick={() => {
 setShowRawJson(false);
 runFactor.mutate(
              {
 universe: assetList,
 factor_name: activeFactor,
 period,
 forward_days: 5,
 market: market === "all" ? "crypto" : market,
              },
              {
 onSuccess: (res) => {
 setResult(res);
 const st = String(res.status ?? "").toLowerCase();
 if (st === "insufficient_data" || res.error) {
 notify(
                      "样本或行情不足",
 String(res.message ?? res.detail ?? res.error ?? "截面标的不足或缺少历史 K 线"),
                      "amber"
                    );
                  } else {
 notify("因子评估完成", `${activeFactor} (${period}) 已完成统计检定`, "bull");
                  }
                },
 onError: (e) => notify("因子评估失败", e instanceof Error ? e.message : "请求失败", "bear"),
              }
            );
          }}
        >
          {runFactor.isPending ? "计算 IC / 分层收益…" : "运行因子评估"}
        </VoltButton>

        {result && (
          <div className="space-y-3 rounded-xl border border-border bg-surface p-3.5">
            {isInsufficient ? (
              <div className="rounded-lg border border-warn/35 bg-warn/10 px-3 py-2 text-xs text-warn">
                {String(result.message ?? result.detail ?? result.error ?? "当前资产池或历史样本不足，无法计算有效截面 IC。")}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { label: "IC 均值", value: fmtMetric(metricsObj?.ic_mean ?? metricsObj?.mean_ic ?? metricsObj?.ic) },
                  { label: "Rank IC", value: fmtMetric(metricsObj?.rank_ic ?? metricsObj?.rank_ic_mean) },
                  { label: "IR / Sharpe", value: fmtMetric(metricsObj?.ic_ir ?? metricsObj?.sharpe ?? metricsObj?.long_short_sharpe) },
                  {
 label: "多空收益",
 value:
 metricsObj?.long_short_return != null
                        ? `${(Number(metricsObj.long_short_return) * 100).toFixed(2)}%`
                        : "—",
                  },
 ].map((m) => (
                  <div key={m.label} className="rounded-lg border border-border bg-card p-2.5">
                    <div className="font-mono text-[11px] text-text-3">{m.label}</div>
                    <div className="tnum mt-0.5 font-mono text-sm font-bold text-text">{m.value}</div>
                  </div>
                ))}
              </div>
            )}

            <button
 type="button"
 onClick={() => setShowRawJson((v) => !v)}
 className="inline-flex items-center gap-1 font-mono text-[11px] text-text-3 hover:text-text"
            >
              {showRawJson ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
              {showRawJson ? "收起原始回执" : "展开原始统计回执 (JSON)"}
            </button>
            {showRawJson && (
              <pre className="max-h-[220px] overflow-auto rounded-lg border border-border bg-card p-3 font-mono text-[11px] text-text-2">
                {JSON.stringify(result, null, 2)}
              </pre>
            )}
          </div>
        )}
      </VoltCard>
    </div>
  );
}

export function RagWorkspacePanel() {
 const { notify } = useToast();
 const { market } = useMarketScope();
 const { data: docs, isLoading } = useRagKnowledge();
 const uploadDoc = useUploadRagDocument();
 const search = useRagSearch();
 const generate = useRagGenerate();
 const fileInputRef = useRef<HTMLInputElement>(null);

 const [query, setQuery] = useState("");
 const [prompt, setPrompt] = useState("");
 const [hits, setHits] = useState<Array<Record<string, unknown>>>([]);
 const [generated, setGenerated] = useState<Record<string, unknown> | null>(null);

 return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <VoltCard className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
            <BookOpen className="size-4 text-accent-text" />
            投研知识库文档 ({(docs ?? []).length})
          </div>
          <div>
            <input
 ref={fileInputRef}
 type="file"
 accept=".txt,.md,.pdf,.csv,.json"
 className="hidden"
 onChange={(e) => {
 const file = e.target.files?.[0];
 if (!file) return;
 uploadDoc.mutate(file, {
 onSuccess: () => notify("研报已入库", `${file.name} 已切分索引进知识库`, "bull"),
 onError: (err) => notify("上传失败", err instanceof Error ? err.message : "请重试", "bear"),
                });
 e.target.value = "";
              }}
            />
            <VoltButton
 size="sm"
 variant="secondary"
 disabled={uploadDoc.isPending}
 onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="size-3.5" />
              {uploadDoc.isPending ? "上传索引中…" : "上传研报"}
            </VoltButton>
          </div>
        </div>

        <div className="flex gap-2">
          <input
 value={query}
 onChange={(e) => setQuery(e.target.value)}
 placeholder="检索研究笔记、市场微观结构规则…"
 className="flex-1 rounded-xl border border-border bg-surface px-3.5 py-2 text-[12.5px] text-text focus:border-accent"
          />
          <VoltButton
 size="sm"
 disabled={!query.trim() || search.isPending}
 onClick={() =>
 search.mutate(
                { query: query.trim(), top_k: 5 },
                {
 onSuccess: (res) => setHits(res.results ?? []),
 onError: (e) => notify("检索失败", e instanceof Error ? e.message : "请检查连接", "bear"),
                }
              )
            }
          >
            <Search className="size-3.5" /> 检索
          </VoltButton>
        </div>

        {hits.length > 0 && (
          <div className="space-y-2 rounded-xl border border-accent/25 bg-accent-soft/40 p-3">
            <div className="font-mono text-[11px] font-semibold text-accent-text">检索命中 ({hits.length})</div>
            {hits.map((h, i) => (
              <div key={i} className="rounded-lg border border-border bg-card p-2.5 text-xs text-text-2">
                <div className="flex justify-between font-mono text-[11px] text-text-3">
                  <span>{String(h.filename ?? "doc")}</span>
                  <span className="text-bull">rel {String(h.relevance ?? "—")}</span>
                </div>
                <p className="mt-1 line-clamp-3">{String(h.content ?? "")}</p>
              </div>
            ))}
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-8">
            <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-[12px] text-text-2">
              <span className="size-2 animate-pulse rounded-full bg-accent" />
              <span>加载知识库…</span>
            </div>
          </div>
        ) : (docs ?? []).length === 0 ? (
          <EmptyState compact icon={<BookOpen />} title="知识库为空" description="通过「上传研报」导入 PDF 或 Markdown 文档后会显示在这里。" />
        ) : (
          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            {docs!.map((d) => (
              <div key={String(d.id)} className="flex items-center justify-between px-4 py-2.5 text-xs">
                <span className="font-medium text-text">{d.filename}</span>
                <span className="font-mono text-[11px] text-text-2">
                  {d.chunks ?? d.chunks_count ?? d.concepts ?? 0} chunks
                </span>
              </div>
            ))}
          </div>
        )}
      </VoltCard>

      <VoltCard className="space-y-4 p-5">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
          <Sparkles className="size-4 text-accent-text" />
 RAG 上下文策略合成与安全审计
        </div>
        <textarea
 rows={4}
 value={prompt}
 onChange={(e) => setPrompt(e.target.value)}
 placeholder="描述想结合知识库研报生成的交易逻辑，例如：基于 1H OB 突破与 FVG 回踩的顺势防守策略…"
 className="w-full rounded-xl border border-border bg-surface p-3.5 text-[13px] text-text focus:border-accent"
        />
        <VoltButton
 size="md"
 variant="primary"
 className="w-full"
 disabled={!prompt.trim() || generate.isPending}
 onClick={() =>
 generate.mutate(
              { prompt: prompt.trim(), risk_level: "medium", market: market === "all" ? "crypto" : market },
              {
 onSuccess: (res) => {
 setGenerated(res);
 notify("RAG 策略合成完成", "已完成安全规则扫描", "bull");
                },
 onError: (e) => notify("合成失败", e instanceof Error ? e.message : "请检查模型配置", "bear"),
              }
            )
          }
        >
          {generate.isPending ? "结合知识库生成中…" : "生成并运行安全审计"}
        </VoltButton>

        {generated && (
          <div className="space-y-2 rounded-xl border border-border bg-surface p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-text">安全扫描状态</span>
              <span
 className={cn(
                  "rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold",
 String(generated.safety_status) === "safe" || String(generated.safety_status) === "pass"
                    ? "bg-bull-soft text-bull"
                    : "bg-warn/15 text-warn"
                )}
              >
                {String(generated.safety_status ?? "CHECKED")}
              </span>
            </div>
            {generated.explanation != null && <p className="text-text-2">{String(generated.explanation)}</p>}
            <pre className="max-h-[200px] overflow-auto rounded-lg border border-border bg-card p-2.5 font-mono text-[11px] text-text">
              {String(generated.code ?? "")}
            </pre>
          </div>
        )}
      </VoltCard>
    </div>
  );
}
