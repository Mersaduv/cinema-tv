import { API_BASE_URL, REMOTE_PUBLIC_BASE } from "../config";

export function renderSettingsScreen(): string {
  return `
    <div class="page">
      <h1>تنظیمات</h1>
      <div class="panel-like">
        <div class="row"><span>API</span><span class="mono">${API_BASE_URL}</span></div>
        <div class="row"><span>Remote base</span><span class="mono">${REMOTE_PUBLIC_BASE}</span></div>
        <div class="row"><span>User-Agent</span><span class="mono">${navigator.userAgent}</span></div>
      </div>
      <div class="actions">
        <button type="button" data-tv-focusable data-nav="#/diag">صفحه Diagnostic</button>
        <button type="button" data-tv-focusable data-action="open-remote">ریموت مجازی</button>
      </div>
    </div>
  `;
}
