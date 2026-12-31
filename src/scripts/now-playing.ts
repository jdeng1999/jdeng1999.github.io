import { soundGain } from "@/scripts/sound";
import { gsap } from "gsap";
import {
  findLyricIndex,
  parseLrc,
  resolveLyricsTime,
  type SyncedLyricLine,
} from "@/utils/lyrics";

type MusicTrack = {
  title: string;
  artist: string;
  album: string;
  cover: string;
  url: string;
  src: string;
  isLocal: boolean;
  spotifyUri: string;
  duration: number;
  lyricsId: number | null;
  lyricsOffsetMs: number;
  previewStart: number | null;
};

type MusicLabels = {
  eyebrow: string;
  lyricsLoading: string;
  lyricsUnavailable: string;
  lyricsPreviewUnavailable: string;
  lyricsSource: string;
  open: string;
  play: string;
  pause: string;
  restart: string;
  seek: string;
  preview: string;
  previous: string;
  next: string;
  mode: string;
  order: string;
  repeat: string;
  shuffle: string;
};

type MusicPayload = {
  tracks: MusicTrack[];
  audioFallbackOrigin?: string;
  labels: MusicLabels;
};

type LyricsRecord = {
  id: number;
  lines: SyncedLyricLine[];
};

type LyricsStatus = "idle" | "loading" | "ready" | "unavailable";

const LYRICS_CLIENT = "J.Deng Blog/1.0 (https://jdeng1999.github.io/)";
const LYRICS_CACHE_PREFIX = "jdeng:lyrics:lrclib:v1:";
const LYRICS_FETCH_DELAY_MS = 280;

type SpotifyPlaybackData = {
  isPaused: boolean;
  isBuffering: boolean;
  duration: number;
  position: number;
};

type SpotifyEmbedController = {
  play: () => void;
  pause: () => void;
  resume: () => void;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  addListener: (
    event: string,
    callback: (event: { data: SpotifyPlaybackData }) => void
  ) => void;
  destroy: () => void;
  loadUri?: (uri: string) => void;
};

type SpotifyIframeApi = {
  createController: (
    element: HTMLElement,
    options: {
      uri: string;
      width?: string | number;
      height?: string | number;
    },
    callback: (controller: SpotifyEmbedController) => void
  ) => void;
};

type SpotifyWindow = Window & {
  SpotifyIframeApi?: SpotifyIframeApi;
  onSpotifyIframeApiReady?: (api: SpotifyIframeApi) => void;
};

type MusicState = {
  index: number;
  count: number;
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  current: number;
  duration: number;
  source: "local" | "spotify";
  isPreview: boolean;
  isLocal: boolean;
  lyrics: string[];
};

type BlogMusicApi = {
  tracks: {
    title: string;
    artist: string;
    album: string;
    duration: number;
    lyrics: string[];
    isLocal: boolean;
  }[];
  getState: () => MusicState;
  play: (index?: number) => void;
  pause: () => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
};

declare global {
  interface Window {
    __blogMusic?: BlogMusicApi;
  }
}

let spotifyApi: SpotifyIframeApi | null = null;
let apiPromise: Promise<SpotifyIframeApi> | null = null;
let mediaKeysCleanup: AbortController | null = null;

const MUSIC_STATE_KEY = "jdeng:music-state";

const localeOfPath = (pathname: string) =>
  pathname === "/zh" || pathname.startsWith("/zh/") ? "zh" : "en";

type PlayMode = "order" | "repeat" | "shuffle";
type StoredMusicState = {
  trackIndex: number;
  position: number;
  playing: boolean;
  mode: PlayMode;
  browseIndex: number;
  source: "local" | "spotify";
};
type GlobalMusicPlayer = {
  audio: HTMLAudioElement;
  trackIndex: number;
  positionMs: number;
  playing: boolean;
  mode: PlayMode;
  browseIndex: number;
  source: "local" | "spotify";
  started: boolean;
  listeners: AbortController | null;
  lifecycle: AbortController | null;
  spotifyController: SpotifyEmbedController | null;
  spotifyUri: string;
  spotifyDuration: number;
  spotifyUpdate: ((playback: SpotifyPlaybackData) => void) | null;
};

const getGlobalMusicPlayer = (): GlobalMusicPlayer => {
  const holder = window as Window & {
    __devosferaMusicPlayer?: GlobalMusicPlayer;
  };
  if (!holder.__devosferaMusicPlayer) {
    const audio = new Audio();
    audio.preload = "auto";
    holder.__devosferaMusicPlayer = {
      audio,
      trackIndex: 0,
      positionMs: 0,
      playing: false,
      mode: "order",
      browseIndex: 0,
      source: "local",
      started: false,
      listeners: null,
      lifecycle: null,
      spotifyController: null,
      spotifyUri: "",
      spotifyDuration: 0,
      spotifyUpdate: null,
    };
  }
  return holder.__devosferaMusicPlayer;
};

// The Spotify iframe lives outside <body> so ClientRouter swaps can never
// detach it. Moving or recreating the iframe would interrupt playback.
const getSpotifyEngine = (): HTMLElement => {
  let engine = document.getElementById("devosfera-spotify-engine");
  if (!engine) {
    engine = document.createElement("div");
    engine.id = "devosfera-spotify-engine";
    engine.setAttribute("aria-hidden", "true");
    engine.style.cssText =
      "position:fixed;left:0;bottom:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;clip-path:inset(50%);";
    document.documentElement.appendChild(engine);
  }
  return engine;
};

let gearAudioContext: AudioContext | null = null;
let gearNoiseBuffer: AudioBuffer | null = null;
let gearLastPlayedAt = 0;

// A short metallic double ratchet: two closely spaced mechanical clicks
// built from inharmonic bar partials, a narrow high-frequency ring and a
// filtered noise transient. Synthesised locally, no audio asset is loaded.
const playGearSwitch = () => {
  try {
    const volume = soundGain();
    if (volume <= 0) return;
    const nowMs = performance.now();
    if (nowMs - gearLastPlayedAt < 40) return;
    gearLastPlayedAt = nowMs;

    const AudioCtor =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtor) return;
    gearAudioContext ??= new AudioCtor();
    if (gearAudioContext.state === "suspended") {
      void gearAudioContext.resume();
    }

    const ctx = gearAudioContext;
    const now = ctx.currentTime;

    if (!gearNoiseBuffer) {
      const length = Math.ceil(ctx.sampleRate * 0.14);
      gearNoiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = gearNoiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
    }

    const playClick = (offset: number, levelScale: number) => {
      const start = now + 0.012 + offset;
      const master = ctx.createGain();
      master.gain.value = 1.8 * levelScale * volume;
      master.connect(ctx.destination);

      const transient = ctx.createBufferSource();
      transient.buffer = gearNoiseBuffer;
      const transientHighPass = ctx.createBiquadFilter();
      transientHighPass.type = "highpass";
      transientHighPass.frequency.value = 1700;
      transientHighPass.Q.value = 0.7;
      const transientPresence = ctx.createBiquadFilter();
      transientPresence.type = "peaking";
      transientPresence.frequency.value = 3600;
      transientPresence.Q.value = 1.1;
      transientPresence.gain.value = 7;
      const transientGain = ctx.createGain();
      transientGain.gain.setValueAtTime(0.024, start);
      transientGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.02);
      transient.connect(transientHighPass);
      transientHighPass.connect(transientPresence);
      transientPresence.connect(transientGain);
      transientGain.connect(master);
      transient.start(start);
      transient.stop(start + 0.03);

      const ring = ctx.createBufferSource();
      ring.buffer = gearNoiseBuffer;
      const ringFilter = ctx.createBiquadFilter();
      ringFilter.type = "bandpass";
      ringFilter.frequency.value = 4600;
      ringFilter.Q.value = 12;
      const ringGain = ctx.createGain();
      ringGain.gain.setValueAtTime(0.0001, start);
      ringGain.gain.exponentialRampToValueAtTime(0.008, start + 0.004);
      ringGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.065);
      ring.connect(ringFilter);
      ringFilter.connect(ringGain);
      ringGain.connect(master);
      ring.start(start);
      ring.stop(start + 0.075);

      const base = 410;
      const partials: Array<[number, number, number]> = [
        [0.5, 0.008, 0.06],
        [1, 0.016, 0.115],
        [2.756, 0.009, 0.08],
        [5.404, 0.006, 0.06],
        [8.933, 0.0035, 0.045],
      ];
      partials.forEach(([ratio, level, decay]) => {
        const oscillator = ctx.createOscillator();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(
          base * ratio * (1 + (Math.random() - 0.5) * 0.006),
          start
        );
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(level, start + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
        oscillator.connect(gain);
        gain.connect(master);
        oscillator.start(start);
        oscillator.stop(start + decay + 0.02);
      });

      window.setTimeout(() => master.disconnect(), 400);
    };

    playClick(0, 1);
    playClick(0.038, 0.58);
  } catch {
    /* audio is best-effort */
  }
};

