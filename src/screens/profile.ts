import { ensureGuestProfile, readGuestProfile } from "../lib/guestProfile";
import { icons } from "../ui/icons";

export async function renderProfileScreen(): Promise<string> {
  const cached = readGuestProfile();
  const profile = cached || (await ensureGuestProfile());
  const name = profile?.displayName || "حساب مهمان";

  return `
    <div class="page profile-page movie-section" data-profile-page="1">
      <header class="profile-head">
        <div class="profile-avatar" aria-hidden="true">${icons.account}</div>
        <div class="profile-head-copy">
          <h1 class="profile-name">${name}</h1>
          <button
            type="button"
            class="profile-history-btn"
            data-tv-focusable
            data-tv-zone="rails"
            data-tv-row="profile-actions"
            data-tv-autofocus="1"
            data-nav="#/history"
          >تاریخچه تماشا</button>
        </div>
      </header>
      <div class="profile-empty">
        <p>تاریخچه تماشای شما خالی است.</p>
      </div>
    </div>
  `;
}
