# Local music files

The footer music card plays the bundled full tracks in this directory so that
every visitor gets the whole song instead of Spotify's 30-second preview.
The tracks are fast-start AAC/M4A files so playback can begin quickly over
slow mobile connections.

The filenames are referenced by `SITE.spotify.tracks[].src` in `src/config.ts`.
If a file is missing, that track gracefully falls back to the Spotify embed
(30-second preview for anonymous visitors).

Only add audio files that you are authorized to distribute with the site.
