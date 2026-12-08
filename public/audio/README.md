# Local music files

The footer music card is designed to play full tracks from local files, so that
every visitor gets the whole song instead of Spotify's 30-second preview.

Add your own legally obtained files here:

- Place any full-track files here.
- Keep the filenames referenced by `SITE.spotify.tracks[].src` in `src/config.ts`.

The paths are configured in `src/config.ts` under `SITE.spotify.tracks[].src`.
If a file is missing, that track gracefully falls back to the Spotify embed
(30-second preview for anonymous visitors).

The files are deliberately not committed to this repository because the songs
are copyrighted.
