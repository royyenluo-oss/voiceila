import { isMiniProgramWebView, redirectMiniProgram } from "@/lib/miniprogram-bridge";
import {
  MP_LOC_PICK_ID_KEY,
  persistOnboardingH5Tab,
  type RawPickPayload,
} from "@/lib/onboarding/pick-session";
import { LOC_PICKER_RETURN_KEY } from "@/lib/tencent/locpicker";

export { MP_LOC_PICK_ID_KEY };

export function canUseMiniProgramChooseLocation(): boolean {
  return isMiniProgramWebView();
}

/** 打开小程序原生 wx.chooseLocation 页 */
export function openMiniProgramChooseLocation(opts?: {
  returnPath?: string;
  h5ReturnTab?: string;
}) {
  if (typeof window === "undefined") return;

  const pickId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `mp_${Date.now()}_${Math.random().toString(36).slice(2)}`;

  try {
    sessionStorage.setItem(MP_LOC_PICK_ID_KEY, pickId);
    const returnPath = opts?.returnPath ?? window.location.pathname + window.location.search;
    sessionStorage.setItem(LOC_PICKER_RETURN_KEY, returnPath);
    if (opts?.h5ReturnTab) persistOnboardingH5Tab(opts.h5ReturnTab as "create");
  } catch {
    /* ignore */
  }

  redirectMiniProgram(
    `/pages/choose-location/choose-location?pickId=${encodeURIComponent(pickId)}`,
    "navigateTo"
  );
}

/** 轮询服务端缓存的小程序选点结果（web-view 从原生页返回后调用） */
export async function fetchMiniProgramChooseLocation(
  pickId: string,
  retries = 6
): Promise<RawPickPayload | null> {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(`/api/mp/location-pick?pickId=${encodeURIComponent(pickId)}`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = (await res.json()) as { payload?: RawPickPayload };
        return data.payload ?? null;
      }
      if (res.status !== 404) return null;
    } catch {
      if (i === retries - 1) return null;
    }
    if (i < retries - 1) {
      await new Promise((r) => setTimeout(r, 180));
    }
  }
  return null;
}
