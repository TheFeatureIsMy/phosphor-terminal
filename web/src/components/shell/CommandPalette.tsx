import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import AnimatedContent from "@/components/AnimatedContent";
import BorderGlow from "@/components/BorderGlow";
import { ALL_ROUTES } from "@/lib/nav";

/** ⌘K 命令面板(cmdk + BorderGlow) — 全局快速跳转 */
export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onClose();
      }
      if (e.key === "Escape" && open) {
        onClose();
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[16vh] backdrop-blur-md"
      onClick={onClose}
    >
      <div className="w-full max-w-[560px]" onClick={(e) => e.stopPropagation()}>
        <AnimatedContent trigger="mount" distance={8} duration={0.18} blur={0}>
          <BorderGlow glowColor="40 76 57" backgroundColor="#0d1017" borderRadius={16}>
            <div className="obsidian-hairline overflow-hidden rounded-[16px] bg-[#0d1017]/95 shadow-modal">
              <Command label="全局命令面板">
                <div className="relative flex items-center gap-3 border-b border-white/[0.08] px-4">
                  <span className="font-mono text-[15px] font-bold text-[#e5a93c]">❯</span>
                  <Command.Input
                    autoFocus
                    placeholder="跳转页面 / 搜索功能模块…"
                    className="h-12 w-full bg-transparent font-mono text-[14px] tracking-wide text-text outline-none placeholder:text-text-3"
                  />
                  <kbd className="rounded-md border border-white/10 bg-[#141821] px-1.5 py-0.5 font-mono text-[10px] text-[#949ba6]">
                    ⌘K
                  </kbd>
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#e5a93c] to-transparent opacity-70" />
                </div>
                <Command.List className="max-h-[340px] overflow-y-auto p-2">
                  <Command.Empty className="py-8 text-center text-[13px] text-text-3">
                    无匹配结果
                  </Command.Empty>
                  <Command.Group
                    heading="导航路由"
                    className="px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#6b7280]"
                  >
                    {ALL_ROUTES.map((route) => (
                      <Command.Item
                        key={route.id}
                        value={`${route.label} ${route.id} ${route.path}`}
                        onSelect={() => {
                          navigate(route.path);
                          onClose();
                        }}
                        className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13.5px] text-[#cbd5e1] aria-selected:bg-[#e5a93c] aria-selected:font-semibold aria-selected:text-[#08090c]"
                      >
                        <route.icon className="size-4 shrink-0" />
                        <span>{route.label}</span>
                        <span className="ml-2 font-mono text-[10.5px] opacity-55">{route.path}</span>
                        {route.shortcut && (
                          <span className="ml-auto font-mono text-[10px] opacity-60">
                            ⌘{route.shortcut}
                          </span>
                        )}
                      </Command.Item>
                    ))}
                  </Command.Group>
                </Command.List>
              </Command>
            </div>
          </BorderGlow>
        </AnimatedContent>
      </div>
    </div>
  );
}
