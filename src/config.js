/**
 * BeepMicro's central configuration defaults.
 *
 * Change values on `bm.CONFIG` after loading BeepMicro and before starting a
 * game. Existing values are retained, so a game may also define `window.bm`
 * configuration before loading its chosen library bundle.
 */
( function( bm ) {

	bm.CONFIG = {
		/** Default sharp vector stroke thickness in screen pixels. */
		LINE_WIDTH: 1.5,
		/** Internal width for a canvas created by bm.init(). */
		CANVAS_WIDTH: 640,
		/** Internal 16:9 height for a canvas created by bm.init(). */
		CANVAS_HEIGHT: 360,
		/** Physical pixels used for each logical game coordinate. */
		RESOLUTION: 2,
		/** Background used when Draw.clear() is called without a colour. */
		BACKGROUND: '#050816',
		/** Normal glow multiplier; zero disables only the glow bloom. */
		GLOW_STRENGTH: 1,
		/** Blur radii layered together to produce the soft vector glow. */
		GLOW_BLURS: [ 3, 9, 18 ],
		/** Opacity of the glow layers before GLOW_STRENGTH is applied. */
		GLOW_ALPHA: 0.6,
		/** Fixed number of game updates run each second. */
		UPDATE_RATE: 60,
		/** Maximum fixed updates processed after one slow display frame. */
		MAX_UPDATES_PER_FRAME: 5,
		/** Keyboard code used by the optional screenshot module. */
		SCREENSHOT_KEY: 'Digit0',
		...bm.CONFIG,
	};

} )( window.bm = window.bm || {} );
