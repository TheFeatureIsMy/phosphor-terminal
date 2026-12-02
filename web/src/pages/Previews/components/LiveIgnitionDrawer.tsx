import { X } from "lucide-react";
import CometDial from "@/components/CometDial";
import SlideCommit from "@/components/SlideCommit";
import SpringCheck from "@/components/SpringCheck";
import { READINESS_GROUPS } from "../studioData";

export function LiveIgnitionDrawer({
  open,
  onClose,
  gates,
  onToggleGate,
  onIgnite,
}: {
  open: boolean;
  onClose: () => void;
  gates: Record<string, boolean>;
  onToggleGate: (id: string, checked: boolean) => void;
  onIgnite: () => void;
}) {
  if (!open) return null;

  const allItems = READINESS_GROUPS.flatMap((g) => g.items);
  const completed = allItems.filter((it) => gates[it.id]).length;
  const score = Math.round((completed / allItems.length) * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-[680px] flex-col gap-4 overflow-y-auto border-l border-white/15 bg-[#0c0e13] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <div>
            <h2 className="text-base font-bold text-white">实盘起飞前自检与三重确认（11 项硬门禁）</h2>
            <p className="mt-0.5 text-xs text-[#949ba6]">
              取代低频独立菜单，随时从顶栏进入核验；全部通过后才解锁 Live Small 滑动点火
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-[#151923] p-1.5 text-[#949ba6] hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[220px_1fr]">
          <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#11141c] p-4">
            <CometDial
              value={score}
              min={0}
              max={100}
              unit="分"
              label="准入评分"
              accent={score === 100 ? "#14c878" : "#e5a93c"}
              ink="#eef0f3"
              size={150}
              disabled
            />
            <div className="w-full space-y-1.5 rounded-lg border border-white/[0.07] bg-[#0a0c10] p-2.5 font-mono text-[11px]">
              <div className="text-[10px] font-bold text-[#e5a93c]">环境与隔离边界</div>
              <div className="flex justify-between"><span className="text-[#949ba6]">目标级别</span><span className="text-white">LIVE_SMALL</span></div>
              <div className="flex justify-between"><span className="text-[#949ba6]">纸盘连跑</span><span className="text-[#14c878]">72.4h</span></div>
              <div className="flex justify-between"><span className="text-[#949ba6]">对账漂移</span><span className="text-[#14c878]">0 drift</span></div>
              <div className="flex justify-between"><span className="text-[#949ba6]">RLS 隔离</span><span className="text-white">42 / 47</span></div>
            </div>
            <div className="w-full space-y-1.5 rounded-lg border border-white/[0.07] bg-[#080a0e] p-2.5 font-mono text-[11px]">
              <div className="flex justify-between"><span className="text-[#949ba6]">已过门禁</span><span className="text-white">{completed} / {allItems.length}</span></div>
              <div className="flex justify-between"><span className="text-[#949ba6]">首期风控</span><span className="text-[#e5a93c]">1.2% / 笔</span></div>
              <div className="flex justify-between"><span className="text-[#949ba6]">单日熔断</span><span className="text-[#ef455a]">-3.0%</span></div>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {READINESS_GROUPS.map((grp) => (
              <div key={grp.group} className="rounded-xl border border-white/[0.08] bg-[#11141c] p-3.5">
                <div className="mb-2 text-xs font-bold text-[#e5a93c]">{grp.group}</div>
                <div className="flex flex-col gap-2">
                  {grp.items.map((it) => (
                    <div key={it.id} className="flex items-center justify-between gap-2">
                      <SpringCheck
                        label={it.label}
                        checked={gates[it.id]}
                        onChange={(chk) => onToggleGate(it.id, chk)}
                        color="#e2e8f0"
                        fillColor="#14c878"
                        checkColor="#08090c"
                        strike="none"
                        fontSize={12}
                      />
                      <span className={`shrink-0 font-mono text-[10.5px] ${gates[it.id] ? "text-[#14c878]" : "text-amber-400"}`}>
                        {gates[it.id] ? it.metric : "待修复"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#11141c] p-3.5">
          <div className="text-xs text-[#949ba6]">
            {score === 100
              ? "11 项硬门禁全部通过，可滑动确认激活小额实盘（LIVE_SMALL）。"
              : "勾选补齐剩余 2 项交易所安全配置后解锁点火滑块。"}
          </div>
          <SlideCommit
            label={score === 100 ? "右滑确认开启 Live Small" : "尚有 2 项待核验"}
            doneLabel="Live Small 已激活"
            disabled={score < 100}
            successColor="#14c878"
            trackColor="#181c26"
            handleColor="#e5a93c"
            width={255}
            onConfirm={onIgnite}
          />
        </div>
      </aside>
    </div>
  );
}
