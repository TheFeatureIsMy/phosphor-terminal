import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import SwipeToast from "@/components/SwipeToast";

export type ToastTone = "amber" | "bull" | "bear";

interface ToastEntry {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  notify: (title: string, description?: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue>({
  notify: () => {},
});

const TONE_ACCENT: Record<ToastTone, { fuse: string; icon: ReactNode }> = {
  amber: {
    fuse: "#e5a93c",
    icon: <Info className="size-4 text-[#e5a93c]" />,
  },
  bull: {
    fuse: "#14c878",
    icon: <CheckCircle2 className="size-4 text-[#14c878]" />,
  },
  bear: {
    fuse: "#ef455a",
    icon: <AlertTriangle className="size-4 text-[#ef455a]" />,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastEntry[]>([]);

  const notify = useCallback((title: string, description?: string, tone: ToastTone = "amber") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setItems((prev) => [...prev.slice(-2), { id, title, description, tone }]);
  }, []);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div className="pointer-events-none fixed bottom-24 right-6 z-50 flex flex-col gap-2">
        {items.map((it) => {
          const spec = TONE_ACCENT[it.tone];
          return (
            <div key={it.id} className="pointer-events-auto">
              <SwipeToast
                title={it.title}
                description={it.description}
                icon={spec.icon}
                background="#11151e"
                color="#eef0f3"
                fuseColor={spec.fuse}
                width={340}
                radius={12}
                duration={3600}
                fuse="bottom"
                inline
                onClose={() => dismiss(it.id)}
              />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
