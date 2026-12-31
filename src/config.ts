export const SITE = {
  website: "https://jdeng1999.github.io/",
  author: "J. Deng (邓佳)",
  profile:
    (typeof process !== "undefined" && process.env?.PUBLIC_SOCIAL_GITHUB) ||
    (import.meta.env?.PUBLIC_SOCIAL_GITHUB ?? ""), // set in .env
  desc: "一名 Java 后端开发者，记录技术实践、项目探索与个人成长。",
  title: "J. Deng (邓佳)",
  ogImage: "jdeng-og.png", // located in the public folder
  lightAndDarkMode: true,
  postPerIndex: 6,
  postPerPage: 12,
  scheduledPostMargin: 15 * 60 * 1000, // 15 minutes
  showArchives: true,
  showGalleries: true,
  showGalleriesInIndex: true, // Show galleries in the general paginated list (only if showGalleries is true)
  showBackButton: true, // show back button in post detail
  showTagsInCards: true, // show tag pills at the bottom of post cards
  showCoverImages: false, // show cover images (OG) in post cards (requires pnpm build in dev mode)
  indexPostsGrid: false, // show recent/featured posts in grid layout on the home page (like /posts page)
  heroTerminalPrompt: {
    prefix: "~", // highlighted part on the left
    path: "/ready-to-go", // central prompt text
    suffix: "$", // terminal symbol on the right
  },
  backdropEffects: {
    grain: true, // background visual noise layer
  },
  editPost: {
    enabled: true,
    text: "Edit this post",
    url: process.env.PUBLIC_EDIT_POST_URL ?? "", // set in .env
  },
  dynamicOgImage: true,
  dir: "ltr", // "rtl" | "auto"
  lang: "en", // html lang code. Set this empty and default will be "en"
  timezone: "Asia/Shanghai", // Default global timezone (IANA format) https://en.wikipedia.org/wiki/List_of_tz_database_time_zones
  introAudio: {
    enabled: false, // the hero/compact player is intentionally disabled; the footer music card is the only player
    // src: path to file (relative to /public or absolute URL). Example: "/intro.mp3" or "https://example.com/stream"
    src: "https://fluxfm.streamabc.net/flx-chillhop-mp3-128-8581707",
    // src: "/audio/intro-web.mp3",
    isStream: true, // true for radio/live stream URLs (example: https://fluxfm.streamabc.net/flx-chillhop-mp3-128-8581707)
    label: "LOFI", // display label in player
    duration: 30, // duration in seconds (used for local files, ignored on streams)
  },
  spotify: {
    enabled: true, // show/hide the custom music card in the footer
    // To give every visitor the full song (not just Spotify's 30s preview),
    // place the audio files in `public/audio/` and keep the `src` paths below.
    // If a local file is missing, that track falls back to Spotify's preview.
    // Lyrics come from LRCLIB. previewStart is the full-song offset encoded in
    // Spotify's audio-preview metadata, so preview progress can be mapped back
    // to the matching LRC timestamps without estimating anything.
    tracks: [
      {
        title: "遠走高飛",
        artist: "林憶蓮",
        album: "2001 蓮",
        cover:
          "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e027e1f3e6047aba831cd3b4a4f",
        url: "https://open.spotify.com/track/2JMNA26jO8Yp6hN54xvhAv",
        src: "/audio/01-yuan-zou-gao-fei.m4a",
        duration: 222, // fallback duration in seconds, refined by the player
        lyricsId: 36142220,
        lyricsOffsetMs: -700, // local master starts ~0.7s earlier than LRCLIB
        previewStart: 145.18982,
      },
      {
        title: "Bones",
        artist: "Low Roar",
        album: "Once in a Long, Long While...",
        cover:
          "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e0287986e804018697f14194ace",
        url: "https://open.spotify.com/track/6lt8Z886tMHpNqzOFWX8Yn",
        src: "/audio/02-bones.m4a",
        duration: 169,
        lyricsId: 6376826,
        previewStart: 105.09529,
      },
      {
        title: "孤星淚 (Live)",
        artist: "伍佰",
        album: '冬之火-"九重天"演唱會特選錄音專輯 (Live)',
        cover:
          "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e024cd0b7f87e01a3a9c22c5e9f",
        url: "https://open.spotify.com/track/5XRTanuorhcM0OwlzCRzrh",
        src: "/audio/03-gu-xing-lei-live.m4a",
        duration: 307,
        lyricsId: 16609106,
        lyricsOffsetMs: 1500, // local live master leads LRCLIB by ~1.5s
        previewStart: 121.82564,
      },
      {
        title: "Style",
        artist: "Taylor Swift",
        album: "1989",
        cover:
          "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e029abdf14e6058bd3903686148",
        url: "https://open.spotify.com/track/4lIxdJw6W3Fg4vUIYCB0S5",
        src: "/audio/04-style.m4a",
        duration: 231,
        lyricsId: 32108325,
        previewStart: 148.3933,
      },
      {
        title: "自由的你",
        artist: "鄧紫棋",
        album: "自由的你",
        cover:
          "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e0204fb26744f90018f52e6ebea",
        url: "https://open.spotify.com/track/2a3CGolEag3y3weurGvkLV",
        src: "/audio/05-zi-you-de-ni.m4a",
        duration: 296,
        lyricsId: 39571871,
        previewStart: null, // Spotify preview has no reliable start metadata.
      },
      {
        title: "Free Fall",
        artist: "The Workday Release",
        album: "City Lights",
        cover:
          "https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e0218d892ab43ab283f1431c70d",
        url: "https://open.spotify.com/track/2RAzz66MFzOVu7dk1K9czY",
        src: "/audio/06-free-fall.m4a",
        duration: 237,
        lyricsId: 5890615,
        previewStart: null, // Spotify preview has no reliable start metadata.
      },
      {
        title: "髮如雪",
        artist: "周杰倫",
        album: "11月的蕭邦",
        cover:
          "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e0252667a927da106f60947413a",
        url: "https://open.spotify.com/track/1jEAOrekJF0h2Rvf6mpCLd",
        src: "/audio/07-fa-ru-xue.m4a",
        duration: 301,
        lyricsId: 3050109,
        previewStart: 79.23267,
      },
      {
        title: "Moonlight Mile (2009 Mix)",
        artist: "The Rolling Stones",
        album: "Sticky Fingers (Remastered)",
        cover:
          "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02a1d9c9969f2a7ed27e449a3c",
        url: "https://open.spotify.com/track/3w7hnMNX4zVZeBJ6LisTjT",
        src: "/audio/08-moonlight-mile-2009-mix.m4a",
        duration: 357,
        lyricsId: 27100169,
        previewStart: 227.06708,
      },
      {
        title: "流年",
        artist: "王菲",
        album: "王菲2001",
        cover:
          "https://i.scdn.co/image/c192cf6b91d2983bea7d234bc9af42fbf63819f3",
        url: "https://open.spotify.com/track/7wL87unK7Vi96HM0I5vgB0",
        src: "/audio/09-liu-nian.m4a",
        duration: 276,
        lyricsId: 25287192,
        lyricsOffsetMs: -750, // local master runs ~0.75s ahead of LRCLIB
        previewStart: 100.34166,
      },
    ],
  },
  likes: {
    enabled: true, // show/hide the shared like button in the footer
    // Fallback total painted before the counter API answers (and the seed if
    // the remote key ever has to be recreated). Nudge it up now and then so a
    // first visit starts close to the live number.
    base: 3751,
  },
} as const;
