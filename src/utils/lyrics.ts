export type SyncedLyricLine = {
  timeMs: number;
  text: string;
};

export type LyricsTimeContext = {
  isPlayback: boolean;
  source: "local" | "spotify";
  positionMs: number;
  previewStart: number | null;
  actualPlaybackDurationMs: number;
  trackDurationMs: number;
  lyricsOffsetMs?: number;
};

const LRC_TIME_TAG = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const LRC_OFFSET_TAG = /\[offset:([+-]?\d+)\]/i;

const fractionToMs = (fraction = "") => {
  if (!fraction) return 0;
  if (fraction.length === 1) return Number(fraction) * 100;
  if (fraction.length === 2) return Number(fraction) * 10;
  return Number(fraction.slice(0, 3));
};

export const parseLrc = (lrc: string): SyncedLyricLine[] => {
  if (!lrc) return [];

  const offset = Number(lrc.match(LRC_OFFSET_TAG)?.[1] ?? 0);
  const lines: SyncedLyricLine[] = [];

  for (const raw of lrc.split(/\r?\n/)) {
    const tags = [...raw.matchAll(LRC_TIME_TAG)];
    if (!tags.length) continue;

    const lastTag = tags.at(-1)!;
    const text = raw.slice(lastTag.index! + lastTag[0].length).trim();
    if (!text) continue;

    for (const tag of tags) {
      const minutes = Number(tag[1]);
      const seconds = Number(tag[2]);
      const timeMs = Math.max(
        0,
        minutes * 60_000 + seconds * 1_000 + fractionToMs(tag[3]) + offset
      );
      lines.push({ timeMs, text });
    }
  }

  return lines
    .sort((a, b) => a.timeMs - b.timeMs)
    .filter(
      (line, index, all) =>
        index === 0 ||
        line.timeMs !== all[index - 1]!.timeMs ||
        line.text !== all[index - 1]!.text
    );
};

export const findLyricIndex = (
  lines: SyncedLyricLine[],
  timeMs: number
): number => {
  let low = 0;
  let high = lines.length - 1;
  let match = -1;

  while (low <= high) {
    const middle = (low + high) >> 1;
    const line = lines[middle]!;
    if (line.timeMs <= timeMs) {
      match = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return match;
};

export const resolveLyricsTime = ({
  isPlayback,
  source,
  positionMs,
  previewStart,
  actualPlaybackDurationMs,
  trackDurationMs,
  lyricsOffsetMs,
}: LyricsTimeContext): number | null => {
  if (!isPlayback) {
    return previewStart == null ? 0 : previewStart * 1_000;
  }

  if (source === "local") {
    return positionMs - (lyricsOffsetMs ?? 0);
  }

  const isFullTrack =
    actualPlaybackDurationMs > 0 &&
    Math.abs(actualPlaybackDurationMs - trackDurationMs) <= 2_500;
  if (isFullTrack) return positionMs;

  if (previewStart == null) return null;
  return previewStart * 1_000 + positionMs;
};
