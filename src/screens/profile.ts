import { ensureGuestProfile, readGuestProfile } from "../lib/guestProfile";
import { cssUrl, mediaUrl } from "../lib/mediaUrl";
import { listWatchHistory } from "../player/progress";
import { icons } from "../ui/icons";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function renderProfileScreen(): Promise<string> {
  const cached = readGuestProfile();
  const profile = cached || (await ensureGuestProfile());
  const name = profile?.displayName || "حساب مهمان";
  const history = listWatchHistory(8);

  const preview = history.length
    ? `<div class="profile-history-preview poster-grid catalog-poster-grid">
        ${history
          .map((item, index) => {
            const poster = mediaUrl(item.posterUrl || "");
            return `
              <button
                type="button"
                class="poster-card history-card"
                tabindex="0"
                data-tv-focusable
                data-tv-zone="rails"
                data-tv-row="profile-history"
                ${index === 0 ? "" : ""}
                data-nav="${esc(item.href)}"
                title="${esc(item.title)}"
              >
                <div class="poster-thumb"${
                  poster ? ` style="background-image:url('${cssUrl(poster)}')"` : ""
                }>
                  ${
                    poster
                      ? `<img class="poster-thumb-img" src="${esc(poster)}" alt="" loading="lazy" decoding="async" draggable="false" />`
                      : ""
                  }
                  ${
                    item.percent > 0
                      ? `<div class="history-progress" aria-hidden="true"><span style="width:${item.percent}%"></span></div>`
                      : ""
                  }
                </div>
                <div class="poster-title movie-poster-title">
                  <span class="movie-poster-title-text">${esc(item.title || "بدون عنوان")}</span>
                </div>
              </button>
            `;
          })
          .join("")}
      </div>`
    : `<div class="profile-empty"><p>تاریخچه تماشای شما خالی است.</p></div>`;

  return `
    <div class="page profile-page movie-section" data-profile-page="1">
      <header class="profile-head">
        <div class="profile-avatar" aria-hidden="true">${icons.account}</div>
        <div class="profile-head-copy">
          <h1 class="profile-name">${esc(name)}</h1>
          <button
            type="button"
            class="profile-history-btn"
            data-tv-focusable
            data-tv-zone="rails"
            data-tv-row="profile-actions"
            data-tv-autofocus="1"
            data-nav="#/history"
          >تاریخچه تماشا${history.length ? ` (${history.length})` : ""}</button>
        </div>
      </header>
      ${preview}
    </div>
  `;
}
