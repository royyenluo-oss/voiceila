import { fetchMiniProgramChooseLocation } from "@/lib/miniprogram/choose-location";
import { enrichPickedLocation } from "@/lib/onboarding/location-fill";
import { parseMpLocQueryParam } from "@/lib/onboarding/mp-loc-query";
import type { PickedLocation } from "@/lib/onboarding/picked-location";
import { LOC_PICKER_RESULT_KEY } from "@/lib/tencent/locpicker";

/** H5 双 Tab 页：从「创建我的店铺」去选点后，返回时恢复该 Tab */
export const ONBOARDING_H5_TAB_KEY = "voiceila_onboarding_h5_tab";
export const ONBOARDING_H5_TAB_CREATE = "create";

/** 小程序 wx.chooseLocation 进行中的 pickId */
export const MP_LOC_PICK_ID_KEY = "voiceila_mp_loc_pick_id";

export type RawPickPayload = {
  poiName: string;
  address: string;
  latitude: number;
  longitude: number;
  province?: string;
  city?: string;
  district?: string;
};

export function persistOnboardingH5Tab(tab: typeof ONBOARDING_H5_TAB_CREATE) {
  try {
    sessionStorage.setItem(ONBOARDING_H5_TAB_KEY, tab);
  } catch {
    /* ignore */
  }
}

export function readOnboardingH5Tab(): string | null {
  try {
    return sessionStorage.getItem(ONBOARDING_H5_TAB_KEY);
  } catch {
    return null;
  }
}

export function clearOnboardingH5Tab() {
  try {
    sessionStorage.removeItem(ONBOARDING_H5_TAB_KEY);
  } catch {
    /* ignore */
  }
}

export function readRawPickPayload(): RawPickPayload | null {
  try {
    const raw = sessionStorage.getItem(LOC_PICKER_RESULT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as RawPickPayload;
  } catch {
    return null;
  }
}

export function clearRawPickPayload() {
  try {
    sessionStorage.removeItem(LOC_PICKER_RESULT_KEY);
  } catch {
    /* ignore */
  }
}

/** 读取并清除选点缓存，逆地址解析为结构化省市区 */
export async function consumeOnboardingPickResult(): Promise<{
  location: PickedLocation;
  detail: string;
} | null> {
  const payload = readRawPickPayload();
  if (!payload) return null;
  clearRawPickPayload();

  const location = await enrichPickedLocation(payload);
  const detail =
    location.detail?.trim() || payload.poiName?.trim() || payload.address?.trim() || "";
  return { location, detail };
}

let consumeAllInFlight: Promise<{
  location: PickedLocation;
  detail: string;
} | null> | null = null;

let recentConsumed: {
  location: PickedLocation;
  detail: string;
  at: number;
} | null = null;

const RECENT_CONSUME_MS = 4000;

/** 统一消费选点：URL mp_loc 兜底 → 服务端 pick 缓存 → sessionStorage */
export async function consumeAllLocationPicks(): Promise<{
  location: PickedLocation;
  detail: string;
} | null> {
  if (recentConsumed && Date.now() - recentConsumed.at < RECENT_CONSUME_MS) {
    return {
      location: recentConsumed.location,
      detail: recentConsumed.detail,
    };
  }

  if (consumeAllInFlight) return consumeAllInFlight;

  consumeAllInFlight = (async () => {
    try {
      const fromUrl = takeMpLocFromUrl();
      if (fromUrl) {
        clearMpPickId();
        const location = await enrichPickedLocation(fromUrl);
        const detail =
          location.detail?.trim() || fromUrl.poiName?.trim() || fromUrl.address?.trim() || "";
        const result = { location, detail };
        recentConsumed = { ...result, at: Date.now() };
        return result;
      }

      const mpPickId = readMpPickId();
      if (mpPickId) {
        const raw = await fetchMiniProgramChooseLocation(mpPickId);
        if (raw) {
          clearMpPickId();
          const location = await enrichPickedLocation(raw);
          const detail =
            location.detail?.trim() || raw.poiName?.trim() || raw.address?.trim() || "";
          const result = { location, detail };
          recentConsumed = { ...result, at: Date.now() };
          return result;
        }
      }

      const sessionResult = await consumeOnboardingPickResult();
      if (sessionResult) {
        recentConsumed = { ...sessionResult, at: Date.now() };
      }
      return sessionResult;
    } finally {
      consumeAllInFlight = null;
    }
  })();

  return consumeAllInFlight;
}

/** 小程序原生页通过改写 web-view url 带回的 ?mp_loc= JSON */
function takeMpLocFromUrl(): RawPickPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const u = new URL(window.location.href);
    const parsed = parseMpLocQueryParam(u.searchParams.get("mp_loc"));
    if (!parsed) return null;

    u.searchParams.delete("mp_loc");
    u.searchParams.delete("mp_loc_posted");
    window.history.replaceState({}, "", `${u.pathname}${u.search}${u.hash}`);
    return parsed;
  } catch {
    return null;
  }
}

function readMpPickId(): string | null {
  try {
    return sessionStorage.getItem(MP_LOC_PICK_ID_KEY);
  } catch {
    return null;
  }
}

function clearMpPickId() {
  try {
    sessionStorage.removeItem(MP_LOC_PICK_ID_KEY);
  } catch {
    /* ignore */
  }
}
