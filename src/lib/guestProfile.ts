import { API_BASE_URL } from "../config";

const DEVICE_KEY = "cinema-tv-device-id";
const PROFILE_KEY = "cinema-tv-guest-profile";

export type GuestProfile = {
  id?: string;
  type?: string;
  displayName?: string;
  deviceId?: string;
  createdAt?: string;
};

function randomPart(): string {
  return String(Math.floor(Math.random() * 1e11));
}

/** Same shape as tv.movie.af: tv-{timestamp}-{random} */
export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing) return existing;
    const id = `tv-${Date.now()}-${randomPart()}`;
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return `tv-${Date.now()}-${randomPart()}`;
  }
}

export function readGuestProfile(): GuestProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as GuestProfile;
  } catch {
    return null;
  }
}

function storeGuestProfile(profile: GuestProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

/**
 * POST /api/client/profile/create-guest — fire after remote pair or modal close.
 * Idempotent; safe to call repeatedly.
 */
export async function ensureGuestProfile(): Promise<GuestProfile | null> {
  const deviceId = getOrCreateDeviceId();
  try {
    const response = await fetch(`${API_BASE_URL}/client/profile/create-guest`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ deviceId }),
      cache: "no-store",
    });
    const json = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      data?: { profile?: GuestProfile };
    };
    if (!response.ok || json.success === false) {
      const fallback: GuestProfile = {
        type: "guest",
        displayName: "حساب مهمان",
        deviceId,
      };
      storeGuestProfile(fallback);
      return fallback;
    }
    const profile: GuestProfile = {
      ...(json.data?.profile || {}),
      type: "guest",
      displayName: json.data?.profile?.displayName || "حساب مهمان",
      deviceId,
    };
    storeGuestProfile(profile);
    return profile;
  } catch {
    const fallback: GuestProfile = {
      type: "guest",
      displayName: "حساب مهمان",
      deviceId,
    };
    storeGuestProfile(fallback);
    return fallback;
  }
}
