import { createContext, useContext, useState, type ReactNode } from "react";

interface ZenContextValue {
  zenMode: boolean;
  setZenMode: (v: boolean) => void;
  toggleZen: () => void;
}

const ZenContext = createContext<ZenContextValue>({
  zenMode: false,
  setZenMode: () => {},
  toggleZen: () => {},
});

export function ZenProvider({ children }: { children: ReactNode }) {
  const [zenMode, setZenMode] = useState(false);
  return (
    <ZenContext.Provider
      value={{
        zenMode,
        setZenMode,
        toggleZen: () => setZenMode((v) => !v),
      }}
    >
      {children}
    </ZenContext.Provider>
  );
}

export function useZenMode() {
  return useContext(ZenContext);
}
