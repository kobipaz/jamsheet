# JamSheet
Turn your charts into a backing track.

- `public/` is the site (Cloudflare Pages: build command empty, output directory `public`).
- `src/jamsheet-src.html` is the app source; `src/pages.json` chart page images; `src/sounds.json` built-in samples.
- Build: `python3 tools/build.py src/jamsheet-src.html src/pages.json src/sounds.json public/index.html`
- Samples regenerate with `tools/samples/` (fluidsynth + FluidR3_GM.sf2, VCSL).

## Sound credits
- Drums, bass and guitars (nylon, steel, clean electric): FluidR3 GM SoundFont by Frank Wen, MIT license (`tools/samples/render_guitar.py`).
- Darbuka and riq: Versilian Community Sample Library (VCSL), CC0.

## Chart import (v23.5)
- `src/chart-import.js` (injected at `/*CHART_IMPORT*/` by `tools/build.py`) turns MusicXML/.mxl and text-based PDF charts into full songs: bars, chords with beat positions, sections, repeats, 1st/2nd endings, D.S./D.C./Coda/Fine unrolled into the play order, fermatas, tempo, key, meter, pickup, guide melody (MusicXML) and a suggested style.
- Imported songs are kept in the browser (`localStorage` `gd6_userSongs`); PDF page images in IndexedDB (`jamsheet` / `charts`). Show export/import carries imported songs to another device (without the page images).
- PDF reading uses pdf.js (`public/lib/pdfjs`, Apache-2.0, Mozilla), loaded only when a PDF is imported.
