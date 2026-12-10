# JamSheet
Turn your charts into a backing track.

- `public/` is the site (Cloudflare Pages: build command empty, output directory `public`).
- `src/jamsheet-src.html` is the app source; `src/pages.json` chart page images; `src/sounds.json` built-in samples.
- Build: `python3 tools/build.py src/jamsheet-src.html src/pages.json src/sounds.json public/index.html`
- Samples regenerate with `tools/samples/` (fluidsynth + FluidR3_GM.sf2, VCSL).

## Sound credits
- Drums and bass: FluidR3 GM SoundFont by Frank Wen, MIT license.
- Darbuka and riq: Versilian Community Sample Library (VCSL), CC0.
