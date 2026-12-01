/** Recently played / watch history — TV empty state until progress sync lands. */
export function renderHistoryScreen(): string {
  return `
    <div class="page history-page movie-section" data-history-page="1">
      <div class="catalog-toolbar">
        <h1 class="catalog-title">پخش شده</h1>
      </div>
      <div class="profile-empty">
        <p>هنوز چیزی پخش نکرده‌اید.</p>
        <button
          type="button"
          class="btn primary"
          data-tv-focusable
          data-tv-zone="rails"
          data-tv-row="history-actions"
          data-tv-autofocus="1"
          data-nav="#/home"
        >رفتن به خانه</button>
      </div>
    </div>
  `;
}
