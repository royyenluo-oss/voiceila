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
      {/* 移动端入库页顶栏已有「识别日志」，悬浮钮避开 fixed 入库底栏 + 底栏导航 */}
      <div className="ocr-tag-log-fab pointer-events-none fixed right-3 z-30 hidden md:block md:bottom-6 md:right-6">
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          className="pointer-events-auto rounded-full border border-indigo-300 bg-white px-4 py-2 text-sm font-medium text-indigo-800 shadow-lg hover:bg-[#eef2ff]"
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
