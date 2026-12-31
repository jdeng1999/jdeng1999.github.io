import test from "node:test";
import assert from "node:assert/strict";
import {
  findLyricIndex,
  parseLrc,
  resolveLyricsTime,
} from "../src/utils/lyrics.ts";

test("parseLrc reads multiple timestamps, fractions, and offsets", () => {
  const lines = parseLrc(
    [
      "[ar:Example]",
      "[offset:-120]",
      "[00:01.20][00:31.200] First line",
      "[00:02.3] Second line",
      "[00:03] Third line",
      "[00:04.00]",
    ].join("\n")
  );

  assert.deepEqual(lines, [
    { timeMs: 1_080, text: "First line" },
    { timeMs: 2_180, text: "Second line" },
    { timeMs: 2_880, text: "Third line" },
    { timeMs: 31_080, text: "First line" },
  ]);
});

test("findLyricIndex selects the latest line at or before the position", () => {
  const lines = [
    { timeMs: 1_000, text: "one" },
    { timeMs: 2_000, text: "two" },
    { timeMs: 4_000, text: "three" },
  ];

  assert.equal(findLyricIndex(lines, 500), -1);
  assert.equal(findLyricIndex(lines, 1_000), 0);
  assert.equal(findLyricIndex(lines, 3_999), 1);
  assert.equal(findLyricIndex(lines, 10_000), 2);
});

test("resolveLyricsTime maps previews, full tracks, and unavailable offsets", () => {
  assert.equal(
    resolveLyricsTime({
      isPlayback: true,
      source: "spotify",
      positionMs: 4_000,
      previewStart: 100,
      actualPlaybackDurationMs: 30_000,
      trackDurationMs: 277_000,
    }),
    104_000
  );

  assert.equal(
    resolveLyricsTime({
      isPlayback: true,
      source: "spotify",
      positionMs: 4_000,
      previewStart: 100,
      actualPlaybackDurationMs: 277_000,
      trackDurationMs: 277_000,
    }),
    4_000
  );

  assert.equal(
    resolveLyricsTime({
      isPlayback: true,
      source: "local",
      positionMs: 4_000,
      previewStart: null,
      actualPlaybackDurationMs: 277_000,
      trackDurationMs: 277_000,
    }),
    4_000
  );

  assert.equal(
    resolveLyricsTime({
      isPlayback: true,
      source: "spotify",
      positionMs: 4_000,
      previewStart: null,
      actualPlaybackDurationMs: 19_000,
      trackDurationMs: 277_000,
    }),
    null
  );

  assert.equal(
    resolveLyricsTime({
      isPlayback: false,
      source: "spotify",
      positionMs: 4_000,
      previewStart: 100,
      actualPlaybackDurationMs: 0,
      trackDurationMs: 277_000,
    }),
    100_000
  );
});

test("resolveLyricsTime applies verified local master offsets", () => {
  assert.equal(
    resolveLyricsTime({
      isPlayback: true,
      source: "local",
      positionMs: 25_190,
      previewStart: null,
      actualPlaybackDurationMs: 222_842,
      trackDurationMs: 222_000,
      lyricsOffsetMs: -700,
    }),
    25_890
  );

  assert.equal(
    resolveLyricsTime({
      isPlayback: true,
      source: "local",
      positionMs: 23_600,
      previewStart: null,
      actualPlaybackDurationMs: 310_009,
      trackDurationMs: 307_000,
      lyricsOffsetMs: 1_500,
    }),
    22_100
  );
});
