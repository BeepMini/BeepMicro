# BeepMicro

BeepMicro is a tiny, modular JavaScript vector-game library for real-time arcade games.

## Build

Build the complete library:

```bash
npm run build
```

Build a tailored bundle. Dependencies are included automatically:

```bash
npm run build -- collision --out build/beepmicro.min.js
npm run build -- renderer input collision particles audio --out build/beepmicro.min.js
```

Custom builds require `--out`, keeping `dist/` reserved for the full
distributable library build.

Build directly from a game script. The builder scans ordinary `bm.Name` API
references, selects their supplying modules, and includes dependencies
automatically:

```bash
npm run build -- --game examples/invaders.js --out examples/build/beepmicro.min.js
```

Game builds require `--out` and write one compact JavaScript file at that
location. It contains both the selected BeepMicro modules and the game script,
minified together, so `dist/` remains reserved for normal library builds. The
command prints both the detected APIs and module order. The scan intentionally
only follows statically written references such as `bm.Draw` and `bm.Input`;
if a game accesses an API through `bm[ name ]`, use a normal explicit module
build.

The complete build writes `dist/beepmicro.js` and `dist/beepmicro.min.js`.
Source JSDoc and explanatory comments are removed from the compact output.

## Update and rendering flow

`bm.frame()` runs fixed game updates at 60Hz by default, then renders once per
display refresh. This keeps movement and collision consistent while allowing
fast displays to present more often. A maximum of five catch-up updates is run
after a slow frame, avoiding a runaway loop on a busy device.

```js
bm.CONFIG.UPDATE_RATE = 60;
bm.CONFIG.MAX_UPDATES_PER_FRAME = 5;
```

Scene-driven games receive this automatically: the active scene's `update(dt)`
is called for each fixed update and its `render()` is called for every display
frame. `bm.Core.interpolation` exposes the fraction before the next update for
future interpolation helpers.

## Screenshots

Build the optional screenshot module with `npm run build -- screenshot` to
press <kbd>0</kbd> and download the current canvas as a timestamped PNG. Change
`bm.CONFIG.SCREENSHOT_KEY` after loading the module if a game needs a different
shortcut. The complete bundle includes screenshots; tailored jam builds omit
them unless `bm.screenshot()` is used.

## Gamepad support

Standard gamepads work automatically with the common action names used by the
examples: D-pad or left stick for `left`, `right`, `up`, and `down`; A for
`fire`, `action`, `launch`, and `select`; and Start for `restart`. Custom actions can use
`bm.Input.bindGamepad()`.

## Vector line width

Vector strokes retain the same on-screen thickness as assets scale. The default
is 1.5 pixels and may be set globally or per draw:

```js
bm.CONFIG.LINE_WIDTH = 2;
bm.Draw.asset( ship, x, y, { scale: 4, width: 1 } );
```

## Configuration

All library defaults live in [src/config.js](src/config.js) and are available
through `bm.CONFIG`. For example, change the default clear colour for a game:

```js
bm.CONFIG.BACKGROUND = '#101020';
bm.Draw.clear();
```

`Draw.clear( '#101020' )` still overrides the background for one frame.

`CANVAS_WIDTH`, `CANVAS_HEIGHT`, and `RESOLUTION` define the default 640×360
logical game space and 2× physical output. When passing an existing `<canvas>`,
its width and height attributes provide the logical size unless `bm.init()`
receives explicit dimensions.

## Higher-resolution output

Keep game coordinates at 640×360 while rendering and screenshots use more
physical pixels with `resolution`. The default is `2`:

```js
bm.init( {
	canvas: document.querySelector( '#game' ),
	resolution: 2, // 1280×720 output, still using 640×360 game coordinates
} );
```

The engine does not set CSS dimensions: use your own stylesheet to make the
canvas fill its page, constrain it, or otherwise control its displayed size.

Use `bm.getWidth()` and `bm.getHeight()` (or `bm.Core.width` and
`bm.Core.height`) for logical game dimensions. The canvas's `width` and
`height` attributes report the physical output size.

`bm.Draw.textWidth( text, options )` returns the on-screen width of the
built-in vector font. It is useful when placing UI elements beside centred text.

## Ready-made vector shapes

The optional `shapes` module provides ordinary vector assets ready for drawing
or particles. They are especially handy for quick effects:

```js
bm.Particles.add( {
	asset: bm.Shapes.polygon( 5, 4 ),
	x: 320, y: 240, vx: 80, life: .5,
} );
```

Use `bm.Shapes.dot`, `bm.Shapes.line( length )`, `bm.Shapes.square( size )`,
`bm.Shapes.cross( size )`, or `bm.Shapes.polygon( sides, radius )`.

