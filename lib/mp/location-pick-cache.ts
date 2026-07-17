import type { RawPickPayload } from "@/lib/onboarding/pick-session";

type Entry = { payload: RawPickPayload; expiresAt: number };

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, Entry>();

function prune() {
  const now = Date.now();
  for (const [id, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(id);
  }
}

export function setMpLocationPick(pickId: string, payload: RawPickPayload) {
  prune();
  cache.set(pickId, { payload, expiresAt: Date.now() + TTL_MS });
}

export function takeMpLocationPick(pickId: string): RawPickPayload | null {
  prune();
  const entry = cache.get(pickId);
  if (!entry) return null;
  cache.delete(pickId);
  if (entry.expiresAt <= Date.now()) return null;
  return entry.payload;
}
