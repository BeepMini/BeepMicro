/**
 * Config slots keep the build compact while preserving readable source usage.
 *
 * The minifier shortens these constant names and leaves only numeric indexes.
 */
const CONFIG_LINE_WIDTH = 0;
const CONFIG_CANVAS_WIDTH = 1;
const CONFIG_CANVAS_HEIGHT = 2;
const CONFIG_RESOLUTION = 3;
const CONFIG_BACKGROUND = 4;
const CONFIG_GLOW_STRENGTH = 5;
const CONFIG_GLOW_BLUR = 6;
const CONFIG_GLOW_ALPHA = 7;
const CONFIG_TEXT_RENDERER = 8;
const CONFIG_TEXT_FONT = 9;
const CONFIG_CULL_BUFFER = 10;
const CONFIG_ZOOM = 11;
const CONFIG_UPDATE_RATE = 12;
const CONFIG_MAX_UPDATES_PER_FRAME = 13;
const CONFIG_SCREENSHOT_KEY = 14;
const CONFIG_GLOW_BLEND = 15;


/**
 * BeepMicro's tunable values, ordered by the config constants above.
 *
 * Source comments remain here for editing, while compact builds contain only
 * the array values and numeric slot accesses.
 */
( function( bm ) {

	bm.CONFIG = [
		1.5, // Default sharp vector stroke thickness in screen pixels.
		640, // Internal width for a canvas created by bm.init().
		360, // Internal 16:9 height for a canvas created by bm.init().
		2, // Physical pixels used for each logical game coordinate.
		'#050816', // Background used when Draw.clear() has no colour.
		1, // Normal glow multiplier; zero disables only the glow bloom.
		16, // Canvas shadow-blur radius used for vector glow.
		1, // Opacity of the additive glow stroke before GLOW_STRENGTH is applied.
		'vector', // Text backend used by Draw.text(): 'vector' or 'canvas'.
		'16px monospace', // Browser font used when TEXT_RENDERER is 'canvas'.
		32, // Extra logical pixels outside the canvas allowed before culling.
		1, // Centred world-camera scale; simulation units stay unchanged.
		60, // Fixed number of game updates run each second.
		5, // Maximum fixed updates processed after one slow display frame.
		'Digit0', // Keyboard code used by the optional screenshot module.
		'lighter', // Canvas blend mode used by all shadow-glow passes.
	];

} )( window.bm = window.bm || {} );