## Rotation

Rotate an asset around its registration point by supplying an angle in radians:

```js
bm.Draw.asset( ship, x, y, { angle: Math.PI / 2 } );
```

Set `originX` and `originY` when creating the asset to choose its rotation pivot.

## Pointer coordinates

Convert pointer events with `bm.pointerPosition(event)`. This accounts for CSS
canvas scaling and returns the game’s internal canvas coordinates.

## Vector fonts

BeepMicro's compact capitals font is included automatically with the renderer.
`bm.Draw.text()` always uses it, including existing UI in the example games;
Canvas text is not used. Text is converted to uppercase, and spaces simply use
the font's normal advance without drawing a glyph. Glyph dimensions and their
advances are calculated once when a font loads, so narrow characters such as
`I` naturally take less horizontal space. Set a glyph's `advance` explicitly
to override that result, for example for a space or decorative punctuation.

Create a custom capitals-only font with the fourth `bm.Font.create` argument
set to `true`. Its input text is converted to uppercase automatically:

```js
const font = bm.Font.create( glyphs, 3, 6, true );
```

## Vector destruction and screenshake

Shatter an asset into spinning, shrinking copies of its own line segments:

```js
bm.Particles.explode( ship, shipX, shipY, { colour: '#77e8ff', speed: 140 } );
bm.shake( 8, 0.2 );
```

`Particles.explode()` is supplied by the optional `particlesExplode` module;
ordinary `Particles.add()`, `update()`, and `draw()` effects only need
`particles`.

Fade all vector drawing together while preserving an individual asset's own
`alpha` option:

```js
bm.setAlpha( 0, 0.4 ); // Fade the current scene out over 0.4 seconds.
bm.setAlpha( 1 );      // Restore normal opacity immediately.
```

## Glow

Glow is always enabled: BeepMicro blurs the complete vector layer and adds it
behind the sharp artwork at the end of every rendered frame. Configure it once:

```js
bm.CONFIG.LINE_WIDTH = 1.5;
bm.CONFIG.GLOW_BLURS = [ 3, 9, 18 ];
bm.CONFIG.GLOW_ALPHA = 0.6;
```

Change it temporarily for gameplay feedback. Strength `1` is the configured
default; larger values make the bloom brighter and wider. `pulseGlow()` uses
its duration for the complete rise-and-return cycle:

```js
bm.setGlow( 1.8, 0.25 );
bm.pulseGlow( 3, 0.6 );
```

## Examples

Open the files in `examples/` through a local web server. Each is a focused
cookbook entry covering assets, input, collision, particles, glow controls,
vector fonts, audio, scenes, menus, and high scores. Complete games live in
the companion games workspace and use the same public APIs.

## High scores

Build the optional high-score module with `npm run build -- highscores`. It saves
sorted score tables in localStorage, draws them with `bm.Highscores.draw()`, and
keeps the standard arcade build fully local.

Remote hooks are available only when needed through the separate
`highscoresRemote` module. It retains `bm.Highscores.setRemoteHandlers()`,
`loadRemote()`, and `saveRemote()` without adding async service code to an
offline game.

Use `bm.Highscores.addPrompted( 'scores', score )` to request a player name
with the browser's built-in prompt before saving. Names are uppercased, limited
to five characters, and allow `A-Z`, `0-9`, and `! ? . @ # _ -`; cancelled or
empty entries are handled differently: Cancel does not save a score, while an
empty entered name uses `GUEST`.

## Scenes

Build the optional scene module with `npm run build -- scenes`. Register named
title, play, pause, or results screens with `bm.Scenes.add()`, then start the
scene-driven loop with `bm.Scenes.start( 'title' )`.

## Menus

The optional menu module provides small vertical menus for title and pause
screens. It needs the renderer and input modules, which the builder includes
automatically:

```js
bm.Input.bind( 'select', [ 'Enter', 'Space' ] );

const menu = bm.Menu.create( [
	{ label: 'PLAY', select: () => bm.Scenes.set( 'play' ) },
	{ label: 'HIGH SCORES', select: () => bm.Scenes.set( 'scores' ) },
] );

function updateTitle() {
	menu.update();
	bm.Input.endFrame();
}

function renderTitle() {
	bm.Draw.clear();
	menu.render();
}
```

The usual `up`, `down`, and `select` actions work with arrow keys/D-pad or
left stick/A (or Start). Rendered menu rows are tappable by default, including
when the canvas is CSS-scaled; use `enableTouch()` and `disableTouch()` when a
menu belongs to a scene. Build it with `npm run build -- menu`.
