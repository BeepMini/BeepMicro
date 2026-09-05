# BeepMicro tools

`vector-editor.html` is a standalone authoring tool for BeepMicro's native vector assets.

It supports a complete switchable glyph collection, integer-grid point editing,
multiple paths, custom registration points (including a `0,0` baseline preset
for fonts), mirroring, zoom, a glowing preview, byte counts, glyph naming,
local browser saves, safe JSON glyph-array import, and one complete font
export. The grid starts at a compact 16×16 cells, but each asset can use any
size from 2×2 through 64×64. Open it through the local web server used for the
project.

Paths begin with `[x, y]`. Later `[x, y]` entries are straight segments, while
`[controlX, controlY, endX, endY]` entries are native quadratic Bezier curves.
Select a straight segment's endpoint and use **Curve selected segment** to add
a curve, then drag the gold control handle. Curves are exported directly and
rendered by BeepMicro rather than converted into short straight lines.

Glyphs at the default `0,0` origin omit origin data from exports. Only custom origins are stored.

Each glyph has an **Advance width** control. It controls how far the text cursor
moves after that character. A space needs no paths: create a glyph named ` ` and
set its advance to the desired gap. The default advance of `3` is omitted from
exports to keep font data small. The editor copies a complete `font-data.js`
module, ready to replace the matching source file and rebuild.

`breakout-editor.html` is a compact painter for the Vector Breakout example's
eight-column levels. Paint coloured bricks and directional arrow bricks, then
copy its export as a new object in the game's `LEVELS` array. It saves the
current level in local storage and can load a previously exported JSON level
object for further editing.

`music-editor.html` shares the vector editor's dark interface and exports the
plain arrays used by `bm.Music.play()`. Select a track, draw notes in the
piano-roll, then preview, copy, or import the result. **Randomize & preview**
generates editable bass, chord, and melody songs in atmospheric, arcade,
racing, or shoot-em-up styles, with varied speed and phrase length. Songs use
8- or 16-step sections in simple forms such as A–A–B–A, so later sections bring
musical variation before the loop repeats. Generated songs resolve their final
notes to the opening root chord for a smoother loop. The tool is never part of
a game bundle; it saves its working project locally in the browser.
