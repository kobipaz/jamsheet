# JamSheet
Turn your charts into a backing track.

- `public/` is the site (Cloudflare Pages: build command empty, output directory `public`).
- `src/jamsheet-src.html` is the app source; `src/sounds.json` built-in samples; `src/demo-songs.json` + `src/pages.json` the demo songs and their chart pages (generated, see below).
- Build: `python3 tools/build.py src/jamsheet-src.html src/pages.json src/sounds.json public/index.html`

## No hand-made songs (v25.17)
JamSheet is a tool: it loads any chart and makes the backing track. No song is written by hand anywhere in the code.
- The demo songs are the charts in `demo/charts/`, run through the app's own importer: `node tools/build_demo.mjs` (after a build) writes `src/demo-songs.json` and `src/pages.json`; build again. `demo/demo.json` lists the charts and the id each song keeps (saved settings and shows keep working). Make it `[]` to ship with no demo songs (the app then shows an empty page that points to Import charts).
- A wrong bar, chord or part is fixed in the importer (`src/chart-import.js`) or the playback rules so it is right for every future chart, then the demo songs are generated again. Never patch song data.
- `node tools/import_charts.mjs out.json <charts...>` runs the importer headless on any charts (regression check). `tests/charts/` holds more test charts (a MusicXML version, mixed meters, a rubato opening).
- Samples regenerate with `tools/samples/` (fluidsynth + FluidR3_GM.sf2, VCSL).

## Sound credits
- Drums, bass and guitars (nylon, steel, clean electric): FluidR3 GM SoundFont by Frank Wen, MIT license (`tools/samples/render_guitar.py`).
- Darbuka and riq: Versilian Community Sample Library (VCSL), CC0.

## Chart import (v23.5)
- `src/chart-import.js` (injected at `/*CHART_IMPORT*/` by `tools/build.py`) turns MusicXML/.mxl and text-based PDF charts into full songs: bars, chords with beat positions, sections, repeats, 1st/2nd endings, D.S./D.C./Coda/Fine unrolled into the play order, fermatas, tempo, key, meter, pickup, guide melody (MusicXML) and a suggested style.
- Imported songs are kept in the browser (`localStorage` `gd6_userSongs`); PDF page images in IndexedDB (`jamsheet` / `charts`). Show export/import carries imported songs to another device (without the page images).
- PDF reading uses pdf.js (`public/lib/pdfjs`, Apache-2.0, Mozilla), loaded only when a PDF is imported.

### v23.12: what the chart itself says
- **Changing meters**: every bar keeps its own meter (`song.bm = {bar:'6/8'}`); the song meter is the one most bars use. A bar in another meter plays that meter's rhythm (same genre), or a longer rhythm cut short (3/8 inside 6/8), or a plain generated one. The chart shows the meter on the bar where it changes; MIDI export writes the time signatures.
- **Written notes** (intros, fills, interludes) are read from the PDF (pitch from the staff position, clef, key signature and accidentals; rhythm from noteheads, flags, beams, dots and tuplets) or the MusicXML, and the Melodic instrument plays them as written (`song.wn`). Written chords also sound on the piano. The Melodic instrument no longer invents tunes in imported songs.
- **Band hits**: rhythm slashes with accents or strum arrows = the whole band plays only those hits (`song.hits`). **Held chords**: long (diamond) slashes = one sustained chord (`song.hold`). `%` bars repeat the bar before.
- **Pickup** (anacrusis): `song.pk` = its length in 16ths; it starts on the right beat inside the count-in.
- Tempo / style words over later lines (e.g. "Boléro ♩ = 95") change the tempo and the rhythm from that part on; key signatures at the start of every line are read, so key changes split sections.
- A PDF chart with no rhythm slashes at all is a lead sheet: its notes become the (optional, off by default) Guide melody.

## Acoustic version (v25.12, no drums since v25.14)
- Per song: `ST.aco` (the **Acoustic** button next to the variation buttons, or Song setup › Arrangement). Applies to every part of the song.
- No drums and no percussion. Accompaniment one variation lighter (B→A, C/D→B) and one dynamic step softer.
- Instruments (`bandEff`, `toneEff`): acoustic bass (tuba stays), acoustic piano, acoustic guitar (nylon for Latin, steel otherwise; fingerpicking / waltz strum added in pop, folk, blues and waltz styles without a guitar part), no organ or synth keys (strings stay). Saved band choices are not changed.
