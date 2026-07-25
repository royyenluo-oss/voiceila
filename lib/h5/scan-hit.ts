export type ScanHitState = {
  last: string;
  count: number;
};

export function initialScanHitState(): ScanHitState {
  return { last: "", count: 0 };
}

/** 连续命中同一码达到 need 次才接受，避免闪帧误读 */
export function noteScanHit(state: ScanHitState, raw: string, need = 2): { state: ScanHitState; accepted: boolean } {
  const code = raw.trim();
  if (!code) return { state, accepted: false };
  if (code === state.last) {
    const count = state.count + 1;
    const next = { last: code, count };
    return { state: next, accepted: count >= need };
  }
  return { state: { last: code, count: 1 }, accepted: need <= 1 };
}
