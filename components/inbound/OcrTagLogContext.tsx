"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { OcrTagLogEntry } from "@/lib/ocr-tag/pipeline-debug";
import { OcrTagLogPanel } from "./OcrTagLogPanel";

type Ctx = {
  entries: OcrTagLogEntry[];
  pushLog: (entry: OcrTagLogEntry) => void;
  clearLogs: () => void;
  openPanel: () => void;
};

const OcrTagLogContext = createContext<Ctx | null>(null);

const MAX_LOGS = 30;

export function OcrTagLogProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<OcrTagLogEntry[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);

  const pushLog = useCallback((entry: OcrTagLogEntry) => {
    setEntries((prev) => [entry, ...prev].slice(0, MAX_LOGS));
  }, []);

  const clearLogs = useCallback(() => setEntries([]), []);

  const openPanel = useCallback(() => setPanelOpen(true), []);

  const value = useMemo(
    () => ({ entries, pushLog, clearLogs, openPanel }),
    [entries, pushLog, clearLogs, openPanel]
  );

  return (
    <OcrTagLogContext.Provider value={value}>
      {children}
      <div className="fixed bottom-20 right-3 z-50 md:bottom-6 md:right-6">
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          className="rounded-full border border-orange-300 bg-white px-4 py-2 text-sm font-medium text-orange-800 shadow-lg hover:bg-[#fff3eb]"
        >
          识别日志{entries.length > 0 ? ` (${entries.length})` : ""}
        </button>
      </div>
      <OcrTagLogPanel open={panelOpen} onClose={() => setPanelOpen(false)} entries={entries} onClear={clearLogs} />
    </OcrTagLogContext.Provider>
  );
}

export function useOcrTagLog() {
  const ctx = useContext(OcrTagLogContext);
  if (!ctx) throw new Error("useOcrTagLog 须在 OcrTagLogProvider 内使用");
  return ctx;
}