const readStoredMusicState = (): StoredMusicState | null => {
  try {
    const raw = sessionStorage.getItem(MUSIC_STATE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredMusicState>;
    if (
      typeof value.trackIndex !== "number" ||
      typeof value.position !== "number" ||
      typeof value.playing !== "boolean" ||
      typeof value.browseIndex !== "number" ||
      (value.source !== "local" && value.source !== "spotify")
    ) {
      return null;
    }
    const mode: PlayMode =
      value.mode === "repeat" || value.mode === "shuffle"
        ? value.mode
        : "order";
    return {
      trackIndex: value.trackIndex,
      position: value.position,
      playing: value.playing,
      mode,
      browseIndex: value.browseIndex,
      source: value.source,
    };
  } catch {
    return null;
  }
};

const loadSpotifyApi = (): Promise<SpotifyIframeApi> => {
  if (spotifyApi) return Promise.resolve(spotifyApi);
  if (apiPromise) return apiPromise;

  const w = window as SpotifyWindow;
  if (w.SpotifyIframeApi) {
    spotifyApi = w.SpotifyIframeApi;
    return Promise.resolve(spotifyApi);
  }

  apiPromise = new Promise<SpotifyIframeApi>((resolve, reject) => {
    const timeout = window.setTimeout(
      () => reject(new Error("Spotify embed API timed out")),
      12000
    );

    w.onSpotifyIframeApiReady = (embedApi: SpotifyIframeApi) => {
      window.clearTimeout(timeout);
      spotifyApi = embedApi;
      resolve(embedApi);
    };

    let script = document.getElementById(
      "spotify-iframe-api"
    ) as HTMLScriptElement | null;

    if (!script) {
      script = document.createElement("script");
      script.id = "spotify-iframe-api";
      script.src = "https://open.spotify.com/embed/iframe-api/v1";
      script.async = true;
      script.addEventListener("error", () => {
        window.clearTimeout(timeout);
        reject(new Error("Spotify embed API failed to load"));
      });
      document.head.appendChild(script);
    }
  });

  apiPromise.catch(() => {
    apiPromise = null;
  });

  return apiPromise;
};

const readData = (): MusicPayload | null => {
  const el = document.querySelector<HTMLScriptElement>("[data-np-data]");
  if (!el?.textContent) return null;

  try {
    return JSON.parse(el.textContent) as MusicPayload;
  } catch {
    return null;
  }
};

const formatTime = (ms: number) => {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const initNowPlaying = () => {
  const root = document.querySelector<HTMLElement>("[data-np]");
  if (!root || root.dataset.npReady === "true") return;

  const data = readData();
  if (!data?.tracks.length) return;

  // Validate the markup before touching any shared state: a half-rendered
  // card should not mark the component ready or abort the previous player.
  const stack = root.querySelector<HTMLElement>("[data-np-stack]");
  const stage = root.querySelector<HTMLElement>("[data-np-stage]");
  const serverCard = root.querySelector<HTMLElement>("[data-np-card]");
  const embedHost = root.querySelector<HTMLElement>("[data-np-embed]");
  if (!stack || !stage || !serverCard || !embedHost) return;

  const globalPlayer = getGlobalMusicPlayer();
  const liveState = globalPlayer.started;
  const storedState = liveState ? null : readStoredMusicState();

  globalPlayer.listeners?.abort();
  const audioListeners = new AbortController();
  globalPlayer.listeners = audioListeners;

  root.dataset.npReady = "true";

  globalPlayer.lifecycle?.abort();
  const lifecycle = new AbortController();
  globalPlayer.lifecycle = lifecycle;

  let labels = data.labels;
  const tracks = data.tracks;
  const visibleCount = Math.min(tracks.length, 4);
  let expandedDialog: HTMLDialogElement | null = null;
  // Front, then the next three tracks stacked above it. Keeping the window
  // aligned with the expanded carousel makes every card keep the same
  // above/below relation in both states.
  const deckSlotOffsets = [0, 1, 2, 3];

  root.querySelector<HTMLAudioElement>("[data-np-audio]")?.remove();

  let audio = globalPlayer.audio;
  let wireLocalAudio: (element: HTMLAudioElement) => void = () => {};

  // One full card per track. Cloning the server card keeps the complete
  // markup in a single place while giving the deck four independent layers.
  const deckCards: HTMLElement[] = [serverCard];
  for (let i = 1; i < visibleCount; i++) {
    const clone = serverCard.cloneNode(true) as HTMLElement;
    clone.classList.add("np-clone");
    clone.removeAttribute("data-np-card");
    clone.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
    stage.appendChild(clone);
    deckCards.push(clone);
  }

  let activeCard = deckCards[0]!;
  const initialTrackIndex = Math.min(
    Math.max(
      (liveState ? globalPlayer.trackIndex : storedState?.trackIndex) ?? 0,
      0
    ),
    tracks.length - 1
  );
  const initialBrowseIndex = Math.min(
    Math.max(
      (liveState ? globalPlayer.browseIndex : storedState?.browseIndex) ?? 0,
      0
    ),
    tracks.length - 1
  );
  let index = initialBrowseIndex;
  let playbackIndex = initialTrackIndex;

  const getBody = (card: HTMLElement) =>
    card.querySelector<HTMLElement>("[data-np-body]");

  const setText = (card: HTMLElement, selector: string, value: string) => {
    const node = card.querySelector<HTMLElement>(selector);
    if (node) node.textContent = value;
  };

  const applyCardContent = (
    card: HTMLElement,
    track: MusicTrack,
    trackIndex: number
  ) => {
    card.dataset.npTrackIndex = String(trackIndex);

    const coverEl = card.querySelector<HTMLImageElement>("[data-np-cover]");
    if (coverEl && coverEl.getAttribute("src") !== track.cover) {
      coverEl.src = track.cover;
    }
    setText(card, "[data-np-title]", track.title);
    setText(card, "[data-np-hover-title]", track.title);
    setText(card, "[data-np-artist]", track.artist);
    setText(card, "[data-np-album]", track.album);
    setText(
      card,
      "[data-np-count]",
      `${String(trackIndex + 1).padStart(2, "0")} / ${String(
        tracks.length
      ).padStart(2, "0")}`
    );
    setText(card, "[data-np-total]", formatTime(track.duration * 1000));

    const link = card.querySelector<HTMLAnchorElement>("[data-np-link]");
    if (link) link.href = track.url;
  };

  deckCards.forEach((card, slot) => {
    const offset = deckSlotOffsets[slot] ?? 0;
    const trackIndex =
      (((index + offset) % tracks.length) + tracks.length) % tracks.length;
    applyCardContent(card, tracks[trackIndex]!, trackIndex);
  });

  const setActiveCard = (card: HTMLElement) => {
    activeCard = card;
    index = Number(card.dataset.npTrackIndex) || 0;

    deckCards.forEach(other => {
      const body = getBody(other);
      if (!body) return;
      const isActive = other === activeCard;
      other.classList.toggle("np-active", isActive);
      body.toggleAttribute("inert", !isActive);
      if (isActive) body.removeAttribute("aria-hidden");
      else body.setAttribute("aria-hidden", "true");
    });
  };

  const frontDeckCard = () =>
    deckCards.find(card => card.dataset.npRole === "0") ?? deckCards[0]!;

  let source: "local" | "spotify" = "local";
  let isPlaying = false;
  let isDragging = false;
  let seekPointerId = -1;
  let pendingSeekMs: number | null = null;
  let pendingSeekRatio: number | null = null;
  let positionMs = 0;
  let durationMs = tracks[initialTrackIndex]!.duration * 1000;
  let actualPlaybackDurationMs = 0;
  let requestedPlay = false;
  let connecting = false;
  let pendingSpotify: {
    track: MusicTrack;
    autoplay: boolean;
    startAtSeconds: number;
  } | null = null;
  let spotifySeekToken = 0;
  let localPlayToken = 0;
  let progressFrame = 0;
  let lastProgressPaintAt = 0;
  let spotifyController: SpotifyEmbedController | null =
    globalPlayer.spotifyController;
  let spotifyUri = globalPlayer.spotifyUri;
  let localFailed = false;
  let endedHandled = false;
  let spotifyAdvanceGuardUntil = 0;
  let playMode: PlayMode = "order";
  let restorePositionMs = 0;
  let restoreWantsPlayback = false;
  let restorePending = Boolean(storedState);

  if (liveState) {
    source = globalPlayer.source;
    playMode = globalPlayer.mode;
    if (source === "local") {
      positionMs = Number.isFinite(audio.currentTime)
        ? audio.currentTime * 1000
        : globalPlayer.positionMs;
      durationMs =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration * 1000
          : tracks[initialTrackIndex]!.duration * 1000;
      actualPlaybackDurationMs = durationMs;
      isPlaying = !audio.paused;
    } else {
      positionMs = globalPlayer.positionMs;
      isPlaying = globalPlayer.playing;
      if (globalPlayer.spotifyDuration > 0) {
        durationMs = globalPlayer.spotifyDuration;
        actualPlaybackDurationMs = globalPlayer.spotifyDuration;
      }
    }
  } else if (storedState) {
    source = tracks[initialTrackIndex]?.isLocal ? "local" : storedState.source;
    playMode = storedState.mode;
    positionMs = storedState.position * 1000;
    restorePositionMs = positionMs;
    restoreWantsPlayback = storedState.playing;
    isPlaying = false;
  }

  // Keep the next likely local track warm so the first tap does not have to
  // wait for a fresh HTTP range request and media decode.
  let preloadAudio: HTMLAudioElement | null = null;
  let preloadSrc = "";
  let preloadTimer = 0;

  const stopLocalPreload = () => {
    if (preloadTimer) {
      window.clearTimeout(preloadTimer);
      preloadTimer = 0;
    }
    if (preloadAudio) {
      const loader = preloadAudio;
      preloadAudio = null;
      loader.pause();
      loader.removeAttribute("src");
      loader.load();
    }
    preloadSrc = "";
  };

  const localPreloadTarget = (): number | null => {
    if (source !== "local") return null;
    if (index !== playbackIndex) {
      return tracks[index]?.isLocal ? index : null;
    }
    if (isPlaying && playMode === "order") {
      const next = playbackIndex + 1;
      return next < tracks.length && tracks[next]?.isLocal ? next : null;
    }
    return null;
  };

  const syncLocalPreload = (delay = 180) => {
    if (preloadTimer) {
      window.clearTimeout(preloadTimer);
      preloadTimer = 0;
    }

    const resolveSrc = () => {
      const targetIndex = localPreloadTarget();
      return targetIndex === null ? "" : (tracks[targetIndex]?.src ?? "");
    };
    const targetSrc = resolveSrc();

    if (!targetSrc) {
      stopLocalPreload();
      return;
    }
    if (targetSrc === preloadSrc) return;

    const load = () => {
      preloadTimer = 0;
      const nextSrc = resolveSrc();
      if (!nextSrc) {
        stopLocalPreload();
        return;
      }
      if (nextSrc === preloadSrc) return;

      if (preloadAudio) {
        preloadAudio.pause();
        preloadAudio.removeAttribute("src");
        preloadAudio.load();
      }

      const loader = new Audio();
      loader.preload = "auto";
      loader.muted = true;
      loader.src = nextSrc;
      preloadAudio = loader;
      preloadSrc = nextSrc;
      wireLocalAudio(loader);
      loader.load();
    };

    if (delay > 0) {
      preloadTimer = window.setTimeout(load, delay);
    } else {
      load();
    }
  };

  const cardTrackIndex = (card: HTMLElement) =>
    Number(card.dataset.npTrackIndex) || 0;

  const lyricsCache = new Map<number, LyricsRecord | null>();
  const lyricsStatus = new Map<number, LyricsStatus>();
  const lyricsRequests = new Map<number, Promise<LyricsRecord | null>>();
  let lyricsPrefetchStarted = false;

  const readCachedLyrics = (trackIndex: number): LyricsRecord | null => {
    const track = tracks[trackIndex];
    if (!track?.lyricsId) return null;

    try {
      const raw = sessionStorage.getItem(
        `${LYRICS_CACHE_PREFIX}${track.lyricsId}`
      );
      if (!raw) return null;
      const cached = JSON.parse(raw) as Partial<LyricsRecord>;
      if (cached.id !== track.lyricsId || !Array.isArray(cached.lines)) {
        return null;
      }
      const lines = cached.lines.filter(
        line =>
          Number.isFinite(line?.timeMs) &&
          typeof line?.text === "string" &&
          line.text.trim().length > 0
      );
      return lines.length ? { id: track.lyricsId, lines } : null;
    } catch {
      return null;
    }
  };

  const cacheLyrics = (trackIndex: number, record: LyricsRecord) => {
    lyricsCache.set(trackIndex, record);
    lyricsStatus.set(trackIndex, "ready");
    try {
      sessionStorage.setItem(
        `${LYRICS_CACHE_PREFIX}${record.id}`,
        JSON.stringify(record)
      );
    } catch {
      /* storage can be unavailable */
    }
  };

  const fetchLyricsRecord = async (track: MusicTrack) => {
    if (!track.lyricsId) throw new Error("No lyrics source configured");

    const response = await fetch(
      `https://lrclib.net/api/get/${track.lyricsId}`,
      {
        headers: {
          Accept: "application/json",
          "Lrclib-Client": LYRICS_CLIENT,
        },
      }
    );
    if (!response.ok) {
      throw new Error(`Lyrics request failed with ${response.status}`);
    }

    const body = (await response.json()) as {
      duration?: number;
      instrumental?: boolean;
      syncedLyrics?: string | null;
    };
    if (body.instrumental || !body.syncedLyrics) {
      throw new Error("Synced lyrics are not available");
    }

    const recordDuration = Number(body.duration);
    if (
      Number.isFinite(recordDuration) &&
      Math.abs(recordDuration - track.duration) > 3
    ) {
      throw new Error("Lyrics duration does not match this track");
    }

    const lines = parseLrc(body.syncedLyrics);
    if (!lines.length) throw new Error("No timed lyric lines found");
    return { id: track.lyricsId, lines } satisfies LyricsRecord;
  };

  const ensureLyricsForTrack = (
    trackIndex: number
  ): Promise<LyricsRecord | null> => {
    const pending = lyricsRequests.get(trackIndex);
    if (pending) return pending;

    if (lyricsCache.has(trackIndex)) {
      const cached = lyricsCache.get(trackIndex) ?? null;
      lyricsStatus.set(trackIndex, cached ? "ready" : "unavailable");
      return Promise.resolve(cached);
    }

    const track = tracks[trackIndex];
    if (!track) return Promise.resolve(null);

    const saved = readCachedLyrics(trackIndex);
    if (saved) {
      cacheLyrics(trackIndex, saved);
      paintTrackCards(trackIndex);
      return Promise.resolve(saved);
    }

    if (!track.lyricsId) {
      lyricsCache.set(trackIndex, null);
      lyricsStatus.set(trackIndex, "unavailable");
      paintTrackCards(trackIndex);
      return Promise.resolve(null);
    }

    lyricsStatus.set(trackIndex, "loading");
    paintTrackCards(trackIndex);

    const request = fetchLyricsRecord(track)
      .then(record => {
        cacheLyrics(trackIndex, record);
        return record;
      })
      .catch(() => {
        lyricsCache.set(trackIndex, null);
        lyricsStatus.set(trackIndex, "unavailable");
        return null;
      })
      .finally(() => {
        lyricsRequests.delete(trackIndex);
        paintTrackCards(trackIndex);
      });

    lyricsRequests.set(trackIndex, request);
    return request;
  };

  const prefetchAllLyrics = async () => {
    if (lyricsPrefetchStarted) return;
    lyricsPrefetchStarted = true;

    const order = [
      playbackIndex,
      index,
      ...tracks.map((_, trackIndex) => trackIndex),
    ].filter(
      (trackIndex, position, all) => all.indexOf(trackIndex) === position
    );

    for (const [position, trackIndex] of order.entries()) {
      await ensureLyricsForTrack(trackIndex);
      if (position < order.length - 1) {
        await new Promise(resolve =>
          window.setTimeout(resolve, LYRICS_FETCH_DELAY_MS)
        );
      }
    }
  };

  const paintedLyrics = new WeakMap<HTMLElement, string>();
  const focusedLyric = new WeakMap<HTMLElement, number>();

  const paintCardLyrics = (card: HTMLElement, force = false) => {
    const viewport = card.querySelector<HTMLElement>("[data-np-lyrics]");
    const list = card.querySelector<HTMLElement>("[data-np-lyrics-list]");
    const message = card.querySelector<HTMLElement>("[data-np-lyrics-message]");
    if (!viewport || !list || !message) return;

    const trackIndex = cardTrackIndex(card);
    const track = tracks[trackIndex];
    if (!track) return;

    const status = lyricsStatus.get(trackIndex) ?? "idle";
    const record = lyricsCache.get(trackIndex) ?? null;
    const isPlayback = trackIndex === playbackIndex;
    const lyricTime = resolveLyricsTime({
      isPlayback,
      source,
      positionMs: isPlayback ? positionMs : 0,
      previewStart: track.previewStart,
      actualPlaybackDurationMs,
      trackDurationMs: track.duration * 1000,
      lyricsOffsetMs: track.lyricsOffsetMs,
    });

    if (status !== "ready" || !record || lyricTime == null) {
      const state =
        status === "unavailable" || (status === "ready" && lyricTime == null)
          ? "unavailable"
          : "loading";
      const messageText =
        status === "ready" && lyricTime == null
          ? labels.lyricsPreviewUnavailable
          : status === "unavailable"
            ? labels.lyricsUnavailable
            : labels.lyricsLoading;
      const signature = `${state}|${trackIndex}|${messageText}`;
      if (!force && paintedLyrics.get(card) === signature) return;

      paintedLyrics.set(card, signature);
      viewport.dataset.npLyricsState = state;
      message.textContent = messageText;
      return;
    }

    const listKey = String(record.id);
    const listChanged = list.dataset.lyricsKey !== listKey;
    if (listChanged) {
      const fragment = document.createDocumentFragment();
      record.lines.forEach(line => {
        const item = document.createElement("p");
        item.className = "np-lyric";
        item.textContent = line.text;
        fragment.appendChild(item);
      });
      list.replaceChildren(fragment);
      list.dataset.lyricsKey = listKey;
      focusedLyric.delete(viewport);
    }

    const currentIndex = findLyricIndex(record.lines, lyricTime);
    const focusIndex = currentIndex >= 0 ? currentIndex : 0;
    const lineIsActive =
      isPlayback && currentIndex >= 0 && (isPlaying || positionMs > 0);
    const signature = `ready|${record.id}|${currentIndex}|${lineIsActive ? 1 : 0}|${trackIndex}`;
    if (!force && !listChanged && paintedLyrics.get(card) === signature) {
      return;
    }

    paintedLyrics.set(card, signature);
    viewport.dataset.npLyricsState = "ready";
    list
      .querySelectorAll(".np-lyric.is-current, .np-lyric.is-upcoming")
      .forEach(node => node.classList.remove("is-current", "is-upcoming"));

    const activeLine = list.children[focusIndex];
    if (!(activeLine instanceof HTMLElement)) return;
    activeLine.classList.add(lineIsActive ? "is-current" : "is-upcoming");

    const previousFocus = focusedLyric.get(viewport);
    if (listChanged || force || previousFocus !== focusIndex) {
      const top = Math.max(
        0,
        Math.min(
          activeLine.offsetTop -
            (viewport.clientHeight - activeLine.offsetHeight) / 2,
          viewport.scrollHeight - viewport.clientHeight
        )
      );
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      const jump =
        force ||
        previousFocus == null ||
        Math.abs(previousFocus - focusIndex) > 2;
      viewport.scrollTo({
        top,
        behavior: reduceMotion || jump ? "auto" : "smooth",
      });
      focusedLyric.set(viewport, focusIndex);
    }
  };

  const paintCardState = (card: HTMLElement) => {
    const trackIndex = cardTrackIndex(card);
    const isCurrent = trackIndex === playbackIndex;
    const cardPlaying = isCurrent && isPlaying;
    const playingValue = String(cardPlaying);
    const currentValue = String(isCurrent);

    // Only touch the DOM when something actually changed. Repainting every
    // stacked card on play/pause made the blurred layers re-rasterize and
    // flash, so unchanged cards must stay completely untouched.
    if (card.dataset.npPlaying !== playingValue) {
      card.dataset.npPlaying = playingValue;
    }
    if (card.dataset.npCurrent !== currentValue) {
      card.dataset.npCurrent = currentValue;
    }

    const toggle = card.querySelector<HTMLButtonElement>("[data-np-toggle]");
    if (toggle) {
      if (toggle.getAttribute("aria-pressed") !== playingValue) {
        toggle.setAttribute("aria-pressed", playingValue);
      }
      const toggleLabel = cardPlaying ? labels.pause : labels.play;
      if (toggle.getAttribute("aria-label") !== toggleLabel) {
        toggle.setAttribute("aria-label", toggleLabel);
      }
    }
  };

  // Visible progress values keyed per card. Unchanged cards skip every DOM
  // write, which keeps the blurred carousel layers stable while browsing.
  const paintedProgress = new WeakMap<HTMLElement, string>();

  const paintCardProgress = (card: HTMLElement) => {
    const trackIndex = cardTrackIndex(card);
    const track = tracks[trackIndex];
    if (!track) return;
    const isCurrent = trackIndex === playbackIndex;
    const total = isCurrent ? durationMs : track.duration * 1000;
    const position = isCurrent ? clamp(positionMs, 0, total) : 0;
    const hasProgress = isCurrent && position > 0;
    const ratio = total > 0 ? position / total : 0;
    const currentLabel = formatTime(position);
    const totalLabel = formatTime(total);
    const signature = `${currentLabel}|${totalLabel}|${hasProgress ? 1 : 0}|${
      isCurrent ? 1 : 0
    }|${Math.round(position)}`;
    if (paintedProgress.get(card) === signature) return;
    paintedProgress.set(card, signature);

    const seek = card.querySelector<HTMLElement>("[data-np-seek]");
    const fill = card.querySelector<HTMLElement>("[data-np-fill]");
    const currentText = card.querySelector<HTMLElement>("[data-np-current]");
    const totalText = card.querySelector<HTMLElement>("[data-np-total]");

    const progressValue = hasProgress ? "active" : "empty";
    if (card.dataset.npProgress !== progressValue) {
      card.dataset.npProgress = progressValue;
    }
    if (totalText && totalText.textContent !== totalLabel) {
      totalText.textContent = totalLabel;
    }
    if (currentText && currentText.textContent !== currentLabel) {
      currentText.textContent = currentLabel;
    }
    seek?.style.setProperty("--np-p", `${ratio * 100}%`);
    seek?.setAttribute("aria-valuemax", String(Math.round(total / 1000)));
    seek?.setAttribute("aria-valuenow", String(Math.round(position / 1000)));
    seek?.setAttribute("aria-valuetext", currentLabel);
    if (fill) {
      const fillOpacity = hasProgress ? "1" : "0";
      if (fill.style.opacity !== fillOpacity) {
        fill.style.opacity = fillOpacity;
      }
    }
  };

  // While a pointer is down on a card that is not the active playback track,
  // show the scrubbed position immediately on that card without changing the
  // sounding track until the user releases.
  const paintSeekPreview = (
    card: HTMLElement,
    trackIndex: number,
    ratio: number
  ) => {
    const track = tracks[trackIndex];
    if (!track) return;
    const total =
      trackIndex === playbackIndex ? durationMs : track.duration * 1000;
    const nextRatio = clamp(ratio, 0, 1);
    const position = nextRatio * total;
    const label = formatTime(position);
    paintedProgress.delete(card);
    card.dataset.npProgress = "active";
    const seek = card.querySelector<HTMLElement>("[data-np-seek]");
    const fill = card.querySelector<HTMLElement>("[data-np-fill]");
    const currentText = card.querySelector<HTMLElement>("[data-np-current]");
    const totalText = card.querySelector<HTMLElement>("[data-np-total]");
    if (totalText) totalText.textContent = formatTime(total);
    if (currentText) currentText.textContent = label;
    seek?.style.setProperty("--np-p", `${nextRatio * 100}%`);
    seek?.setAttribute("aria-valuemax", String(Math.round(total / 1000)));
    seek?.setAttribute("aria-valuenow", String(Math.round(position / 1000)));
    seek?.setAttribute("aria-valuetext", label);
    if (fill) fill.style.opacity = "1";
  };

  const restoreSeekPreview = (card: HTMLElement, trackIndex: number) => {
    if (trackIndex === playbackIndex) {
      const currentMs =
        source === "local" && Number.isFinite(audio.currentTime)
          ? audio.currentTime * 1000
          : positionMs;
      paintProgress(currentMs);
      return;
    }
    paintedProgress.delete(card);
    paintCardProgress(card);
  };

  const paintCard = (card: HTMLElement) => {
    paintCardState(card);
    paintCardProgress(card);
    paintCardLyrics(card);
  };

  const paintAllCards = () => {
    deckCards.forEach(paintCard);
    expandedCards.forEach(({ el }) => paintCard(el));
  };

  const paintTrackCards = (trackIndex: number) => {
    const paint = (card: HTMLElement) => {
      if (cardTrackIndex(card) === trackIndex) paintCard(card);
    };
    deckCards.forEach(paint);
    expandedCards.forEach(({ el }) => paint(el));
  };

  const emitState = () => {
    window.dispatchEvent(
      new CustomEvent("blog-music:state", { detail: getState() })
    );
  };

  let lastPersistAt = 0;
  const saveMusicState = (persist = false) => {
    globalPlayer.trackIndex = playbackIndex;
    globalPlayer.browseIndex = index;
    globalPlayer.mode = playMode;
    globalPlayer.playing = isPlaying;
    globalPlayer.source = source;
    globalPlayer.started = true;
    globalPlayer.positionMs =
      source === "local" &&
      pendingSeekMs === null &&
      Number.isFinite(audio.currentTime)
        ? audio.currentTime * 1000
        : positionMs;

    const now = performance.now();
    if (!persist && now - lastPersistAt < 800) return;
    lastPersistAt = now;
    try {
      const stored: StoredMusicState = {
        trackIndex: playbackIndex,
        position: globalPlayer.positionMs / 1000,
        playing: isPlaying,
        mode: playMode,
        browseIndex: index,
        source,
      };
      sessionStorage.setItem(MUSIC_STATE_KEY, JSON.stringify(stored));
    } catch {
      /* private browsing can disable sessionStorage */
    }
  };

  const paintPlaybackCards = () => {
    const paint = (card: HTMLElement) => {
      if (cardTrackIndex(card) !== playbackIndex) return;
      paintCardState(card);
      paintCardProgress(card);
      paintCardLyrics(card);
    };
    deckCards.forEach(paint);
    expandedCards.forEach(({ el }) => paint(el));
  };

  // Drive progress and lyric highlighting from the audio element's real
  // currentTime on every frame while a local track is sounding. `timeupdate`
  // only fires a few times per second, which leaves progress and lyric changes
  // visibly behind the actual vocal.
  const ensureLocalProgressLoop = () => {
    if (progressFrame) return;
    const tick = (now: number) => {
      progressFrame = 0;
      if (!isPlaying || source !== "local") return;
      if (!isDragging && pendingSeekMs === null) {
        const currentMs = Number.isFinite(audio.currentTime)
          ? audio.currentTime * 1000
          : positionMs;
        if (
          now - lastProgressPaintAt >= 24 &&
          Math.abs(currentMs - positionMs) >= 6
        ) {
          lastProgressPaintAt = now;
          paintProgress(currentMs);
        }
      }
      if (isPlaying && source === "local") {
        progressFrame = requestAnimationFrame(tick);
      }
    };
    progressFrame = requestAnimationFrame(tick);
  };

  const stopLocalProgressLoop = () => {
    if (!progressFrame) return;
    cancelAnimationFrame(progressFrame);
    progressFrame = 0;
  };

  const setPlaying = (playing: boolean) => {
    const changed =
      isPlaying !== playing || root.dataset.npPlaying !== String(playing);
    isPlaying = playing;
    if (!changed) return;
    root.dataset.npPlaying = String(playing);
    expandedDialog?.classList.toggle("is-playing", playing);
    paintPlaybackCards();
    saveMusicState();
    emitState();
    if (playing && source === "local") ensureLocalProgressLoop();
    else if (!playing && source === "local") stopLocalProgressLoop();
  };

  const paintDuration = () => {
    paintPlaybackCards();
  };

  const paintProgress = (ms: number) => {
    positionMs = clamp(ms, 0, Math.max(durationMs, 0));
    paintPlaybackCards();
  };

  const applyQueuedLocalSeek = () => {
    if (source !== "local" || pendingSeekMs === null || audio.readyState < 1) {
      return false;
    }

    const limitMs = Number.isFinite(audio.duration)
      ? audio.duration * 1000
      : durationMs;
    const targetMs =
      pendingSeekRatio !== null &&
      Number.isFinite(audio.duration) &&
      audio.duration > 0
        ? clamp(pendingSeekRatio * audio.duration * 1000, 0, limitMs)
        : clamp(pendingSeekMs, 0, Math.max(limitMs, 0));
    pendingSeekMs = targetMs;
    paintProgress(targetMs);

    try {
      audio.currentTime = targetMs / 1000;
    } catch {
      return false;
    }

    if (!audio.seeking) {
      pendingSeekMs = null;
      pendingSeekRatio = null;
    }
    return true;
  };

  const stopLocalAudio = () => {
    stopLocalProgressLoop();
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  };

  const pauseSpotify = () => {
    spotifyController?.pause();
  };

  const handleSpotifyPlayback = (playback: SpotifyPlaybackData) => {
    // The embed keeps emitting while a local file is playing; its paused state
    // must not overwrite the local transport.
    if (source !== "spotify") return;

    const atEnd =
      playback.duration > 0 && playback.position >= playback.duration - 400;

    if (playback.duration > 0) {
      actualPlaybackDurationMs = playback.duration;
      durationMs = playback.duration;
      paintDuration();
    }

    if (typeof playback.position === "number" && !isDragging) {
      paintProgress(playback.position);
    }

    // A finished preview stays parked at its last position, but the embed can
    // keep reporting `isPaused: false`. Never let that resurrect the play UI.
    if (atEnd && performance.now() < spotifyAdvanceGuardUntil) {
      // Updates from the URI we just left still describe the old end state.
      return;
    }

    setPlaying(atEnd ? false : !playback.isPaused);
    root.dataset.npSource = "spotify";

    if (atEnd) {
      if (!endedHandled) {
        endedHandled = true;
        spotifyAdvanceGuardUntil = performance.now() + 1200;
        advanceByMode();
      }
    } else if (playback.position < playback.duration - 1500) {
      endedHandled = false;
    }
  };

  globalPlayer.spotifyUpdate = handleSpotifyPlayback;

  const connectSpotify = async (
    track: MusicTrack,
    autoplay: boolean,
    startAtSeconds = 0
  ): Promise<SpotifyEmbedController | null> => {
    if (!track.spotifyUri) {
      root.dataset.npUnavailable = "true";
      return null;
    }

    if (spotifyController) {
      if (track.spotifyUri !== spotifyUri) {
        if (typeof spotifyController.loadUri === "function") {
          spotifyController.pause();
          spotifyController.loadUri(track.spotifyUri);
          spotifyUri = track.spotifyUri;
          globalPlayer.spotifyUri = spotifyUri;
          globalPlayer.playing = false;
          globalPlayer.spotifyDuration = track.duration * 1000;
          globalPlayer.positionMs = startAtSeconds * 1000;

          // `loadUri` is asynchronous; seeking immediately can land on the
          // previous track. Re-seat once the new URI has had time to attach.
          const seekToken = ++spotifySeekToken;
          window.setTimeout(() => {
            if (
              seekToken !== spotifySeekToken ||
              spotifyUri !== track.spotifyUri
            ) {
              return;
            }
            spotifyController?.seek(startAtSeconds);
          }, 220);
        } else {
          // Older controllers cannot swap URIs. Tear the stale embed down and
          // fall through to create one for the requested track.
          try {
            spotifyController.destroy();
          } catch {
            /* the embed may already be gone */
          }
          spotifyController = null;
          globalPlayer.spotifyController = null;
          spotifyUri = "";
          globalPlayer.spotifyUri = "";
          globalPlayer.playing = false;
        }
      } else if (startAtSeconds > 0 && !globalPlayer.playing) {
        spotifyController.seek(startAtSeconds);
        globalPlayer.positionMs = startAtSeconds * 1000;
      }

      if (spotifyController) {
        if (autoplay && !globalPlayer.playing) {
          requestedPlay = true;
          spotifyController.play();
        }

        return spotifyController;
      }
    }

    if (connecting) {
      // A track change raced the first embed creation: remember the latest
      // request and apply it as soon as the controller exists.
      pendingSpotify = { track, autoplay, startAtSeconds };
      return null;
    }

    connecting = true;
    root.dataset.npLoading = "true";

    try {
      const api = await loadSpotifyApi();

      // The page was swapped while the API loaded; this player is detached.
      if (lifecycle.signal.aborted) return null;

      const requestedUri = track.spotifyUri;
      let settled = false;

      await new Promise<void>((resolve, reject) => {
        const guard = window.setTimeout(() => {
          settled = true;
          reject(new Error("Spotify controller timed out"));
        }, 12000);

        const host = document.createElement("div");
        getSpotifyEngine().replaceChildren(host);

        api.createController(
          host,
          {
            uri: requestedUri,
            width: "100%",
            height: 152,
          },
          embed => {
            window.clearTimeout(guard);

            // The timeout already reported failure, or the page was replaced
            // while the embed was booting: discard it so it cannot start audio
            // behind an "unavailable" card or hijack the next page's player.
            if (settled || lifecycle.signal.aborted) {
              try {
                embed.destroy();
              } catch {
                /* ignore */
              }
              return;
            }

            settled = true;
            spotifyController = embed;
            spotifyUri = requestedUri;
            globalPlayer.spotifyController = embed;
            globalPlayer.spotifyUri = spotifyUri;
            root.dataset.npLoading = "false";
            root.dataset.npUnavailable = "false";
            resolve();

            embed.addListener("playback_update", event => {
              const playback = event.data;

              // Warm-up embeds stay paused in the background. Mirror their
              // transport into the shared player only while Spotify is the
              // active source, otherwise a stray event flips the local UI.
              if (source === "spotify") {
                const atEnd =
                  playback.duration > 0 &&
                  playback.position >= playback.duration - 400;
                if (playback.duration > 0) {
                  globalPlayer.spotifyDuration = playback.duration;
                }
                if (typeof playback.position === "number") {
                  globalPlayer.positionMs = playback.position;
                }
                globalPlayer.playing = !playback.isPaused && !atEnd;
                globalPlayer.source = "spotify";
                globalPlayer.started = true;
              }

              globalPlayer.spotifyUpdate?.(playback);
            });

            if (startAtSeconds > 0) {
              embed.seek(startAtSeconds);
            }

            if (autoplay || requestedPlay) {
              requestedPlay = false;
              embed.play();
            }
          }
        );
      });
    } catch {
      root.dataset.npLoading = "false";
      root.dataset.npUnavailable = "true";
      setPlaying(false);
    } finally {
      connecting = false;

      if (pendingSpotify && !lifecycle.signal.aborted) {
        const next = pendingSpotify;
        pendingSpotify = null;
        void connectSpotify(next.track, next.autoplay, next.startAtSeconds);
      }
    }

    return spotifyController;
  };

  const fallbackLocalToSpotify = (
    track: MusicTrack,
    autoplay: boolean,
    startAtSeconds: number
  ) => {
    localFailed = true;
    stopLocalProgressLoop();
    stopLocalPreload();
    pendingSeekMs = null;
    pendingSeekRatio = null;
    source = "spotify";
    root.dataset.npSource = "spotify";
    void connectSpotify(track, autoplay, startAtSeconds);
  };

  const playLocal = (track: MusicTrack, token = localPlayToken) => {
    const playPromise = audio.play();
    if (!playPromise) return;
    void playPromise.catch(error => {
      // Ignore a rejection from a track that has already been switched away
      // from (or a newer play attempt for the same card).
      if (token !== localPlayToken) return;
      if (tracks[playbackIndex] !== track) return;
      // Autoplay policies reject `play()` without a user gesture. That is not
      // a broken file: keep the local source ready and wait for a tap instead
      // of silently dropping into the 30s Spotify preview.
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        setPlaying(false);
        return;
      }
      fallbackLocalToSpotify(track, true, positionMs / 1000);
    });
  };

  const loadPlaybackTrack = (
    targetIndex: number,
    autoplay: boolean,
    startAtMs = 0,
    startRatio: number | null = null
  ) => {
    const track = tracks[targetIndex];
    if (!track) return;
    void ensureLyricsForTrack(targetIndex);

    const previousPlaybackIndex = playbackIndex;
    playbackIndex = targetIndex;
    const token = ++localPlayToken;
    stopLocalProgressLoop();
    actualPlaybackDurationMs = 0;
    pendingSeekRatio = startRatio;
    durationMs = track.duration * 1000;
    const requestedMs =
      startRatio !== null
        ? clamp(startRatio, 0, 1) * durationMs
        : clamp(startAtMs, 0, durationMs);
    const shouldSeek = startRatio !== null || startAtMs > 0;
    pendingSeekMs = shouldSeek ? requestedMs : null;
    // `endedHandled` intentionally survives a Spotify end-of-preview handoff:
    // stale playback updates from the previous URI must not skip a track.
    // The next update below the end threshold clears it again.
    localFailed = false;
    positionMs = shouldSeek ? requestedMs : 0;
    setPlaying(false);
    if (previousPlaybackIndex !== targetIndex) {
      paintTrackCards(previousPlaybackIndex);
    }
    paintTrackCards(targetIndex);

    if (track.isLocal && !localFailed) {
      source = "local";
      root.dataset.npUnavailable = "false";
      const canPromotePreload =
        preloadAudio !== null &&
        preloadSrc === track.src &&
        navigator.userActivation?.isActive === true;

      if (canPromotePreload && preloadAudio) {
        if (preloadTimer) {
          window.clearTimeout(preloadTimer);
          preloadTimer = 0;
        }
        audio.pause();
        audio = preloadAudio;
        preloadAudio = null;
        preloadSrc = "";
        globalPlayer.audio = audio;
        audio.muted = false;
        audio.preload = "auto";
        restorePending = false;
        restoreWantsPlayback = false;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          actualPlaybackDurationMs = audio.duration * 1000;
          durationMs = audio.duration * 1000;
          if (pendingSeekRatio !== null) {
            pendingSeekMs = clamp(pendingSeekRatio, 0, 1) * durationMs;
          }
          paintDuration();
        }
        root.dataset.npSource = "local";
        if (pendingSeekMs !== null) {
          const targetSeconds = pendingSeekMs / 1000;
          try {
            audio.currentTime = targetSeconds;
          } catch {
            /* metadata may not be ready yet; loadedmetadata will retry */
          }
          applyQueuedLocalSeek();
        }
        if (autoplay) {
          setPlaying(true);
          playLocal(track, token);
        } else {
          setPlaying(false);
        }
        emitState();
        return;
      }

      // Stop any speculative warm-up before switching the real element; two
      // simultaneous range downloads for the same track only slow startup.
      stopLocalPreload();
      pauseSpotify();
      audio.pause();
      audio.preload = "auto";
      audio.src = track.src;
      audio.load();
      if (pendingSeekMs !== null) {
        // Setting currentTime before metadata is available stores the browser's
        // default playback start position, so play() starts at the requested
        // timestamp instead of briefly sounding from 0 and then jumping.
        try {
          audio.currentTime = pendingSeekMs / 1000;
        } catch {
          /* loadedmetadata below applies the queued seek */
        }
      }
      root.dataset.npSource = "local";

      if (autoplay) {
        setPlaying(true);
        playLocal(track, token);
      } else {
        setPlaying(false);
      }
      emitState();
      return;
    }

    source = "spotify";
    stopLocalProgressLoop();
    pendingSeekMs = null;
    pendingSeekRatio = null;
    stopLocalPreload();
    stopLocalAudio();
    root.dataset.npSource = "spotify";
    const startAtSeconds = shouldSeek ? positionMs / 1000 : 0;
    if (spotifyController) {
      void connectSpotify(track, autoplay, startAtSeconds);
    } else if (autoplay) {
      requestedPlay = true;
      void connectSpotify(track, true, startAtSeconds);
    } else {
      setPlaying(false);
    }
    if (autoplay) setPlaying(true);
    emitState();
  };

  const pauseCurrent = () => {
    localPlayToken += 1;
    if (source === "local") {
      audio.pause();
      stopLocalProgressLoop();
      setPlaying(false);
    } else {
      spotifyController?.pause();
    }
    syncLocalPreload(160);
  };

  const seekToTrackRatio = (trackIndex: number, ratio: number) => {
    const track = tracks[trackIndex];
    if (!track) return;
    const nextRatio = clamp(ratio, 0, 1);
    if (trackIndex !== playbackIndex) {
      // Switching from another track's scrubber must be a single operation:
      // load the target, apply the requested ratio once metadata knows the
      // real duration, and start playback there.
      loadPlaybackTrack(trackIndex, true, 0, nextRatio);
      return;
    }
    seekToRatio(nextRatio);
  };

  const isRelativeAudioSrc = (src: string) =>
    src.startsWith("/") && !/^https?:\/\//i.test(src);

  // Cloudflare Pages (dengj.pages.dev) answers media requests with 200 and no
  // Accept-Ranges/206 support, which leaves HTMLMediaElement.seekable empty and
  // makes every progress-bar seek restart at 0. Probe the host once and, only
  // when byte ranges are missing, serve the bundled files from the GitHub Pages
  // deployment which supports Range requests.
  const resolveRangeFriendlyAudioSources = async () => {
    const origin = (data.audioFallbackOrigin ?? "").replace(/\/+$/, "");
    if (!origin) return;
    const sample = tracks.find(
      track => track.isLocal && isRelativeAudioSrc(track.src)
    );
    if (!sample) return;

    let supportsRange = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(sample.src, {
        headers: { Range: "bytes=0-1" },
        cache: "no-store",
        signal: controller.signal,
      });
      supportsRange =
        response.status === 206 &&
        Boolean(response.headers.get("content-range"));
      void response.body?.cancel().catch(() => {
        /* the probe body is tiny or already aborted */
      });
    } catch {
      // If the probe itself fails, keep the same-origin source untouched.
      return;
    } finally {
      window.clearTimeout(timeout);
    }
    if (supportsRange || lifecycle.signal.aborted) return;

    tracks.forEach(track => {
      if (!track.isLocal || !isRelativeAudioSrc(track.src)) return;
      try {
        track.src = new URL(track.src, `${origin}/`).href;
      } catch {
        /* keep the relative source if the fallback URL is invalid */
      }
    });

    if (source !== "local" || !audio.getAttribute("src")) return;
    if ((audio.currentSrc || audio.src).startsWith(`${origin}/`)) return;
    const resume = isPlaying || !audio.paused;
    const startAtMs =
      Number.isFinite(audio.currentTime) && audio.readyState >= 1
        ? audio.currentTime * 1000
        : positionMs;
    loadPlaybackTrack(playbackIndex, resume, startAtMs);
  };

  let deckCardHeight = 0;
  const getCardHeight = () => serverCard.offsetHeight || 0;

  const syncStageHeight = () => {
    const height = getCardHeight();
    if (height > 0) {
      deckCardHeight = height;
      stage.style.height = `${height}px`;
    }
  };

  const applyDeckWindow = () => {
    const count = tracks.length;
    if (!count) return;

    deckCards.forEach((card, slot) => {
      const offset = deckSlotOffsets[slot] ?? 0;
      const trackIndex = (((index + offset) % count) + count) % count;
      if (Number(card.dataset.npTrackIndex) === trackIndex) return;
      applyCardContent(card, tracks[trackIndex]!, trackIndex);
    });
    syncStageHeight();
  };

  const unitRem = () =>
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
    16;

  // Natural deck slots. Role 0 is the front; the other roles are the three
  // complete cards stacked above it, from nearest to deepest.
  let remSize = 16;
  const slotYRem = [0, -1.5, -2.55, -3.45];
  const slotScale = [1, 0.975, 0.95, 0.925];
  const slotOpacity = [1, 0.95, 0.84, 0.72];
  const slotBlur = [0, 0.18, 0.55, 1];
  const slotRotate = [0, -1.15, -2.15, -3.05];
  const slotZ = [4, 3, 2, 1];
  const lastRole = visibleCount - 1;
  let deckSuspended = false;
  // While the expanded carousel is open, the footer deck is only visible as
  // a blurred backdrop, so its content swap is deferred until close.
  let deckPendingCenter: number | null = null;
  // The backwards deck transition moves the deepest card to the front. That
  // card normally shows index + 3, but the committed window is index - 1, so
  // its content must be seeded before the animation. Otherwise the physical
  // card shows the wrong track until commit and then visibly snaps.
  let preparedPrevious: {
    card: HTMLElement;
    originalIndex: number;
  } | null = null;

  const previousTrackIndex = () => {
    const count = tracks.length;
    return (((index - 1) % count) + count) % count;
  };

  const preparePreviousCard = () => {
    if (preparedPrevious || visibleCount < 2) return;
    const card = deckCards[lastRole];
    if (!card) return;

    const originalIndex = Number(card.dataset.npTrackIndex);
    if (!Number.isFinite(originalIndex)) return;

    const targetIndex = previousTrackIndex();
    const target = tracks[targetIndex];
    if (!target) return;

    preparedPrevious = { card, originalIndex };
    applyCardContent(card, target, targetIndex);
    paintCardState(card);
    paintCardProgress(card);
  };

  const restorePreparedPreviousCard = () => {
    if (!preparedPrevious) return;

    const { card, originalIndex } = preparedPrevious;
    preparedPrevious = null;
    const original = tracks[originalIndex];
    if (!original) return;

    applyCardContent(card, original, originalIndex);
    paintCardState(card);
    paintCardProgress(card);
  };

  const measureDeck = () => {
    remSize = unitRem();
    syncStageHeight();
  };

  const slotAt = (role: number) => {
    const i = Math.min(Math.max(role, 0), 3);
    return {
      y: slotYRem[i]! * remSize,
      scale: slotScale[i]!,
      opacity: slotOpacity[i]!,
      blur: slotBlur[i]!,
      rotate: slotRotate[i]!,
      z: slotZ[i]!,
    };
  };

  const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const smoothstep = (edge0: number, edge1: number, value: number) => {
    const t = clamp01((value - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  };

  const renderDeck = () => {
    if (deckSuspended) return;
    const phase = deckOffset;
    const settled =
      !draggingDeck && !springing && Math.abs(deckTarget - deckOffset) < 0.001;

    deckCards.forEach((card, role) => {
      const from = role;
      let to = role;
      let t = 0;

      card.dataset.npRole = String(role);

      if (phase > 0.001) {
        t = clamp01(phase);
        to = role === 0 ? lastRole : role - 1;
      } else if (phase < -0.001) {
        t = clamp01(-phase);
        to = role === lastRole ? 0 : role + 1;
      }

      const a = slotAt(from);
      const b = slotAt(to);

      let y = lerp(a.y, b.y, t);
      // The outgoing front card first follows the finger down, then tucks
      // up into the back of the stack while it fades.
      if (phase > 0.001 && role === 0) {
        y += 2.4 * remSize * Math.sin(Math.PI * t);
      }

      const scale = lerp(a.scale, b.scale, t);
      const opacity = lerp(a.opacity, b.opacity, t);
      const blur = lerp(a.blur, b.blur, t);
      const rotate = lerp(a.rotate, b.rotate, t);

      // Keep the card that owns the gesture on top while it shrinks; only
      // hand the front z-index to the incoming card near the end. This
      // prevents the next card from flashing over it mid-gesture.
      let z: number;
      if (phase > 0.001) {
        if (role === 0) {
          z = 4 - 3 * smoothstep(0.55, 0.95, t);
        } else if (role === 1) {
          z = 3 + smoothstep(0.45, 0.9, t);
        } else {
          z = lerp(a.z, b.z, t);
        }
      } else if (phase < -0.001) {
        if (role === 0) {
          z = 4 - smoothstep(0.5, 0.9, t);
        } else if (role === lastRole) {
          z = 1 + 3 * smoothstep(0.4, 0.9, t);
        } else {
          z = lerp(a.z, b.z, t);
        }
      } else {
        z = a.z;
      }

      card.style.transform = `translate3d(0, ${y}px, 0) scale(${scale}) rotate(${rotate}deg)`;
      card.style.opacity = String(opacity);
      card.style.filter = blur > 0.01 ? `blur(${blur}px)` : "none";
      card.style.zIndex = String(Math.round(z));
    });

    root.dataset.npMoving = String(!settled);
  };

  let deckOffset = 0;
  let deckTarget = 0;
  let springing = false;
  let deckTween: gsap.core.Tween | null = null;
  const deckProxy = { offset: 0 };
  const deckControlSelectors = [
    "[data-np-prev]",
    "[data-np-toggle]",
    "[data-np-next]",
    "[data-np-restart]",
    "[data-np-mode]",
  ];
  let deckProxyRects: Array<{
    selector: string;
    left: number;
    top: number;
    right: number;
    bottom: number;
  }> = [];
  let deckProxyPointerId = -1;
  let deckProxySelector = "";
  let deckProxyDownX = 0;
  let deckProxyDownY = 0;
  let deckProxyMoved = false;

  const captureDeckControlRects = () => {
    const body = getBody(activeCard);
    if (!body) return;
    deckProxyRects = [];
    deckControlSelectors.forEach(selector => {
      const control = body.querySelector<HTMLElement>(selector);
      if (!control) return;
      const rect = control.getBoundingClientRect();
      deckProxyRects.push({
        selector,
        left: rect.left - 4,
        top: rect.top - 4,
        right: rect.right + 4,
        bottom: rect.bottom + 4,
      });
    });
  };

  let draggingDeck = false;
  let dragPointerId = -1;
  let dragStartY = 0;
  let dragStartOffset = 0;
  let dragLastRaw = 0;
  let dragLastTime = 0;
  let dragVelocity = 0;
  let deckDownTarget: EventTarget | null = null;
  let deckDownTime = 0;
  let deckTapCandidate = false;
  let deckMoved = false;
  let deckDragPending = false;

  let wheelAccum = 0;
  let wheelTimer = 0;
  let wheelLocked = false;
  let wheelUnlockTimer = 0;

  const pendingMoves: Array<{ direction: 1 | -1 }> = [];

  const clampDrag = (value: number) => Math.max(-1, Math.min(1, value));
  const prefersReducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const killDeckTween = () => {
    if (!deckTween) return;
    deckTween.kill();
    deckTween = null;
  };

  const commitIfNeeded = () => {
    let moved = 0;
    const count = tracks.length;

    while (deckOffset >= 1) {
      deckCards.push(deckCards.shift()!);
      deckOffset -= 1;
      deckTarget -= 1;
      moved += 1;
    }

    while (deckOffset <= -1) {
      deckCards.unshift(deckCards.pop()!);
      deckOffset += 1;
      deckTarget += 1;
      moved -= 1;
    }

    if (!moved) return false;

    const previousIndex = index;
    deckOffset = 0;
    deckTarget = 0;
    springing = false;
    deckProxy.offset = 0;
    preparedPrevious = null;

    setActiveCard(deckCards[0]!);
    index = (((previousIndex + moved) % count) + count) % count;
    void ensureLyricsForTrack(index);
    applyDeckWindow();
    paintAllCards();
    syncStageHeight();
    saveMusicState();
    syncLocalPreload(180);
    return true;
  };

  const drainPendingMoves = () => {
    if (draggingDeck || springing || !pendingMoves.length) return;
    const next = pendingMoves.shift()!;
    slideToTrack(next.direction);
  };

  const finishDeckAnimation = (target: number) => {
    deckTween = null;
    springing = false;
    deckOffset = target;
    deckProxy.offset = target;
    renderDeck();
    if (target !== 0) {
      if (commitIfNeeded()) {
        renderDeck();
      }
    } else {
      restorePreparedPreviousCard();
      renderDeck();
    }
    drainPendingMoves();
  };

  const animateDeckTo = (
    target: number,
    velocityPerSecond = 0,
    fixedDuration?: number
  ) => {
    killDeckTween();
    deckTarget = target;
    springing = true;
    deckProxy.offset = deckOffset;

    if (prefersReducedMotion() || Math.abs(target - deckOffset) < 0.0005) {
      finishDeckAnimation(target);
      return;
    }

    const distance = Math.abs(target - deckOffset);
    const duration = fixedDuration
      ? fixedDuration
      : clamp(
          0.2 +
            distance * 0.18 -
            Math.min(Math.abs(velocityPerSecond), 3) * 0.04,
          0.22,
          0.44
        );

    deckTween = gsap.to(deckProxy, {
      offset: target,
      duration,
      ease: "power3.out",
      overwrite: true,
      onUpdate: () => {
        deckOffset = deckProxy.offset;
        renderDeck();
      },
      onComplete: () => finishDeckAnimation(target),
    });
  };

  const slideToTrack = (direction: 1 | -1) => {
    if (visibleCount < 2) return;
    if (direction < 0) preparePreviousCard();
    else restorePreparedPreviousCard();
    captureDeckControlRects();
    const base = Math.round(deckOffset);
    animateDeckTo(
      clampDrag(base + direction),
      0,
      base + direction === 0 ? 0.24 : 0.34
    );
  };

  const requestMove = (direction: 1 | -1, maxQueue = 6) => {
    const busy =
      draggingDeck ||
      springing ||
      deckTween !== null ||
      Math.abs(deckTarget - deckOffset) > 0.0005 ||
      pendingMoves.length > 0;

    if (busy) {
      if (pendingMoves.length < maxQueue) {
        pendingMoves.push({ direction });
      }
      return;
    }

    slideToTrack(direction);
  };

  // Index the deck will land on once the in-flight slide and queued moves
  // finish. Button presses use this so a burst of clicks resolves to the
  // final card even while the previous slide is still animating.
  const projectedBrowseIndex = () => {
    const count = tracks.length;
    if (!count) return 0;
    const activeDirection =
      springing && deckTarget !== 0 ? Math.sign(deckTarget) : 0;
    const queued = pendingMoves.reduce(
      (total, move) => total + move.direction,
      activeDirection
    );
    return (((index + queued) % count) + count) % count;
  };

  const resumePlayback = () => {
    const track = tracks[playbackIndex];
    if (!track) return;
    if (source === "local" && audio.getAttribute("src")) {
      if (audio.paused) playLocal(track);
      return;
    }
    if (spotifyController) {
      spotifyController.play();
      return;
    }
    requestedPlay = true;
    void connectSpotify(track, true);
  };

  const revealExpandedTarget = (target: number) => {
    if (!expandedOpen || expandedClosing) return;
    applyExpandedCenter(target);
  };

  const jumpToTrack = (targetIndex: number, autoplay: boolean) => {
    const count = tracks.length;
    if (!count) return;
    const target = ((targetIndex % count) + count) % count;
    setDeckWindow(target);
    revealExpandedTarget(target);
    if (target === playbackIndex) {
      if (autoplay) resumePlayback();
      else pauseCurrent();
    } else {
      loadPlaybackTrack(target, autoplay);
    }
  };

  // Re-seat the four-card footer deck on any track in the full collection
  // without touching playback. Card browsing is independent from the song
  // that is currently sounding.
  const applyDeckWindowContent = () => {
    const count = tracks.length;
    if (!count) return;
    preparedPrevious = null;
    deckCards.forEach((card, slot) => {
      const offset = deckSlotOffsets[slot] ?? 0;
      const trackIndex = (((index + offset) % count) + count) % count;
      applyCardContent(card, tracks[trackIndex]!, trackIndex);
    });
  };

  function setDeckWindow(centerIndex: number) {
    const count = tracks.length;
    if (!count) return;
    preparedPrevious = null;
    killDeckTween();

    const next = ((centerIndex % count) + count) % count;
    const deferContent = expandedOpen && !expandedClosing;
    index = next;
    void ensureLyricsForTrack(next);
    if (deferContent) {
      deckPendingCenter = next;
    } else {
      deckPendingCenter = null;
      applyDeckWindowContent();
    }

    deckOffset = 0;
    deckTarget = 0;
    springing = false;
    deckProxy.offset = 0;
    draggingDeck = false;
    dragPointerId = -1;
    deckDragPending = false;
    pendingMoves.length = 0;
    wheelAccum = 0;
    if (deferContent) {
      setActiveCard(deckCards[0]!);
      // The front card still shows the previous track, so setActiveCard
      // restored the old index. Keep the browsed one for state and for the
      // deferred content flush on close.
      index = next;
    } else {
      index = next;
      applyDeckWindow();
      setActiveCard(deckCards[0]!);
    }
    renderDeck();
    paintAllCards();
    syncStageHeight();
    saveMusicState();
    syncLocalPreload(180);
  }

  const skipTarget = (direction: 1 | -1, fromIndex: number): number | null => {
    const count = tracks.length;
    if (count < 2) return null;
    if (playMode === "shuffle") {
      let target = fromIndex;
      while (target === fromIndex) {
        target = Math.floor(Math.random() * count);
      }
      return target;
    }

    const raw = fromIndex + direction;
    if (raw < 0) return playMode === "order" ? null : count - 1;
    if (raw >= count) return playMode === "order" ? null : 0;
    return raw;
  };

  const skipPlayback = (
    direction: 1 | -1,
    fromIndex: number,
    autoplay: boolean
  ) => {
    const target = skipTarget(direction, fromIndex);
    if (target === null) return;
    if (expandedOpen) {
      revealExpandedTarget(target);
    } else if (playMode === "shuffle") {
      setDeckWindow(target);
    } else {
      // Let the stack slide one complete card while playback switches at the
      // same moment. Extra presses queue directions so the last click wins.
      requestMove(direction, 32);
    }
    if (target === playbackIndex) {
      if (autoplay) resumePlayback();
    } else {
      loadPlaybackTrack(target, autoplay);
    }
  };

  const nextTrack = (forceAutoplay?: boolean) => {
    skipPlayback(
      1,
      expandedOpen ? index : projectedBrowseIndex(),
      forceAutoplay ?? isPlaying
    );
  };

  const previousTrack = () => {
    skipPlayback(-1, expandedOpen ? index : projectedBrowseIndex(), isPlaying);
  };

  const advanceByMode = () => {
    if (playMode === "repeat") {
      seekToSeconds(0);
      if (source === "local") {
        const track = tracks[playbackIndex];
        if (track) playLocal(track);
      } else {
        spotifyController?.play();
      }
      endedHandled = false;
      return;
    }

    if (playMode === "shuffle" && tracks.length > 1) {
      let target = playbackIndex;
      while (target === playbackIndex) {
        target = Math.floor(Math.random() * tracks.length);
      }
      setDeckWindow(target);
      revealExpandedTarget(target);
      loadPlaybackTrack(target, true);
      return;
    }

    const target = playbackIndex + 1;
    if (target < tracks.length) {
      setDeckWindow(target);
      revealExpandedTarget(target);
      loadPlaybackTrack(target, true);
    } else {
      setPlaying(false);
      syncLocalPreload(160);
    }
  };

  const setMode = (mode: "order" | "repeat" | "shuffle") => {
    playMode = mode;
    const modeButtons = [
      ...Array.from(root.querySelectorAll<HTMLButtonElement>("[data-np-mode]")),
      ...Array.from(
        expandedDialog?.querySelectorAll<HTMLButtonElement>("[data-np-mode]") ??
          []
      ),
    ];
    modeButtons.forEach(button => {
      button.dataset.mode = mode;
      const label =
        mode === "repeat"
          ? labels.repeat
          : mode === "shuffle"
            ? labels.shuffle
            : labels.order;
      button.setAttribute("aria-label", `${labels.mode}: ${label}`);
    });
    saveMusicState();
    syncLocalPreload(120);
  };

  const togglePlayback = (targetIndex = index) => {
    if (targetIndex !== playbackIndex) {
      localFailed = false;
      loadPlaybackTrack(targetIndex, true);
      return;
    }

    if (source === "local" && audio.getAttribute("src")) {
      if (audio.paused) {
        const track = tracks[playbackIndex];
        setPlaying(true);
        if (track) playLocal(track);
      } else {
        audio.pause();
        setPlaying(false);
        syncLocalPreload(160);
      }
      return;
    }

    if (spotifyController) {
      setPlaying(!isPlaying);
      spotifyController.togglePlay();
      return;
    }

    const track = tracks[playbackIndex];
    if (track) {
      requestedPlay = true;
      void connectSpotify(track, true);
    }
  };

  const restartTrack = (targetIndex = index) => {
    if (targetIndex !== playbackIndex) {
      localFailed = false;
      loadPlaybackTrack(targetIndex, true);
      return;
    }
    seekToSeconds(0);
    if (source === "local") {
      if (audio.getAttribute("src")) {
        const track = tracks[playbackIndex];
        setPlaying(true);
        if (track) playLocal(track);
      } else {
        loadPlaybackTrack(targetIndex, true);
      }
    } else if (spotifyController) {
      setPlaying(true);
      spotifyController.seek(0);
      spotifyController.play();
    } else {
      const track = tracks[playbackIndex];
      if (track) {
        setPlaying(true);
        void connectSpotify(track, true);
      }
    }
  };

  const seekToSeconds = (seconds: number) => {
    const ms = clamp(seconds * 1000, 0, durationMs);
    paintProgress(ms);

    if (source === "local") {
      pendingSeekMs = ms;
      pendingSeekRatio = null;
      applyQueuedLocalSeek();
      return;
    }

    pendingSeekMs = null;
    pendingSeekRatio = null;
    spotifyController?.seek(seconds);
  };

  const seekToRatio = (ratio: number) => {
    seekToSeconds((ratio * durationMs) / 1000);
  };

  const ratioFromPointer = (event: PointerEvent, seek: HTMLElement) => {
    const rect = seek.getBoundingClientRect();
    if (!rect.width) return 0;
    return clamp((event.clientX - rect.left) / rect.width, 0, 1);
  };

  const getState = (): MusicState => {
    const track = tracks[playbackIndex]!;
    return {
      index: playbackIndex,
      count: tracks.length,
      title: track.title,
      artist: track.artist,
      album: track.album,
      playing: isPlaying,
      current: positionMs / 1000,
      duration: durationMs / 1000,
      source,
      isPreview: source === "spotify",
      isLocal: source === "local",
      lyrics:
        lyricsCache.get(playbackIndex)?.lines.map(line => line.text) ?? [],
    };
  };

  // ── Local audio events ────────────────────────────────────────
  const audioEventOptions = { signal: audioListeners.signal };
  const wiredAudioElements = new WeakSet<HTMLAudioElement>();

  const bindLocalAudio = (element: HTMLAudioElement) => {
    if (wiredAudioElements.has(element)) return;
    wiredAudioElements.add(element);
    const isActive = () => element === audio;

    element.addEventListener(
      "play",
      () => {
        if (isActive()) setPlaying(true);
      },
      audioEventOptions
    );
    element.addEventListener(
      "playing",
      () => {
        if (!isActive()) return;
        ensureLocalProgressLoop();
        syncLocalPreload(400);
      },
      audioEventOptions
    );
    element.addEventListener(
      "pause",
      () => {
        if (isActive()) setPlaying(false);
      },
      audioEventOptions
    );
    element.addEventListener(
      "ended",
      () => {
        if (!isActive()) return;
        stopLocalProgressLoop();
        setPlaying(false);
        advanceByMode();
      },
      audioEventOptions
    );
    element.addEventListener(
      "loadedmetadata",
      () => {
        if (!isActive()) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          actualPlaybackDurationMs = audio.duration * 1000;
          durationMs = audio.duration * 1000;
          paintDuration();
        }
        if (pendingSeekMs !== null) {
          restorePending = false;
          applyQueuedLocalSeek();
          paintAllCards();
        } else if (restorePending) {
          restorePending = false;
          const target = clamp(
            restorePositionMs / 1000,
            0,
            Number.isFinite(audio.duration)
              ? audio.duration
              : Number.MAX_SAFE_INTEGER
          );
          audio.currentTime = target;
          positionMs = target * 1000;
          paintAllCards();
        }
        if (restoreWantsPlayback) {
          restoreWantsPlayback = false;
          resumePlayback();
        }
      },
      audioEventOptions
    );
    element.addEventListener(
      "canplay",
      () => {
        if (!isActive() || source !== "local" || pendingSeekMs === null) return;
        if (applyQueuedLocalSeek()) paintAllCards();
      },
      audioEventOptions
    );
    element.addEventListener(
      "seeking",
      () => {
        if (!isActive()) return;
        if (source === "local" && pendingSeekMs !== null) {
          paintProgress(pendingSeekMs);
        }
      },
      audioEventOptions
    );
    element.addEventListener(
      "seeked",
      () => {
        if (!isActive() || source !== "local") return;
        pendingSeekMs = null;
        pendingSeekRatio = null;
        if (!isDragging) paintProgress(audio.currentTime * 1000);
        saveMusicState();
      },
      audioEventOptions
    );
    element.addEventListener(
      "timeupdate",
      () => {
        if (!isActive()) return;
        if (!isDragging && pendingSeekMs === null) {
          paintProgress(audio.currentTime * 1000);
          saveMusicState();
        }
      },
      audioEventOptions
    );
    element.addEventListener(
      "error",
      () => {
        if (!isActive()) {
          if (element === preloadAudio) {
            preloadAudio = null;
            preloadSrc = "";
          }
          return;
        }
        if (source !== "local") return;
        const track = tracks[playbackIndex];
        if (track) {
          fallbackLocalToSpotify(track, isPlaying, positionMs / 1000);
        }
      },
      audioEventOptions
    );
  };

  wireLocalAudio = bindLocalAudio;
  bindLocalAudio(audio);

  const canStartDeckDrag = (target: EventTarget | null) =>
    !(target instanceof Element) ||
    !target.closest("button, a, input, [role='slider'], [role='button']");

  const deckCardAtPoint = (clientX: number, clientY: number) => {
    const hit = document.elementFromPoint(clientX, clientY);
    if (!(hit instanceof Element)) return null;
    const card = hit.closest<HTMLElement>("[data-np-card], .np-clone");
    return card && deckCards.includes(card) ? card : null;
  };

  // While a deck slide is running, the physical buttons move with their card.
  // Keep the settled control hit areas active so a rapid click burst still
  // reaches the current front card's control instead of falling through to
  // the card surface or being lost.
  stack.addEventListener(
    "pointerdown",
    event => {
      if (event.button !== 0 || (!springing && !deckTween)) return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          "button, a, input, [role='slider'], [role='button']"
        )
      ) {
        return;
      }
      const hit = deckProxyRects.find(
        rect =>
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
      );
      if (!hit) return;
      event.preventDefault();
      event.stopPropagation();
      deckProxyPointerId = event.pointerId;
      deckProxySelector = hit.selector;
      deckProxyDownX = event.clientX;
      deckProxyDownY = event.clientY;
      deckProxyMoved = false;
      try {
        stack.setPointerCapture?.(event.pointerId);
      } catch {
        /* pointer may already be gone */
      }
    },
    { capture: true }
  );

  stack.addEventListener(
    "pointermove",
    event => {
      if (event.pointerId !== deckProxyPointerId) return;
      if (
        Math.hypot(
          event.clientX - deckProxyDownX,
          event.clientY - deckProxyDownY
        ) > 8
      ) {
        deckProxyMoved = true;
      }
    },
    { capture: true }
  );

  const endDeckProxyClick = (event: PointerEvent) => {
    if (event.pointerId !== deckProxyPointerId) return;
    const selector = deckProxySelector;
    const shouldClick = event.type === "pointerup" && !deckProxyMoved;
    deckProxyPointerId = -1;
    deckProxySelector = "";
    try {
      if (stack.hasPointerCapture?.(event.pointerId)) {
        stack.releasePointerCapture(event.pointerId);
      }
    } catch {
      /* capture may already be released */
    }
    if (!shouldClick) return;
    event.preventDefault();
    event.stopPropagation();
    activeCard.querySelector<HTMLButtonElement>(selector)?.click();
  };

  stack.addEventListener("pointerup", endDeckProxyClick, { capture: true });
  stack.addEventListener("pointercancel", endDeckProxyClick, { capture: true });
  stack.addEventListener("lostpointercapture", event => {
    if (event.pointerId === deckProxyPointerId) {
      deckProxyPointerId = -1;
      deckProxySelector = "";
    }
  });

  stack.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !canStartDeckDrag(event.target)) return;
    if (draggingDeck) return;
    if (visibleCount < 2) return;
    if (!deckCardAtPoint(event.clientX, event.clientY)) return;

    event.preventDefault();
    const animating = springing || deckTween !== null;
    if (animating) {
      // Defer grabbing the moving stack until the pointer actually travels;
      // a plain tap must not freeze an in-flight card slide.
      dragPointerId = event.pointerId;
      dragStartY = event.clientY;
      dragStartOffset = deckOffset;
      deckProxy.offset = deckOffset;
      dragLastRaw = deckOffset;
      dragLastTime = performance.now();
      dragVelocity = 0;
      deckTarget = deckOffset;
      deckDownTarget = event.target;
      deckDownTime = performance.now();
      deckTapCandidate = false;
      deckMoved = false;
      deckDragPending = true;
      try {
        stack.setPointerCapture?.(event.pointerId);
      } catch {
        /* pointer may already be gone */
      }
      return;
    }

    killDeckTween();
    draggingDeck = true;
    springing = false;
    pendingMoves.length = 0;
    dragPointerId = event.pointerId;
    dragStartY = event.clientY;
    dragStartOffset = deckOffset;
    deckProxy.offset = deckOffset;
    dragLastRaw = deckOffset;
    dragLastTime = performance.now();
    dragVelocity = 0;
    deckTarget = deckOffset;
    deckDownTarget = event.target;
    deckDownTime = performance.now();
    deckTapCandidate =
      event.target instanceof Element &&
      Boolean(event.target.closest("[data-np-card], .np-clone"));
    deckMoved = false;

    try {
      stack.setPointerCapture?.(event.pointerId);
    } catch {
      /* pointer may already be gone on very fast taps */
    }
    renderDeck();
  });

  stack.addEventListener("pointermove", event => {
    if (deckDragPending && event.pointerId === dragPointerId) {
      if (Math.abs(event.clientY - dragStartY) <= 6) return;
      deckDragPending = false;
      killDeckTween();
      draggingDeck = true;
      springing = false;
      pendingMoves.length = 0;
      dragStartY = event.clientY;
      dragStartOffset = deckOffset;
      deckProxy.offset = deckOffset;
      dragLastRaw = deckOffset;
      dragLastTime = performance.now();
      dragVelocity = 0;
      deckTarget = deckOffset;
      deckMoved = true;
      renderDeck();
      return;
    }
    if (!draggingDeck || event.pointerId !== dragPointerId) return;

    const height = deckCardHeight || getCardHeight();
    if (!height) return;

    const now = performance.now();
    const dt = Math.max(8, now - dragLastTime);
    const raw = dragStartOffset + (event.clientY - dragStartY) / height;

    dragVelocity = (raw - dragLastRaw) / dt;
    dragLastRaw = raw;
    dragLastTime = now;

    if (Math.abs(event.clientY - dragStartY) > 6) deckMoved = true;

    deckOffset = clampDrag(raw);
    deckTarget = deckOffset;
    if (deckTarget < 0) preparePreviousCard();
    else restorePreparedPreviousCard();
    renderDeck();
  });

  const endDeckDrag = (event: PointerEvent) => {
    if (deckDragPending && event.pointerId === dragPointerId) {
      deckDragPending = false;
      dragPointerId = -1;
      try {
        if (stack.hasPointerCapture?.(event.pointerId)) {
          stack.releasePointerCapture(event.pointerId);
        }
      } catch {
        /* capture may already be released */
      }
      return;
    }
    if (!draggingDeck || event.pointerId !== dragPointerId) return;
    draggingDeck = false;
    dragPointerId = -1;

    try {
      if (stack.hasPointerCapture?.(event.pointerId)) {
        stack.releasePointerCapture(event.pointerId);
      }
    } catch {
      /* capture may have been released by the browser */
    }

    const wasTap =
      event.type === "pointerup" &&
      deckTapCandidate &&
      !deckMoved &&
      performance.now() - deckDownTime < 500;
    const tapTarget = deckDownTarget instanceof Element ? deckDownTarget : null;
    deckTapCandidate = false;
    deckDownTarget = null;

    const cancelled = event.type !== "pointerup";
    if (cancelled || performance.now() - dragLastTime > 90) dragVelocity = 0;
    const projected = deckOffset + dragVelocity * 200;
    let target = 0;
    if (!cancelled) {
      if (projected > 0.5) target = 1;
      else if (projected < -0.5) target = -1;
    }

    animateDeckTo(target, cancelled ? 0 : dragVelocity * 1000);

    if (!wasTap || !tapTarget) return;

    const pressedCard = tapTarget.closest<HTMLElement>(
      "[data-np-card], .np-clone"
    );
    const pressedRole = pressedCard ? deckCards.indexOf(pressedCard) : -1;

    if (pressedRole === 0) {
      openExpanded();
    } else if (pressedRole === 1) {
      requestMove(1);
    } else if (pressedRole === 2) {
      requestMove(1);
      requestMove(1);
    }
    // The deepest card (role 3) intentionally stays inert on hover/click;
    // it still participates in the drag gesture.
  };

  stack.addEventListener("pointerup", endDeckDrag);
  stack.addEventListener("pointercancel", endDeckDrag);
  stack.addEventListener("lostpointercapture", event => {
    if (
      (draggingDeck || deckDragPending) &&
      event.pointerId === dragPointerId
    ) {
      endDeckDrag(event as PointerEvent);
    }
  });

  root.addEventListener(
    "wheel",
    event => {
      if (!deckCardAtPoint(event.clientX, event.clientY)) return;
      event.preventDefault();
      if (visibleCount < 2) return;

      if (wheelLocked) {
        window.clearTimeout(wheelUnlockTimer);
        wheelUnlockTimer = window.setTimeout(() => {
          wheelLocked = false;
          wheelAccum = 0;
        }, 220);
        return;
      }

      wheelAccum += event.deltaY;
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        if (Math.abs(wheelAccum) >= 24) {
          requestMove(wheelAccum > 0 ? -1 : 1);
        }
        wheelAccum = 0;
        wheelLocked = true;
        wheelUnlockTimer = window.setTimeout(() => {
          wheelLocked = false;
        }, 220);
      }, 90);
    },
    { passive: false }
  );

  const bindSeekControl = (
    seek: HTMLElement,
    card: HTMLElement,
    getTrackIndex: () => number,
    canUse: () => boolean
  ) => {
    const finish = (event: PointerEvent, commit: boolean) => {
      if (!isDragging || event.pointerId !== seekPointerId) return;
      const trackIndex = getTrackIndex();
      const ratio = ratioFromPointer(event, seek);
      const valid = commit && canUse();
      isDragging = false;
      seekPointerId = -1;
      delete seek.dataset.dragging;
      try {
        if (seek.hasPointerCapture?.(event.pointerId)) {
          seek.releasePointerCapture(event.pointerId);
        }
      } catch {
        /* capture may already be released */
      }

      if (valid) seekToTrackRatio(trackIndex, ratio);
      else restoreSeekPreview(card, trackIndex);
    };

    seek.addEventListener("pointerdown", event => {
      if (event.button !== 0 || isDragging) return;
      if (!canUse()) return;
      event.preventDefault();
      event.stopPropagation();
      isDragging = true;
      seekPointerId = event.pointerId;
      seek.dataset.dragging = "true";
      try {
        seek.setPointerCapture?.(event.pointerId);
      } catch {
        /* pointer may already be gone on a very fast tap */
      }
      const trackIndex = getTrackIndex();
      const ratio = ratioFromPointer(event, seek);
      if (trackIndex === playbackIndex) {
        paintProgress(ratio * durationMs);
      } else {
        paintSeekPreview(card, trackIndex, ratio);
      }
    });

    seek.addEventListener("pointermove", event => {
      if (!isDragging || event.pointerId !== seekPointerId || !canUse()) {
        return;
      }
      const trackIndex = getTrackIndex();
      const ratio = ratioFromPointer(event, seek);
      if (trackIndex === playbackIndex) {
        paintProgress(ratio * durationMs);
      } else {
        paintSeekPreview(card, trackIndex, ratio);
      }
    });

    seek.addEventListener("pointerup", event => finish(event, true));
    seek.addEventListener("pointercancel", event => finish(event, false));
    seek.addEventListener("lostpointercapture", event => {
      if (isDragging && event.pointerId === seekPointerId) {
        finish(event, false);
      }
    });
    seek.addEventListener("keydown", event => {
      if (!canUse()) return;
      const trackIndex = getTrackIndex();
      const isCurrent = trackIndex === playbackIndex;
      const totalMs = isCurrent
        ? durationMs
        : (tracks[trackIndex]?.duration ?? 0) * 1000;
      let next = isCurrent ? positionMs / 1000 : 0;
      if (event.key === "ArrowRight") next += 5;
      else if (event.key === "ArrowLeft") next -= 5;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = totalMs / 1000;
      else return;

      event.preventDefault();
      const nextMs = clamp(next * 1000, 0, Math.max(totalMs, 0));
      if (isCurrent) seekToSeconds(nextMs / 1000);
      else seekToTrackRatio(trackIndex, totalMs > 0 ? nextMs / totalMs : 0);
    });
  };

  // ── Per-card controls ─────────────────────────────────────────
  const wireCard = (card: HTMLElement) => {
    const body = getBody(card);
    if (!body) return;

    const toggle = body.querySelector<HTMLButtonElement>("[data-np-toggle]");
    const prevButton = body.querySelector<HTMLButtonElement>("[data-np-prev]");
    const nextButton = body.querySelector<HTMLButtonElement>("[data-np-next]");
    const restartButton =
      body.querySelector<HTMLButtonElement>("[data-np-restart]");
    const modeButton = body.querySelector<HTMLButtonElement>("[data-np-mode]");
    const seek = body.querySelector<HTMLElement>("[data-np-seek]");

    const cardIndex = () => cardTrackIndex(card);
    toggle?.addEventListener("click", () => {
      if (card !== activeCard) return;
      togglePlayback(cardIndex());
    });
    prevButton?.addEventListener("click", () => {
      if (card !== activeCard) return;
      previousTrack();
    });
    nextButton?.addEventListener("click", () => {
      if (card !== activeCard) return;
      nextTrack();
    });
    restartButton?.addEventListener("click", () => {
      if (card !== activeCard) return;
      restartTrack(cardIndex());
    });
    modeButton?.addEventListener("click", () => {
      if (card !== activeCard) return;
      const order = ["order", "repeat", "shuffle"] as const;
      const next = order[(order.indexOf(playMode) + 1) % order.length]!;
      setMode(next);
    });

    if (seek) {
      bindSeekControl(seek, card, cardIndex, () => card === activeCard);
    }
  };

  deckCards.forEach(wireCard);

  // ── Expanded nine-card carousel ───────────────────────────────
  type ExpandedCard = { el: HTMLElement; trackIndex: number };

  let expandedStage: HTMLElement | null = null;
  let expandedWheel: HTMLElement | null = null;
  let expandedCards: ExpandedCard[] = [];
  let expandedOpen = false;
  let expandedClosing = false;
  let expandedCenter = 0;
  let expandedBaseW = 0;
  let expandedBaseH = 0;
  let expandedCenterScale = 1.2;
  let expandedStep = 70;
  let expandedBelowSteps: number[] = [];
  let expandedWheelShift = 0;
  let expandedCloseTimer = 0;
  let expandedReturnFocus: HTMLElement | null = null;
  let expandedPreviousOverflow = "";
  let expandedPreviousRootOverflow = "";
  let expandedPreviousRootWidth = "";
  let expandedPreviousScrollbarGutter = "";
  let expandedFly: HTMLElement | null = null;
  let expandedInteractionReady = false;
  let expandedRevealTimers: number[] = [];
  let expandedRevealAnimations: Animation[] = [];
  let expandedSuppressClickUntil = 0;
  let expandedSuppressOpeningClick = false;
  let expandedOpeningClickTimer = 0;
  let expandedMobileDrag = false;
  let expandedMobileMoved = false;
  let expandedMobileTriggered = false;
  let expandedMobileStartY = 0;
  let expandedMobileStartX = 0;
  let expandedMobileLastY = 0;
  let expandedMobileLastTime = 0;
  let expandedMobileVelocity = 0;
  let expandedMobileAxis: "pending" | "vertical" | "horizontal" = "pending";
  let expandedMobilePointer = -1;
  let deckSyncTimer = 0;
  const expandedCompactQuery = window.matchMedia("(max-width: 860px)");
  let expandedCoversWarmed = false;
  let deckReturnFinals: Array<{
    card: HTMLElement;
    opacity: string;
    filter: string;
  }> = [];

  const settleDeck = () => {
    killDeckTween();
    draggingDeck = false;
    dragPointerId = -1;
    deckDragPending = false;
    restorePreparedPreviousCard();
    deckOffset = 0;
    deckTarget = 0;
    springing = false;
    deckProxy.offset = 0;
    pendingMoves.length = 0;
    renderDeck();
  };

  const expandedTargetRect = () => {
    const width = expandedBaseW * expandedCenterScale;
    const height = expandedBaseH * expandedCenterScale;
    return {
      left: (window.innerWidth - width) / 2,
      top: (window.innerHeight - height) / 2,
      width,
      height,
    };
  };

  const warmExpandedCovers = () => {
    if (expandedCoversWarmed) return;
    expandedCoversWarmed = true;
    tracks.forEach(track => {
      const image = new Image();
      image.decoding = "async";
      image.src = track.cover;
      void image.decode?.().catch(() => {
        /* the card image will still load normally */
      });
    });
  };

  const syncPendingDeckWindow = () => {
    window.clearTimeout(deckSyncTimer);
    deckSyncTimer = 0;
    if (deckPendingCenter === null) return;

    const target = deckPendingCenter;
    deckPendingCenter = null;
    index = target;
    applyDeckWindowContent();
    setActiveCard(frontDeckCard());
    deckCards.forEach(paintCard);
    syncStageHeight();
    syncLocalPreload(180);
  };

  const scheduleDeckWindowSync = () => {
    window.clearTimeout(deckSyncTimer);
    if (!expandedOpen || expandedClosing || deckPendingCenter === null) return;

    // Let the visible carousel settle first. This work happens off the current
    // gesture path and only touches the hidden footer deck.
    deckSyncTimer = window.setTimeout(() => {
      if (!expandedOpen || expandedClosing) return;
      deckSyncTimer = 0;
      syncPendingDeckWindow();
    }, 420);
  };

  const makeFlyCard = (trackIndex: number) => {
    const fly = serverCard.cloneNode(true) as HTMLElement;
    fly.classList.add("np-fly-card");
    fly.removeAttribute("data-np-card");
    fly.removeAttribute("data-np-role");
    fly.removeAttribute("data-np-track-index");
    fly.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
    const body = getBody(fly);
    if (body) {
      body.setAttribute("inert", "");
      body.setAttribute("aria-hidden", "true");
    }
    applyCardContent(fly, tracks[trackIndex]!, trackIndex);
    const flySeek = fly.querySelector<HTMLElement>("[data-np-seek]");
    const flyCurrent = fly.querySelector<HTMLElement>("[data-np-current]");
    const flyRatio = durationMs > 0 ? positionMs / durationMs : 0;
    flySeek?.style.setProperty("--np-p", `${flyRatio * 100}%`);
    if (flyCurrent) flyCurrent.textContent = formatTime(positionMs);
    fly.style.transform = "";
    fly.style.opacity = "";
    fly.style.filter = "";
    fly.style.zIndex = "";
    return fly;
  };

  const createExpanded = () => {
    if (expandedDialog) return;
    let wheelAccum = 0;

    const astroScope = serverCard
      .getAttributeNames()
      .find(name => name.startsWith("data-astro-cid-"));
    const scope = (el: Element) => {
      if (astroScope) el.setAttribute(astroScope, "");
    };

    const dialog = document.createElement("dialog");
    dialog.className = "np-expand";
    dialog.tabIndex = -1;
    dialog.setAttribute("aria-label", "Music cards");
    scope(dialog);

    const glass = document.createElement("div");
    glass.className = "np-expand-glass";
    scope(glass);

    const stage = document.createElement("div");
    stage.className = "np-expand-stage";
    scope(stage);

    const wheel = document.createElement("div");
    wheel.className = "np-expand-wheel";
    wheel.tabIndex = 0;
    wheel.setAttribute("role", "slider");
    wheel.setAttribute("aria-label", "Music carousel");
    wheel.setAttribute("aria-valuemin", "0");
    wheel.setAttribute("aria-valuemax", String(tracks.length - 1));
    scope(wheel);

    const viewport = document.createElement("div");
    viewport.className = "np-wheel-viewport";
    scope(viewport);

    const tickLayer = document.createElement("div");
    tickLayer.className = "np-wheel-ticks";
    scope(tickLayer);
    viewport.appendChild(tickLayer);

    const wheelPointer = document.createElement("span");
    wheelPointer.className = "np-wheel-pointer";
    wheelPointer.setAttribute("aria-hidden", "true");
    scope(wheelPointer);

    wheel.append(viewport, wheelPointer);

    const halo = document.createElement("div");
    halo.className = "np-expand-halo";
    scope(halo);

    let wheelDragging = false;
    let wheelDragStartY = 0;
    let wheelDragStartCenter = 0;
    let wheelDragStep = 0;

    wheel.addEventListener("pointerdown", event => {
      if (!expandedOpen || expandedClosing || !expandedInteractionReady) return;
      event.preventDefault();
      event.stopPropagation();
      wheelDragging = true;
      wheelDragStartY = event.clientY;
      wheelDragStartCenter = expandedCenter;
      wheelDragStep = 0;
      wheel.classList.add("is-dragging");
      try {
        wheel.setPointerCapture?.(event.pointerId);
      } catch {
        /* pointer may already be gone */
      }
    });

    wheel.addEventListener("pointermove", event => {
      if (!wheelDragging) return;
      const step = Math.trunc((event.clientY - wheelDragStartY) / 22);
      if (step === wheelDragStep) return;
      wheelDragStep = step;
      selectExpanded(wheelDragStartCenter - step);
    });

    const endWheelDrag = (event: PointerEvent) => {
      if (!wheelDragging) return;
      wheelDragging = false;
      wheel.classList.remove("is-dragging");
      try {
        if (wheel.hasPointerCapture?.(event.pointerId)) {
          wheel.releasePointerCapture(event.pointerId);
        }
      } catch {
        /* capture may already be released */
      }
    };

    wheel.addEventListener("pointerup", endWheelDrag);
    wheel.addEventListener("pointercancel", endWheelDrag);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "np-expand-close";
    close.setAttribute("aria-label", "Close");
    close.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    scope(close);

    const hint = document.createElement("p");
    hint.className = "np-expand-hint";
    hint.textContent = "↑ ↓ · ESC";
    scope(hint);

    dialog.append(glass, halo, stage, wheel, close, hint);

    close.addEventListener("click", () => closeExpanded());
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      if (!expandedClosing) closeExpanded();
    });
    dialog.addEventListener(
      "pointerdown",
      event => {
        if (!expandedOpen || !expandedClosing || event.button !== 0) return;
        const within = (rect: DOMRect) =>
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom;
        const flyRect = expandedFly?.getBoundingClientRect();
        const cardRect = activeCard.getBoundingClientRect();
        if ((flyRect && within(flyRect)) || within(cardRect)) {
          event.preventDefault();
          event.stopPropagation();
          openExpanded();
        }
      },
      { capture: true, signal: lifecycle.signal }
    );
    dialog.addEventListener("keydown", event => {
      if (!expandedOpen || expandedClosing || !expandedInteractionReady) return;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        return;
      }

      if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        selectExpanded(expandedCenter + 1);
      } else if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        selectExpanded(expandedCenter - 1);
      }
    });

    let cardWheelUntil = 0;

    dialog.addEventListener(
      "wheel",
      event => {
        if (!expandedOpen || expandedClosing) return;
        event.preventDefault();
        if (!expandedInteractionReady) return;

        const target = event.target instanceof Element ? event.target : null;
        const wheelRect = expandedWheel?.getBoundingClientRect();
        const centerCard = expandedCards.find(
          item => item.el.dataset.center === "true"
        )?.el;
        const centerRect = centerCard?.getBoundingClientRect();
        const x = event.clientX;
        const overWheel = Boolean(target?.closest(".np-expand-wheel"));
        const overCard = Boolean(target?.closest(".np-expand-card"));
        const rightZone =
          overWheel || Boolean(wheelRect && x >= wheelRect.left - 4);

        if (overCard) {
          const now = performance.now();
          const discrete =
            Math.abs(event.deltaY) >= 40 ||
            event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL;
          if (discrete) {
            cardWheelUntil = now + 80;
            selectExpanded(expandedCenter - Math.sign(event.deltaY));
          } else if (now >= cardWheelUntil) {
            cardWheelUntil = now + 260;
            selectExpanded(expandedCenter - Math.sign(event.deltaY));
          }
          return;
        }

        if (rightZone) {
          wheelAccum += event.deltaY;
          const step = Math.trunc(wheelAccum / 22);
          if (!step) return;
          wheelAccum -= step * 22;
          selectExpanded(expandedCenter - Math.max(-3, Math.min(3, step)));
          return;
        }

        if (centerRect && x < centerRect.left) {
          wheelAccum = 0;
          return;
        }
        if (!event.deltaY) return;
        wheelAccum = 0;

        const now = performance.now();
        const discrete =
          Math.abs(event.deltaY) >= 40 ||
          event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL;

        if (discrete) {
          cardWheelUntil = now + 80;
          selectExpanded(expandedCenter - Math.sign(event.deltaY));
          return;
        }

        if (now < cardWheelUntil) return;
        cardWheelUntil = now + 260;
        selectExpanded(expandedCenter - Math.sign(event.deltaY));
      },
      { passive: false }
    );

    document.addEventListener(
      "keydown",
      event => {
        if (!expandedOpen) return;
        if (
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "a"
        ) {
          event.preventDefault();
        }
      },
      { signal: lifecycle.signal }
    );

    expandedDialog = dialog;
    expandedStage = stage;
    expandedWheel = wheel;

    expandedCards = tracks.map((track, trackIndex) => {
      const el = serverCard.cloneNode(true) as HTMLElement;
      el.classList.add("np-expand-card");
      el.removeAttribute("data-np-card");
      el.removeAttribute("data-np-role");
      el.removeAttribute("data-np-track-index");
      el.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));

      const body = getBody(el);
      if (body) {
        body.setAttribute("inert", "");
        body.setAttribute("aria-hidden", "true");
      }
      applyCardContent(el, track, trackIndex);
      const expandedCover =
        el.querySelector<HTMLImageElement>("[data-np-cover]");
      if (expandedCover) {
        expandedCover.loading = "eager";
        expandedCover.decoding = "async";
      }
      el.dataset.npExpandOffset = "0";

      const isCenter = () =>
        expandedOpen &&
        !expandedClosing &&
        expandedInteractionReady &&
        Number(el.dataset.npExpandOffset || "0") === 0;

      const wireButton = (selector: string, action: () => void) => {
        const button = body?.querySelector<HTMLButtonElement>(selector);
        button?.addEventListener("click", event => {
          if (!isCenter()) return;
          event.stopPropagation();
          action();
        });
      };

      wireButton("[data-np-toggle]", () => togglePlayback(expandedCenter));
      wireButton("[data-np-prev]", () =>
        skipPlayback(-1, expandedCenter, isPlaying)
      );
      wireButton("[data-np-next]", () =>
        skipPlayback(1, expandedCenter, isPlaying)
      );
      wireButton("[data-np-restart]", () => restartTrack(expandedCenter));
      wireButton("[data-np-mode]", () => {
        const order = ["order", "repeat", "shuffle"] as const;
        const next = order[(order.indexOf(playMode) + 1) % order.length]!;
        setMode(next);
      });

      const expandedSeek = body?.querySelector<HTMLElement>("[data-np-seek]");
      if (expandedSeek) {
        bindSeekControl(expandedSeek, el, () => trackIndex, isCenter);
      }

      el.addEventListener("click", () => {
        if (!expandedInteractionReady) return;
        if (!expandedOpen || expandedClosing) return;
        const offset = Number(el.dataset.npExpandOffset || "0");
        if (offset === 0 || Math.abs(offset) > 3) return;
        selectExpanded(trackIndex);
      });
      el.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        if (!expandedInteractionReady) return;
        if (!expandedOpen || expandedClosing) return;
        const offset = Number(el.dataset.npExpandOffset || "0");
        if (offset === 0 || Math.abs(offset) > 3) return;
        event.preventDefault();
        selectExpanded(trackIndex);
      });

      stage.appendChild(el);
      return { el, trackIndex };
    });

    const resetExpandedSwipe = () => {
      expandedMobileDrag = false;
      expandedMobileMoved = false;
      expandedMobileTriggered = false;
      expandedMobileAxis = "pending";
      expandedMobilePointer = -1;
      expandedMobileVelocity = 0;
    };

    dialog.addEventListener(
      "pointerdown",
      event => {
        if (event.button !== 0) return;
        if (!expandedOpen || expandedClosing || !expandedInteractionReady)
          return;
        // A fresh press on the expanded surface is a real user interaction,
        // not the click synthesized by the gesture that opened the dialog.
        expandedSuppressOpeningClick = false;
        const target = event.target;
        // Sliders and the carousel wheel own their gestures. Buttons remain
        // eligible: a tap activates them, while a vertical drag becomes a
        // full-surface card swipe.
        if (
          target instanceof Element &&
          target.closest(
            "input, textarea, select, [role='slider'], [data-np-seek], .np-expand-wheel"
          )
        ) {
          return;
        }

        // Touch and pen gestures work anywhere on the expanded surface. Keep
        // large-screen mouse dragging limited to the focused card as before.
        const fullSurfaceGesture =
          event.pointerType !== "mouse" || window.innerWidth <= 860;
        if (!fullSurfaceGesture) {
          const centerCard = expandedCards.find(
            item => item.trackIndex === expandedCenter
          )?.el;
          const bounds = centerCard?.getBoundingClientRect();
          if (
            !bounds ||
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          ) {
            return;
          }
        }

        expandedMobileDrag = true;
        expandedMobileMoved = false;
        expandedMobileTriggered = false;
        expandedMobileAxis = "pending";
        expandedMobilePointer = event.pointerId;
        expandedMobileStartY = event.clientY;
        expandedMobileStartX = event.clientX;
        expandedMobileLastY = event.clientY;
        expandedMobileLastTime = event.timeStamp;
        expandedMobileVelocity = 0;
      },
      { passive: true }
    );

    dialog.addEventListener(
      "pointermove",
      event => {
        if (!expandedMobileDrag || event.pointerId !== expandedMobilePointer)
          return;

        const dy = event.clientY - expandedMobileStartY;
        const dx = event.clientX - expandedMobileStartX;

        if (expandedMobileAxis === "pending") {
          if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
          expandedMobileAxis =
            Math.abs(dy) >= Math.abs(dx) ? "vertical" : "horizontal";
          if (expandedMobileAxis === "horizontal") {
            // Horizontal movement belongs to the content under the finger.
            resetExpandedSwipe();
            return;
          }
        }

        if (expandedMobileAxis !== "vertical") return;

        if (!expandedMobileMoved) {
          expandedMobileMoved = true;
          // A swipe must not become a control-button click when the finger
          // eventually lifts.
          expandedSuppressClickUntil = performance.now() + 650;
        }

        const dt = Math.max(1, event.timeStamp - expandedMobileLastTime);
        const instantVelocity = (event.clientY - expandedMobileLastY) / dt;
        expandedMobileVelocity =
          expandedMobileVelocity * 0.58 + instantVelocity * 0.42;
        expandedMobileLastY = event.clientY;
        expandedMobileLastTime = event.timeStamp;

        if (event.cancelable) event.preventDefault();
      },
      { passive: false }
    );

    const endExpandedSwipe = (event: PointerEvent) => {
      if (!expandedMobileDrag || event.pointerId !== expandedMobilePointer)
        return;

      const cancelled = event.type === "pointercancel";
      const dy = event.clientY - expandedMobileStartY;
      const recent =
        event.timeStamp - expandedMobileLastTime < 90
          ? expandedMobileVelocity
          : 0;
      const threshold = Math.min(52, Math.max(36, window.innerHeight * 0.052));
      const dragged = Math.abs(dy) >= threshold;
      const flicked = Math.abs(recent) >= 0.52 && Math.abs(dy) >= 18;
      const moved = expandedMobileMoved || expandedMobileAxis === "vertical";
      const shouldSuppressClick = moved || expandedMobileTriggered;

      if (
        !cancelled &&
        expandedMobileAxis === "vertical" &&
        (dragged || flicked)
      ) {
        // Move the carousel with the finger: an upward swipe brings the card
        // below into focus, while a downward swipe brings the one above down.
        selectExpanded(expandedCenter + (dy < 0 ? -1 : 1));
        expandedMobileTriggered = true;
      }

      resetExpandedSwipe();
      if (shouldSuppressClick) {
        expandedSuppressClickUntil = performance.now() + 450;
      }
    };

    dialog.addEventListener("pointerup", endExpandedSwipe);
    dialog.addEventListener("pointercancel", endExpandedSwipe);

    dialog.addEventListener(
      "click",
      event => {
        if (
          !expandedSuppressOpeningClick &&
          performance.now() >= expandedSuppressClickUntil
        ) {
          return;
        }
        expandedSuppressOpeningClick = false;
        // A swipe that began on a control button must not also trigger that
        // button when the finger lifts.
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      },
      { capture: true }
    );

    const host = document.getElementById("np-expand-host");
    const persistId = host?.getAttribute("data-astro-transition-persist");
    if (host && persistId) {
      dialog.setAttribute("data-astro-transition-persist", persistId);
      host.replaceWith(dialog);
    } else {
      document.body.appendChild(dialog);
    }
  };

  const measureExpanded = () => {
    const compact = expandedCompactQuery.matches;
    expandedBaseW = compact
      ? Math.min(Math.max(window.innerWidth - 48, 272), 336)
      : serverCard.offsetWidth || 480;
    expandedCenterScale = compact
      ? 1
      : clamp(
          Math.min(window.innerWidth * 0.94, 940) / expandedBaseW,
          1.02,
          1.3
        );

    if (compact) {
      expandedCards.forEach(({ el }) => el.style.removeProperty("zoom"));
      expandedDialog?.style.removeProperty("--np-expand-h");
    }
    expandedStage?.style.setProperty("--np-expand-w", `${expandedBaseW}px`);
    expandedBaseH = compact
      ? expandedCards.find(item => item.trackIndex === expandedCenter)?.el
          .offsetHeight ||
        serverCard.offsetHeight ||
        200
      : serverCard.offsetHeight || 200;

    const outerHalf = (expandedBaseH * expandedCenterScale * 0.56) / 2;
    const maxHalf = window.innerHeight * 0.43;
    expandedStep = clamp((maxHalf - outerHalf) / 4, 36, 88);
    const centerHeight = expandedBaseH * expandedCenterScale;
    expandedBelowSteps = [0.86, 1.2, 1.46, 1.68].map(
      factor => factor * centerHeight
    );

    if (expandedWheel) {
      const half = (expandedBaseW * expandedCenterScale) / 2;
      const wheelWidth = expandedWheel.offsetWidth || 36;
      const idealLeft = window.innerWidth / 2 + half + 50;
      const maxLeft = window.innerWidth - wheelWidth - 16;
      const fits = idealLeft <= maxLeft;
      // Keep the indicator fully on screen; hide it when the card leaves no
      // room instead of letting the ticks get clipped by the viewport.
      expandedWheel.style.left = `${fits ? idealLeft : maxLeft}px`;
      expandedWheel.style.opacity = fits ? "" : "0";
      expandedWheel.style.pointerEvents = fits ? "" : "none";
    }

    expandedDialog?.style.setProperty("--np-expand-h", `${expandedBaseH}px`);
  };

  const renderExpanded = () => {
    if (!expandedStage) return;

    const count = tracks.length;
    const compact = expandedCompactQuery.matches;
    const visibleRadius = 4;
    const scaleFactors = [1, 0.9, 0.78, 0.66, 0.56];
    const opacityFactors = [1, 0.94, 0.74, 0.48, 0.24];
    const blurFactors = [0, 0.8, 2.2, 4.2, 7];

    expandedCards.forEach(({ el, trackIndex }) => {
      let offset = trackIndex - expandedCenter;
      if (offset > count / 2) offset -= count;
      if (offset < -count / 2) offset += count;

      const abs = Math.abs(offset);
      if (abs > visibleRadius) {
        el.hidden = true;
        el.dataset.clickable = "false";
        el.tabIndex = -1;
        return;
      }

      el.hidden = false;
      if (abs === 0 || expandedInteractionReady) {
        el.style.visibility = "visible";
        el.removeAttribute("aria-hidden");
      }
      const sign = Math.sign(offset);
      const scale = scaleFactors[abs]!;
      const angle = sign * abs * 7;
      const offsetY =
        offset === 0
          ? 0
          : offset > 0
            ? -offset * expandedStep
            : (expandedBelowSteps[abs - 1] ?? 0);

      // Mobile cards are laid out at their final width and only move through
      // translate/scale. Avoid zoom, CSS filters and 3D rotations there: their
      // combination forces repeated raster tiles and causes visible seams.
      if (compact) {
        el.style.removeProperty("zoom");
        el.style.transform = `translate(-50%, -50%) translate3d(0, ${offsetY}px, 0) scale(${scale})`;
      } else {
        el.style.zoom = String(expandedCenterScale);
        const zoom = expandedCenterScale || 1;
        el.style.transform = `translate(-50%, -50%) translateY(${
          offsetY / zoom
        }px) translateZ(${(-abs * 18) / zoom}px) rotateX(${angle}deg) scale(${scale})`;
      }
      el.style.opacity = String(opacityFactors[abs]!);
      el.style.filter =
        compact || abs === 0
          ? "none"
          : blurFactors[abs]! > 0.01
            ? `blur(${blurFactors[abs]}px)`
            : "none";
      el.style.zIndex = abs === 0 ? "50" : String(Math.max(1, 50 - offset));
      el.dataset.npExpandOffset = String(offset);

      const clickable = abs >= 1 && abs <= 3;
      el.dataset.clickable = String(clickable);
      el.dataset.center = String(abs === 0);
      el.style.pointerEvents = clickable || abs === 0 ? "auto" : "none";
      el.tabIndex = clickable ? 0 : -1;
      el.setAttribute("role", clickable ? "button" : "group");

      if (clickable) {
        const track = tracks[trackIndex]!;
        el.setAttribute("aria-label", `${track.title} — ${track.artist}`);
      } else {
        el.removeAttribute("aria-label");
      }

      const body = getBody(el);
      if (body) {
        const isCenter = abs === 0 && expandedInteractionReady;
        body.toggleAttribute("inert", !isCenter);
        if (isCenter) body.removeAttribute("aria-hidden");
        else body.setAttribute("aria-hidden", "true");
      }
    });

    expandedWheel?.setAttribute("aria-valuenow", String(expandedCenter));
    captureExpandedFinals();
  };

  type ExpandedFinalStyle = {
    transform: string;
    opacity: string;
    filter: string;
    zIndex: string;
  };
  const expandedFinalStyles = new Map<HTMLElement, ExpandedFinalStyle>();

  const captureExpandedFinals = () => {
    expandedFinalStyles.clear();
    expandedCards.forEach(({ el }) => {
      expandedFinalStyles.set(el, {
        transform: el.style.transform,
        opacity: el.style.opacity || "1",
        filter: el.style.filter || "none",
        zIndex: el.style.zIndex || "50",
      });
    });
  };

  const hideExpandedForIntro = () => {
    const compact = expandedCompactQuery.matches;
    expandedCards.forEach(({ el }) => {
      el.style.visibility = "hidden";
      el.style.opacity = "0";
      el.style.filter = compact ? "none" : "blur(7px)";
      el.tabIndex = -1;
      el.setAttribute("aria-hidden", "true");
      const body = getBody(el);
      body?.setAttribute("inert", "");
      body?.setAttribute("aria-hidden", "true");
    });
  };

  const showExpandedCenter = () => {
    const center = expandedCards.find(
      item => item.trackIndex === expandedCenter
    );
    if (!center) return;
    const final = expandedFinalStyles.get(center.el);
    center.el.style.visibility = "visible";
    center.el.style.opacity = final?.opacity ?? "1";
    center.el.style.filter = "none";
    center.el.style.zIndex = "50";
    center.el.tabIndex = -1;
    center.el.removeAttribute("aria-hidden");
  };

  const setExpandedCenterInteractive = (active: boolean) => {
    const center = expandedCards.find(
      item => item.trackIndex === expandedCenter
    );
    if (!center) return;
    const body = getBody(center.el);
    body?.toggleAttribute("inert", !active);
    if (active) body?.removeAttribute("aria-hidden");
    else body?.setAttribute("aria-hidden", "true");
  };

  const revealExpandedPair = (distance: number) => {
    const centerTransform = `translate(-50%, -50%) translateY(0px) translateZ(0px) rotateX(0deg) scale(0.96)`;

    expandedCards.forEach(({ el }) => {
      if (Math.abs(Number(el.dataset.npExpandOffset || "0")) !== distance)
        return;
      const final = expandedFinalStyles.get(el);
      if (!final) return;

      el.style.visibility = "visible";
      el.style.opacity = final.opacity;
      el.style.filter = final.filter;
      el.style.transform = final.transform;
      el.style.zIndex = final.zIndex;
      el.tabIndex = distance <= 3 ? 0 : -1;
      el.removeAttribute("aria-hidden");

      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const revealAnimation = el.animate(
          [
            {
              transform: centerTransform,
              opacity: 0,
              filter: "blur(7px)",
            },
            {
              transform: final.transform,
              opacity: Number(final.opacity),
              filter: final.filter === "none" ? "blur(0px)" : final.filter,
            },
          ],
          {
            duration: 340,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            fill: "backwards",
          }
        );
        expandedRevealAnimations.push(revealAnimation);
      }
    });
  };

  const cancelExpandedRevealEffects = () => {
    expandedRevealTimers.forEach(timer => window.clearTimeout(timer));
    expandedRevealTimers = [];
    expandedRevealAnimations.forEach(animation => animation.cancel());
    expandedRevealAnimations = [];
  };

  const clearExpandedTimers = () => {
    cancelExpandedRevealEffects();
    window.clearTimeout(expandedCloseTimer);
    window.clearTimeout(expandedOpeningClickTimer);
    window.clearTimeout(deckSyncTimer);
    deckSyncTimer = 0;
  };

  const finishExpandedReveal = () => {
    if (!expandedOpen || expandedClosing) return;
    expandedInteractionReady = true;
    setExpandedCenterInteractive(true);
    expandedDialog?.setAttribute("data-ready", "true");
    expandedDialog?.classList.remove("is-opening");
    expandedDialog?.classList.add("is-wheel-ready", "is-ui-ready");
  };

  const revealExpandedRing = () => {
    if (expandedCompactQuery.matches) return;
    expandedRevealTimers.push(
      window.setTimeout(() => revealExpandedPair(1), 40)
    );
    expandedRevealTimers.push(
      window.setTimeout(() => revealExpandedPair(2), 105)
    );
    expandedRevealTimers.push(
      window.setTimeout(() => revealExpandedPair(3), 170)
    );
    expandedRevealTimers.push(
      window.setTimeout(() => revealExpandedPair(4), 235)
    );
  };

  const shiftExpandedWheel = (delta: number) => {
    if (!expandedWheel || !delta) return;
    const tickLayer =
      expandedWheel.querySelector<HTMLElement>(".np-wheel-ticks");
    if (!tickLayer) return;
    const tickGap = 5;
    expandedWheelShift -= delta * tickGap;
    tickLayer.style.setProperty("--np-wheel-shift", `${expandedWheelShift}px`);
  };

  function applyExpandedCenter(target: number) {
    const count = tracks.length;
    if (!count) return;
    const next = ((target % count) + count) % count;
    const previous = expandedCenter;
    let delta = next - previous;
    if (delta > count / 2) delta -= count;
    if (delta < -count / 2) delta += count;
    expandedCenter = next;
    playGearSwitch();
    shiftExpandedWheel(delta);
    cancelExpandedRevealEffects();
    setDeckWindow(next);
    renderExpanded();
    scheduleDeckWindowSync();
  }

  const selectExpanded = (trackIndex: number) => {
    if (!expandedOpen || expandedClosing || !expandedInteractionReady) return;
    const count = tracks.length;
    if (!count) return;

    const next = ((trackIndex % count) + count) % count;
    if (next === expandedCenter) return;
    applyExpandedCenter(next);
  };

  const syncExpandedProgress = () => {
    paintAllCards();
  };

  let expandedFlight: gsap.core.Timeline | null = null;

  const killExpandedFlight = () => {
    if (!expandedFlight) return;
    expandedFlight.kill();
    expandedFlight = null;
  };

  const positionFly = (
    fly: HTMLElement,
    rect: { left: number; top: number; width: number }
  ) => {
    const width = expandedBaseW || rect.width || 1;
    fly.style.left = `${rect.left}px`;
    fly.style.top = `${rect.top}px`;
    fly.style.width = `${width}px`;
    gsap.set(fly, {
      x: 0,
      y: 0,
      scale: rect.width / width,
    });
  };

  const animateExpandedFly = (
    fly: HTMLElement,
    targetRect: { left: number; top: number; width: number },
    onComplete: () => void,
    options?: { fadeIn?: boolean; duration?: number }
  ) => {
    killExpandedFlight();
    const baseLeft = Number.parseFloat(fly.style.left) || 0;
    const baseTop = Number.parseFloat(fly.style.top) || 0;
    const width = expandedBaseW || 1;
    const x = targetRect.left - baseLeft;
    const y = targetRect.top - baseTop;
    const scale = targetRect.width / width;
    const currentX = Number(gsap.getProperty(fly, "x")) || 0;
    const currentY = Number(gsap.getProperty(fly, "y")) || 0;
    const currentScale = Number(gsap.getProperty(fly, "scale")) || 1;
    const travel = Math.hypot(
      x - currentX,
      y - currentY,
      (scale - currentScale) * width
    );
    const reduce = prefersReducedMotion();
    const duration =
      options?.duration ??
      (reduce ? 0 : Math.max(0.2, Math.min(0.44, 0.2 + travel / 1300)));

    const flight: gsap.core.Timeline = gsap.timeline({
      onComplete: () => {
        if (expandedFlight !== flight) return;
        expandedFlight = null;
        onComplete();
      },
    });
    if (reduce || duration === 0) {
      flight.set(fly, { x, y, scale, opacity: 1, duration: 0 });
    } else {
      if (options?.fadeIn) {
        flight.to(fly, { opacity: 1, duration: 0.18, ease: "power1.out" }, 0);
      }
      flight.to(fly, { x, y, scale, duration, ease: "power3.out" }, 0);
    }
    expandedFlight = flight;
  };

  const finishExpandedOpen = (fly: HTMLElement) => {
    const dialog = expandedDialog;
    if (!dialog || expandedFly !== fly) return;
    const centerCard = expandedCards.find(
      item => item.trackIndex === expandedCenter
    )?.el;
    if (centerCard) centerCard.style.transition = "none";
    showExpandedCenter();
    dialog.classList.add("is-open");
    window.requestAnimationFrame(() => {
      if (expandedFly !== fly || !expandedOpen || expandedClosing) {
        centerCard?.style.removeProperty("transition");
        return;
      }
      fly.remove();
      expandedFly = null;
      dialog.classList.remove("is-opening");
      finishExpandedReveal();
      if (centerCard) {
        window.requestAnimationFrame(() => {
          centerCard.style.removeProperty("transition");
        });
      }
      expandedRevealTimers.push(
        window.setTimeout(() => revealExpandedRing(), 20)
      );
    });
  };

  // Pressing the returning card while it closes reverses the active flight
  // from its current presentation value instead of creating a second card at
  // the centre or footer.
  const resumeExpandedOpen = () => {
    const dialog = expandedDialog;
    if (!dialog || !expandedOpen || !expandedClosing) return;
    expandedClosing = false;
    clearExpandedTimers();
    expandedSuppressOpeningClick = false;
    deckReturnFinals.forEach(entry => {
      entry.card.style.opacity = entry.opacity;
      entry.card.style.filter = entry.filter;
    });
    deckReturnFinals = [];
    delete root!.dataset.npReturning;
    dialog.classList.remove("is-closing");

    if (expandedCompactQuery.matches) {
      expandedCards.forEach(({ el }) => {
        if (el.hidden) return;
        el.style.visibility = "visible";
        el.removeAttribute("aria-hidden");
      });
      showExpandedCenter();
      finishExpandedReveal();
      dialog.classList.add("is-open");
      return;
    }

    const fly = expandedFly;
    if (!fly) {
      expandedOpen = false;
      expandedClosing = false;
      openExpanded();
      return;
    }

    const center = expandedCards.find(
      item => item.trackIndex === expandedCenter
    );
    const target = center
      ? center.el.getBoundingClientRect()
      : expandedTargetRect();
    dialog.classList.add("is-opening", "is-open");
    animateExpandedFly(fly, target, () => finishExpandedOpen(fly));
  };

  function openExpanded() {
    if (expandedOpen && expandedClosing) {
      resumeExpandedOpen();
      return;
    }
    if (expandedOpen) return;
    warmExpandedCovers();
    void prefetchAllLyrics();

    deckSuspended = false;
    settleDeck();
    // The expanded centre must come from the card that is actually on top of
    // the collapsed deck, not from a potentially stale browsed index.
    setActiveCard(frontDeckCard());
    deckSuspended = true;
    createExpanded();
    if (!expandedDialog || !expandedStage) {
      deckSuspended = false;
      return;
    }

    clearExpandedTimers();
    if (root!.dataset.npReturning === "true") {
      delete root!.dataset.npReturning;
      deckReturnFinals = [];
    }
    measureExpanded();
    expandedCenter = index;
    expandedWheelShift = 0;
    expandedWheel
      ?.querySelector<HTMLElement>(".np-wheel-ticks")
      ?.style.setProperty("--np-wheel-shift", "0px");
    expandedInteractionReady = false;
    renderExpanded();
    captureExpandedFinals();
    const compact = expandedCompactQuery.matches;
    if (!compact) hideExpandedForIntro();
    syncExpandedProgress();

    expandedReturnFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    expandedPreviousRootOverflow = document.documentElement.style.overflow;
    expandedPreviousScrollbarGutter =
      document.documentElement.style.scrollbarGutter;
    expandedPreviousOverflow = document.body.style.overflow;
    expandedPreviousRootWidth = document.documentElement.style.width;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      document.documentElement.style.scrollbarGutter = "auto";
      document.documentElement.style.width = `calc(100% - ${scrollbarWidth}px)`;
    }
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    expandedOpen = true;

    expandedDialog.classList.remove(
      "is-open",
      "is-closing",
      "is-opening",
      "is-wheel-ready",
      "is-ui-ready"
    );
    expandedDialog.classList.add("is-opening");
    expandedDialog.classList.toggle("is-playing", isPlaying);
    expandedDialog.removeAttribute("data-ready");
    const hint = expandedDialog.querySelector<HTMLElement>(".np-expand-hint");
    if (hint) {
      hint.textContent = window.matchMedia("(max-width: 860px)").matches
        ? "SWIPE · TAP ×"
        : "↑ ↓ · ESC";
    }
    // Touch input emits a click after the opening pointerup. The expanded
    // surface is interactive by then, so that synthetic click can land on a
    // neighbouring stack card and replace the just-synced centre. Suppress
    // only that opening click on mobile; desktop keeps its existing timing.
    window.clearTimeout(expandedOpeningClickTimer);
    expandedSuppressOpeningClick = false;
    if (compact) {
      expandedSuppressOpeningClick = true;
      expandedOpeningClickTimer = window.setTimeout(() => {
        expandedSuppressOpeningClick = false;
      }, 700);
    }
    if (!expandedDialog.open) expandedDialog.showModal();
    expandedDialog.focus({ preventScroll: true });

    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (compact) {
      const dialog = expandedDialog;
      expandedCards.forEach(({ el }) => {
        const final = expandedFinalStyles.get(el);
        el.style.visibility = "visible";
        if (final) {
          el.style.opacity = final.opacity;
          el.style.filter = final.filter;
          el.style.transform = final.transform;
          el.style.zIndex = final.zIndex;
        }
        el.removeAttribute("aria-hidden");
      });
      showExpandedCenter();
      finishExpandedReveal();
      window.setTimeout(() => {
        if (expandedOpen && !expandedClosing) {
          dialog.classList.remove("is-opening");
          dialog.classList.add("is-open");
        }
      }, 16);
      return;
    }

    if (reduce) {
      expandedDialog.classList.add("is-open");
      expandedCards.forEach(({ el }) => {
        const final = expandedFinalStyles.get(el);
        if (!final) return;
        el.style.visibility = "visible";
        el.style.opacity = final.opacity;
        el.style.filter = final.filter;
        el.style.transform = final.transform;
        el.style.zIndex = final.zIndex;
        el.removeAttribute("aria-hidden");
      });
      showExpandedCenter();
      expandedDialog.setAttribute("data-ready", "true");
      expandedInteractionReady = true;
      setExpandedCenterInteractive(true);
      expandedDialog.classList.remove("is-opening");
      expandedDialog.classList.add("is-wheel-ready", "is-ui-ready");
      return;
    }

    const source = activeCard.getBoundingClientRect();
    const centerCard = expandedCards.find(
      item => item.trackIndex === expandedCenter
    )?.el;
    const target = centerCard
      ? centerCard.getBoundingClientRect()
      : expandedTargetRect();
    const fly = makeFlyCard(index);
    positionFly(fly, source);
    gsap.set(fly, { opacity: 0 });

    expandedDialog.appendChild(fly);
    expandedFly = fly;

    requestAnimationFrame(() => {
      if (expandedFly !== fly || !expandedOpen || expandedClosing) return;
      expandedDialog?.classList.add("is-open");
      animateExpandedFly(fly, target, () => finishExpandedOpen(fly), {
        fadeIn: true,
        duration: 0.44,
      });
    });
  }

  function closeExpanded() {
    if (!expandedOpen || expandedClosing) return;
    expandedClosing = true;
    expandedSuppressOpeningClick = false;
    expandedInteractionReady = false;
    deckSuspended = true;
    setExpandedCenterInteractive(false);
    clearExpandedTimers();
    expandedMobileDrag = false;
    expandedMobileMoved = false;
    expandedMobileTriggered = false;
    expandedMobileAxis = "pending";
    expandedMobilePointer = -1;
    expandedMobileVelocity = 0;
    expandedDialog?.classList.remove("is-opening");
    killExpandedFlight();

    const dialog = expandedDialog;
    if (!dialog) {
      expandedOpen = false;
      expandedClosing = false;
      document.body.style.overflow = expandedPreviousOverflow;
      document.documentElement.style.overflow = expandedPreviousRootOverflow;
      document.documentElement.style.width = expandedPreviousRootWidth;
      document.documentElement.style.scrollbarGutter =
        expandedPreviousScrollbarGutter;
      return;
    }

    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    window.clearTimeout(deckSyncTimer);
    deckSyncTimer = 0;
    if (deckPendingCenter !== null) {
      // A close can happen before the idle sync window; flush the already
      // selected track immediately and let the return reuse those cards.
      syncPendingDeckWindow();
    } else {
      setActiveCard(frontDeckCard());
    }

    deckSuspended = false;
    measureDeck();
    renderDeck();
    deckSuspended = true;

    const finishClose = () => {
      window.clearTimeout(expandedCloseTimer);
      killExpandedFlight();
      expandedFly?.remove();
      expandedFly = null;
      if (dialog.open) dialog.close();
      dialog.classList.remove(
        "is-open",
        "is-closing",
        "is-opening",
        "is-wheel-ready",
        "is-ui-ready"
      );
      dialog.removeAttribute("data-ready");
      expandedCards.forEach(({ el }) => {
        if (el.style.visibility === "hidden") el.style.visibility = "";
      });
      document.body.style.overflow = expandedPreviousOverflow;
      document.documentElement.style.overflow = expandedPreviousRootOverflow;
      document.documentElement.style.width = expandedPreviousRootWidth;
      document.documentElement.style.scrollbarGutter =
        expandedPreviousScrollbarGutter;
      expandedOpen = false;
      expandedClosing = false;
      expandedReturnFocus?.focus({ preventScroll: true });
      expandedReturnFocus = null;
      delete root!.dataset.npReturning;
      deckReturnFinals.forEach(entry => {
        entry.card.style.opacity = entry.opacity;
        entry.card.style.filter = entry.filter;
      });
      deckReturnFinals = [];
      // The deck was already rendered at the close start. Reapplying the same
      // transforms in the reveal frame forces another composite pass at the
      // exact moment the fly card is removed, which reads as a tiny reposition.
      deckSuspended = false;
    };

    const compact = expandedCompactQuery.matches;
    if (compact) {
      if (expandedFly) {
        expandedFly.remove();
        expandedFly = null;
      }
      dialog.classList.remove("is-open");
      dialog.classList.add("is-closing");
      if (reduce) {
        finishClose();
      } else {
        expandedCloseTimer = window.setTimeout(() => {
          if (expandedClosing) finishClose();
        }, 300);
      }
      return;
    }

    deckReturnFinals = deckCards.map(card => ({
      card,
      opacity: card.style.opacity || "1",
      filter: card.style.filter || "none",
    }));
    root!.dataset.npReturning = "true";
    deckCards.forEach(card => {
      card.style.opacity = "0";
      card.style.filter = "blur(2px)";
    });

    measureExpanded();
    const center = expandedCards.find(
      item => item.trackIndex === expandedCenter
    );
    const source = center
      ? center.el.getBoundingClientRect()
      : expandedTargetRect();
    const target = activeCard.getBoundingClientRect();
    let fly = expandedFly;
    const reusedFly = Boolean(fly);
    if (!fly) {
      fly = makeFlyCard(expandedCenter);
      positionFly(fly, source);
      if (center) center.el.style.visibility = "hidden";
      dialog.appendChild(fly);
      expandedFly = fly;
    } else {
      gsap.set(fly, { opacity: 1 });
      if (center) center.el.style.visibility = "hidden";
    }
    dialog.classList.remove("is-open");
    dialog.classList.add("is-closing");

    if (reduce) {
      finishClose();
      return;
    }

    const startReturn = () => {
      if (expandedFly !== fly || !expandedClosing) return;
      fly.classList.add("is-returning");
      animateExpandedFly(
        fly,
        target,
        () => {
          if (expandedFly === fly) finishClose();
        },
        reusedFly ? undefined : { duration: 0.34 }
      );
    };
    if (reusedFly) startReturn();
    else requestAnimationFrame(startReturn);
  }

  window.addEventListener(
    "resize",
    () => {
      if (!expandedOpen || expandedClosing) return;
      measureExpanded();
      renderExpanded();
      if (!expandedInteractionReady) captureExpandedFinals();
    },
    { signal: lifecycle.signal }
  );

  // ── Media keyboard shortcuts ──────────────────────────────────
  if (mediaKeysCleanup) mediaKeysCleanup.abort();
  mediaKeysCleanup = new AbortController();

  const isTypingTarget = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.isContentEditable);

  const hasBlockingOverlay = () => {
    if (expandedOpen) return true;
    const terminal = document.querySelector<HTMLElement>("[data-terminal]");
    if (terminal && !terminal.hidden) return true;
    const search = document.getElementById("search-modal");
    if (search && search.classList.contains("active")) return true;
    const shortcuts = document.querySelector<HTMLElement>("[data-shortcuts]");
    if (shortcuts && !shortcuts.hidden) return true;
    return false;
  };

  document.addEventListener(
    "keydown",
    event => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target) || hasBlockingOverlay()) return;

      if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        togglePlayback();
        return;
      }

      if (event.shiftKey && event.key === "ArrowLeft") {
        event.preventDefault();
        previousTrack();
        return;
      }

      if (event.shiftKey && event.key === "ArrowRight") {
        event.preventDefault();
        nextTrack();
      }
    },
    { signal: mediaKeysCleanup.signal }
  );

  // ── Initialise ────────────────────────────────────────────────
  void resolveRangeFriendlyAudioSources();
  setActiveCard(deckCards[0]!);
  setMode(playMode);

  if (liveState) {
    globalPlayer.started = true;
    if (source === "local" && audio.getAttribute("src")) {
      root.dataset.npSource = "local";
      positionMs = Number.isFinite(audio.currentTime)
        ? audio.currentTime * 1000
        : globalPlayer.positionMs;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        durationMs = audio.duration * 1000;
      }
      setPlaying(!audio.paused);
    } else if (source === "local") {
      loadPlaybackTrack(playbackIndex, false);
    } else {
      root.dataset.npSource = "spotify";
      positionMs = globalPlayer.positionMs;
      isPlaying = false;
      paintAllCards();
      const track = tracks[playbackIndex];
      if (track) {
        void connectSpotify(
          track,
          globalPlayer.playing,
          globalPlayer.positionMs / 1000
        );
      }
    }
  } else if (storedState) {
    if (source === "local") {
      loadPlaybackTrack(playbackIndex, false);
    } else {
      restorePending = false;
      positionMs = storedState.position * 1000;
      isPlaying = false;
      paintAllCards();
      const track = tracks[playbackIndex];
      if (track) {
        void connectSpotify(track, storedState.playing, storedState.position);
      }
    }
  } else {
    loadPlaybackTrack(0, false);
  }

  void ensureLyricsForTrack(playbackIndex);
  if (index !== playbackIndex) void ensureLyricsForTrack(index);

  paintDuration();
  paintProgress(positionMs);
  saveMusicState(true);
  syncStageHeight();
  measureDeck();
  renderDeck();

  // Locale switches update only the text and accessible labels of the
  // persisted player. Replacing the markup would recreate the deck, reset its
  // transforms and interrupt playback, so labels are applied in place.
  const applyMusicLabels = (next: Partial<MusicLabels>) => {
    labels = { ...labels, ...next };

    const setLabel = (node: HTMLElement | null, value: string) => {
      if (node && node.textContent !== value) node.textContent = value;
    };
    const setLabelAttr = (node: Element | null, value: string) => {
      if (node && node.getAttribute("aria-label") !== value) {
        node.setAttribute("aria-label", value);
      }
    };

    const applyToCard = (card: HTMLElement) => {
      setLabel(
        card.querySelector<HTMLElement>("[data-np-eyebrow]"),
        labels.eyebrow
      );
      const lyrics = card.querySelector<HTMLElement>("[data-np-lyrics]");
      if (lyrics && lyrics.title !== labels.lyricsSource) {
        lyrics.title = labels.lyricsSource;
      }
      setLabelAttr(card.querySelector("[data-np-link]"), labels.open);
      setLabelAttr(card.querySelector("[data-np-seek]"), labels.seek);
      setLabelAttr(card.querySelector("[data-np-prev]"), labels.previous);
      setLabelAttr(card.querySelector("[data-np-next]"), labels.next);
      setLabelAttr(card.querySelector("[data-np-restart]"), labels.restart);
    };

    if (root.getAttribute("aria-label") !== labels.eyebrow) {
      root.setAttribute("aria-label", labels.eyebrow);
    }

    deckCards.forEach(applyToCard);
    expandedCards.forEach(({ el }) => applyToCard(el));
    if (expandedFly) applyToCard(expandedFly);

    // Play/pause and mode labels depend on the live state, so repaint them
    // from the new labels instead of hard-coding the server defaults.
    deckCards.forEach(paintCardState);
    expandedCards.forEach(({ el }) => paintCardState(el));
    deckCards.forEach(card => paintCardLyrics(card, true));
    expandedCards.forEach(({ el }) => paintCardLyrics(el, true));
    if (expandedFly) paintCardLyrics(expandedFly, true);
    setMode(playMode);

    // Keep the inline JSON in sync in case the player is ever initialised
    // again (for example by a full reload or a page without persistence).
    const dataEl = (
      root.closest<HTMLElement>("#site-music-player") ?? root
    ).querySelector<HTMLScriptElement>("[data-np-data]");
    if (dataEl) dataEl.textContent = JSON.stringify({ tracks, labels });
  };

  root.addEventListener("blog-music:labels", event => {
    const next = (event as CustomEvent<Partial<MusicLabels>>).detail;
    if (next) applyMusicLabels(next);
  });

  applyMusicLabels({});

  let stageObserver: ResizeObserver | null = null;
  let warmObserver: IntersectionObserver | null = null;

  document.addEventListener(
    "astro:before-swap",
    event => {
      saveMusicState(true);

      // A locale switch only changes the surrounding page. Keep the mounted
      // player, deck transforms, open carousel and audio listeners untouched so
      // playback and the card layout survive the swap.
      if (
        localeOfPath(event.from.pathname) !== localeOfPath(event.to.pathname)
      ) {
        return;
      }

      clearExpandedTimers();
      killDeckTween();
      stopLocalProgressLoop();
      restorePreparedPreviousCard();
      window.clearTimeout(wheelTimer);
      window.clearTimeout(wheelUnlockTimer);
      wheelTimer = 0;
      wheelUnlockTimer = 0;
      deckDragPending = false;
      pendingMoves.length = 0;
      stageObserver?.disconnect();
      stageObserver = null;
      warmObserver?.disconnect();
      warmObserver = null;
      killExpandedFlight();
      if (expandedFly) {
        expandedFly.remove();
        expandedFly = null;
      }
      if (expandedDialog) {
        expandedDialog.classList.remove(
          "is-open",
          "is-closing",
          "is-wheel-ready",
          "is-ui-ready"
        );
        if (expandedDialog.open) expandedDialog.close();
        expandedDialog.remove();
        expandedDialog = null;
        expandedStage = null;
        expandedWheel = null;
        expandedCards = [];
        expandedFinalStyles.clear();
      }
      expandedOpen = false;
      expandedClosing = false;
      expandedInteractionReady = false;
      expandedWheelShift = 0;
      deckSuspended = false;
      deckPendingCenter = null;
      delete root!.dataset.npReturning;
      deckReturnFinals = [];
      document.body.style.overflow = expandedPreviousOverflow;
      document.documentElement.style.overflow = expandedPreviousRootOverflow;
      document.documentElement.style.width = expandedPreviousRootWidth;
      document.documentElement.style.scrollbarGutter =
        expandedPreviousScrollbarGutter;
      stopLocalPreload();
      // Stop any in-flight embed boot or delayed seek owned by this page.
      lifecycle.abort();
    },
    { signal: lifecycle.signal }
  );

  document.addEventListener("astro:after-swap", () => {
    if (!root.isConnected || !expandedOpen) return;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    // Persisting the dialog through the page swap can drop it from the top
    // layer in some browsers even though it is still `open`; restore the
    // modal state without rebuilding the carousel.
    if (
      expandedDialog &&
      expandedDialog.open &&
      !expandedDialog.matches(":modal")
    ) {
      try {
        expandedDialog.close();
        expandedDialog.showModal();
      } catch {
        /* the dialog may already be gone */
      }
    }
  });

  if ("ResizeObserver" in window) {
    stageObserver = new ResizeObserver(() => {
      if (deckSuspended) return;
      measureDeck();
      renderDeck();
    });
    stageObserver.observe(serverCard);
  }

  // Warm up Spotify and the cover art only when the card enters the viewport.
  if ("IntersectionObserver" in window) {
    warmObserver = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        warmObserver?.disconnect();
        warmObserver = null;
        const track = tracks[index];
        if (track && !track.isLocal) void connectSpotify(track, false);
        else syncLocalPreload(0);
        void prefetchAllLyrics();

        // Decode covers before the user browses, so switching cards does not
        // flash an empty or half-painted artwork.
        window.setTimeout(() => {
          tracks.forEach(entry => {
            const img = new Image();
            img.decoding = "async";
            img.src = entry.cover;
          });
        }, 250);
      },
      { rootMargin: "240px 0px" }
    );
    warmObserver.observe(root);
  }

  // ── Public API used by the hero terminal ──────────────────────
  window.__blogMusic = {
    tracks: tracks.map((track, trackIndex) => ({
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      lyrics: lyricsCache.get(trackIndex)?.lines.map(line => line.text) ?? [],
      isLocal: track.isLocal,
    })),
    getState,
    play: (nextIndex?: number) => {
      if (typeof nextIndex === "number" && tracks[nextIndex]) {
        const wasPlaying = isPlaying;
        jumpToTrack(nextIndex, wasPlaying);
        if (!wasPlaying) togglePlayback();
        return;
      }

      if (!isPlaying) togglePlayback();
    },
    pause: () => {
      if (source === "local") audio.pause();
      else spotifyController?.pause();
    },
    toggle: togglePlayback,
    next: nextTrack,
    previous: previousTrack,
    seek: seekToSeconds,
  };

  emitState();
};

document.addEventListener("astro:page-load", initNowPlaying);
window.addEventListener("pagehide", () => {
  const player = getGlobalMusicPlayer();
  try {
    sessionStorage.setItem(
      MUSIC_STATE_KEY,
      JSON.stringify({
        trackIndex: player.trackIndex,
        position: player.positionMs / 1000,
        playing: player.playing,
        mode: player.mode,
        browseIndex: player.browseIndex,
        source: player.source,
      })
    );
  } catch {
    /* storage can be unavailable */
  }
});
initNowPlaying();
