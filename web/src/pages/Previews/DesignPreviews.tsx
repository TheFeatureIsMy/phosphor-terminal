import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ReactBitsTerminalStudio } from "./ReactBitsTerminalStudio";
import { RunwayPreview } from "./RunwayPreview";
import { SplitPreview } from "./SplitPreview";
import { StackPreview } from "./StackPreview";
import "./previews.css";

const VIEWS = [
  { id: "reactbits", label: "React Bits 旗舰重构" },
  { id: "runway", label: "旧版 · 四格盘" },
  { id: "split", label: "旧版 · 卷宗" },
  { id: "stack", label: "旧版 · 全图" },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

export default function DesignPreviews() {
  const [params, setParams] = useSearchParams();
  const initial = VIEWS.some((v) => v.id === params.get("v"))
    ? (params.get("v") as ViewId)
    : "reactbits";
  const [view, setView] = useState<ViewId>(initial);

  const pick = (id: ViewId) => {
    setView(id);
    setParams({ v: id }, { replace: true });
  };

  if (view === "reactbits") {
    return (
      <div className="relative h-screen w-full overflow-hidden bg-[#06080d]">
        <ReactBitsTerminalStudio />
        <div className="fixed top-2.5 left-1/2 z-40 hidden -translate-x-1/2 items-center gap-1 rounded-full border border-white/10 bg-[#0b0e16]/85 px-2.5 py-0.5 text-[11px] text-slate-400 backdrop-blur-md 2xl:flex">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => pick(v.id)}
              className={`rounded-full px-2 py-0.5 transition ${
                view === v.id ? "bg-cyan-400/20 text-cyan-300" : "hover:text-white"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="pv-frame">
      <div className="pv-bar" role="tablist" aria-label="设计预览">
        <span>对比切换：</span>
        {VIEWS.map((v) => (
          <button key={v.id} aria-pressed={view === v.id} onClick={() => pick(v.id)}>
            {v.label}
          </button>
        ))}
      </div>
      <div className="pv-stage">
        {view === "runway" && <RunwayPreview />}
        {view === "split" && <SplitPreview />}
        {view === "stack" && <StackPreview />}
      </div>
    </div>
  );
}
