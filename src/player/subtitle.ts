import { mediaUrl } from "../lib/mediaUrl";

function looksLikeSrt(body: string, src: string): boolean {
  const path = (() => {
    try {
      return new URL(src, window.location.href).pathname.toLowerCase();
    } catch {
      return src.toLowerCase();
    }
  })();
  if (/\.srt(\?|$)/i.test(path)) return true;
  const trimmed = body.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  if (trimmed.startsWith("WEBVTT")) return false;
  return /^\d+\s*\n\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/m.test(trimmed);
}

function srtToWebVtt(body: string): string {
  const normalized = body.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  const cues = normalized
    .split(/\n\n+/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split("\n");
      const timeIndex = lines.findIndex((line) => line.includes("-->"));
      if (timeIndex < 0) return null;
      const timeLine = lines[timeIndex]!.replace(/(\d),(\d)/g, "$1.$2");
      const text = lines.slice(timeIndex + 1).join("\n").trim();
      if (!text) return null;
      return `${timeLine}\n${text}`;
    })
    .filter((cue): cue is string => Boolean(cue));
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

/**
 * Resolve subtitle to a browser-playable track URL (VTT).
 * SRT is converted client-side to a blob: WebVTT URL.
 */
export async function resolveSubtitleTrackUrl(raw: string): Promise<string | null> {
  const src = mediaUrl(raw);
  if (!src) return null;

  if (/\.vtt(\?|$)/i.test(src)) return src;

  try {
    const res = await fetch(src, { credentials: "omit" });
    if (!res.ok) return src;
    const body = await res.text();
    if (!looksLikeSrt(body, src)) {
      if (body.replace(/^\s+/, "").startsWith("WEBVTT")) {
        const blob = new Blob([body], { type: "text/vtt" });
        return URL.createObjectURL(blob);
      }
      return src;
    }
    const vtt = srtToWebVtt(body);
    const blob = new Blob([vtt], { type: "text/vtt" });
    return URL.createObjectURL(blob);
  } catch {
    return src;
  }
}
