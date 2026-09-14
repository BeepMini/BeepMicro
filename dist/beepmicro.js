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
		1, // Opacity of the glow stroke before GLOW_STRENGTH is applied.
		'vector', // Text backend used by Draw.text(): 'vector' or 'canvas'.
		'16px monospace', // Browser font used when TEXT_RENDERER is 'canvas'.
		32, // Extra logical pixels outside the canvas allowed before culling.
		1, // Centred world-camera scale; simulation units stay unchanged.
		60, // Fixed number of game updates run each second.
		5, // Maximum fixed updates processed after one slow display frame.
		'Digit0', // Keyboard code used by the optional screenshot module.
	];

} )( window.bm = window.bm || {} );


/*! BeepMicro v0.1.0 | MIT License */

/**
 * BeepMicro's shared public namespace.
 *
 * Every optional module adds one focused capability to this object. This lets
 * games include only the modules they need without creating many globals.
 */
const bm = window.bm = window.bm || {};

( function( bm ) {

	/**
	 * Canvas, timing, and real-time game-loop state.
	 */
	bm.Core = {};

	let canvas;
	let context;
	let updateHandler;
	let renderHandler;
	let running = false;
	let previousTime = 0;
	let accumulatedTime = 0;
	let previousTapTime = 0;


	/**
	 * Create a drawing canvas, or configure a canvas supplied by the game.
	 *
	 * @param {Object} [options={}] Canvas options
	 * @param {HTMLCanvasElement} [options.canvas] Existing canvas to use
	 * @param {number} [options.width=bm.CONFIG[CONFIG_CANVAS_WIDTH]] Logical canvas width in pixels
	 * @param {number} [options.height=bm.CONFIG[CONFIG_CANVAS_HEIGHT]] Logical canvas height in pixels
	 * @param {number} [options.resolution=bm.CONFIG[CONFIG_RESOLUTION]] Physical pixels per logical coordinate
	 * @param {HTMLElement} [options.container=document.body] Parent for a new canvas
	 * @returns {HTMLCanvasElement} The active game canvas
	 */
	bm.init = function( options = {} ) {

		const suppliedCanvas = options.canvas;
		const logicalWidth = options.width ?? ( suppliedCanvas ? suppliedCanvas.width : bm.CONFIG[ CONFIG_CANVAS_WIDTH ] );
		const logicalHeight = options.height ?? ( suppliedCanvas ? suppliedCanvas.height : bm.CONFIG[ CONFIG_CANVAS_HEIGHT ] );
		const resolution = Math.max( 1, Number( options.resolution ?? bm.CONFIG[ CONFIG_RESOLUTION ] ) || 1 );

		canvas = suppliedCanvas || document.createElement( 'canvas' );
		// Modern browsers use this to preserve ordinary single taps while disabling
		// the delayed double-tap zoom gesture on the game surface.
		canvas.style.touchAction = 'manipulation';
		canvas.addEventListener( 'touchend', preventDoubleTapZoom, { passive: false } );

		// The game always works in logical dimensions. Resolution increases only the
		// physical pixel buffer, giving sharper screenshots without changing game
		// coordinates, collision values, layout, or pointer positions.
		canvas.width = Math.round( logicalWidth * resolution );
		canvas.height = Math.round( logicalHeight * resolution );

		// Add a newly-created canvas to the requested parent element.
		if ( !canvas.parentNode ) {
			( options.container || document.body ).appendChild( canvas );
		}

		context = canvas.getContext( '2d' );
		context.lineCap = 'round';
		context.lineJoin = 'round';

		bm.Core.canvas = canvas;
		bm.Core.ctx = context;
		bm.Core.width = logicalWidth;
		bm.Core.height = logicalHeight;
		bm.Core.resolution = resolution;

		return canvas;

	};


	/**
	 * Return the logical game width, independent of output resolution.
	 *
	 * @returns {number} Width in game coordinates
	 */
	bm.getWidth = function() {

		return bm.Core.width;

	};


	/**
	 * Return the logical game height, independent of output resolution.
	 *
	 * @returns {number} Height in game coordinates
	 */
	bm.getHeight = function() {

		return bm.Core.height;

	};


	/**
	 * Start BeepMicro's fixed-update, display-synchronised render loop.
	 *
	 * Updates run in steady slices at CONFIG_UPDATE_RATE (60 by default), while
	 * rendering runs once per display refresh. This keeps game logic, movement,
	 * and collision consistent even when an individual display frame fluctuates.
	 * The renderer is optional because a game may choose to draw manually.
	 *
	 * @param {Function} [updateFn] Function called once per frame with delta time
	 * @param {Function} [renderFn] Function called once per frame to draw
	 * @returns {void}
	 */
	bm.frame = function( updateFn, renderFn ) {

		updateHandler = updateFn || function() {};
		renderHandler = renderFn || function() {};
		running = true;
		previousTime = performance.now();
		accumulatedTime = 0;

		requestAnimationFrame( tick );

	};


	/**
	 * Stop the loop after the current animation-frame callback completes.
	 *
	 * @returns {void}
	 */
	bm.stop = function() {

		running = false;

	};


	/**
	 * Convert a pointer event into the canvas's internal coordinate system.
	 *
	 * CSS often displays a canvas at a different size to its internal resolution.
	 * This conversion keeps game pointer coordinates accurate in either case.
	 *
	 * @param {MouseEvent|PointerEvent} event Browser pointer event
	 * @param {boolean} [screen=false] Return fixed screen coordinates without camera zoom
	 * @returns {{x:number, y:number}} Logical game position
	 */
	bm.pointerPosition = function( event, screen = false ) {

		const bounds = canvas.getBoundingClientRect();
		const zoom = screen ? 1 : Math.max( .01, Number( bm.CONFIG[ CONFIG_ZOOM ] ) || 1 );
		const x = ( event.clientX - bounds.left ) * bm.Core.width / bounds.width;
		const y = ( event.clientY - bounds.top ) * bm.Core.height / bounds.height;

		return {
			// Rendering zooms around the logical canvas centre, so input must perform
			// the inverse transform before game code receives its usual coordinates.
			x: ( x - bm.Core.width / 2 ) / zoom + bm.Core.width / 2,
			y: ( y - bm.Core.height / 2 ) / zoom + bm.Core.height / 2,
		};

	};


	/**
	 * Run zero or more fixed game updates, then one display-synchronised render.
	 *
	 * @param {number} now Current requestAnimationFrame timestamp in milliseconds
	 * @returns {void}
	 * @private
	 */
	function tick( now ) {

		if ( !running ) return;

		// Cap elapsed real time so returning to a paused tab cannot create a long
		// catch-up loop. The update cap below also protects slower devices.
		const elapsedTime = Math.min( ( now - previousTime ) / 1000, 0.1 );
		const fixedDeltaTime = 1 / bm.CONFIG[ CONFIG_UPDATE_RATE ];
		const maximumUpdates = bm.CONFIG[ CONFIG_MAX_UPDATES_PER_FRAME ];
		let updateCount = 0;

		previousTime = now;
		accumulatedTime += elapsedTime;
		bm.Core.renderDeltaTime = elapsedTime;

		while ( accumulatedTime >= fixedDeltaTime && updateCount < maximumUpdates ) {

			bm.Core.deltaTime = fixedDeltaTime;
			updateHandler( fixedDeltaTime );
			accumulatedTime -= fixedDeltaTime;
			updateCount++;

		}

		// Drop excess whole updates rather than falling permanently behind. The small
		// remainder is retained for the following frame, keeping timing smooth.
		if ( updateCount === maximumUpdates ) {
			accumulatedTime %= fixedDeltaTime;
		}

		// Expose the remaining fraction for future interpolated render helpers.
		bm.Core.interpolation = accumulatedTime / fixedDeltaTime;

		renderHandler();

		// Renderer is optional because it belongs to a separately-included module.
		bm.Draw?.present?.();

		requestAnimationFrame( tick );

	}


	/**
	 * Cancel a rapid second tap as a fallback for iOS browsers that ignore the
	 * canvas touch-action declaration for double-tap page zooming.
	 *
	 * The game still receives both touch events; only the browser's default zoom
	 * action is cancelled on the second one.
	 *
	 * @param {TouchEvent} event Completed touch event on the game canvas
	 * @returns {void}
	 * @private
	 */
	function preventDoubleTapZoom( event ) {

		const now = Date.now();

		if ( now - previousTapTime < 300 ) event.preventDefault();

		previousTapTime = now;

	}

} )( bm );


( function( bm ) {

	/**
	 * Optional PNG screenshot support.
	 *
	 * This stays outside core because a jam build normally does not need browser
	 * download code, while the complete BeepMicro bundle can still include it.
	 */
	/**
	 * Download the current visible game canvas as a timestamped PNG image.
	 *
	 * The downloaded file uses the physical canvas resolution, so it benefits
	 * from an optional higher `CONFIG_RESOLUTION` setting.
	 *
	 * @param {string} [filename] Optional filename, including extension
	 * @returns {void}
	 */
	bm.screenshot = function( filename ) {

		const canvas = bm.Core.canvas;

		if ( !canvas ) return;

		canvas.toBlob(
			blob => {

				if ( !blob ) return;

				const link = document.createElement( 'a' );
				const timestamp = new Date().toISOString().replace( /[:.]/g, '-' );

				link.href = URL.createObjectURL( blob );
				link.download = filename || `beepmicro-${timestamp}.png`;
				link.click();

				// Release the temporary browser resource after the download starts.
				setTimeout( () => URL.revokeObjectURL( link.href ), 0 );

			},
			'image/png'
		);

	};


	/**
	 * Capture one screenshot when the configured key is pressed outside key-repeat.
	 *
	 * @param {KeyboardEvent} event Browser keyboard event
	 * @returns {void}
	 * @private
	 */
	function handleScreenshotKey( event ) {

		if ( event.code !== bm.CONFIG[ CONFIG_SCREENSHOT_KEY ] || event.repeat ) return;

		event.preventDefault();
		bm.screenshot();

	}


	window.addEventListener( 'keydown', handleScreenshotKey );

} )( bm );


( function( bm ) {

	/**
	 * Small helpers shared by multiple library modules.
	 */
	bm.Util = {};


	/**
	 * Restrict a value to an inclusive range.
	 *
	 * @param {number} value Value to limit
	 * @param {number} min Lowest allowed value
	 * @param {number} max Highest allowed value
	 * @returns {number} Limited value
	 */
	bm.Util.clamp = function( value, min, max ) {

		return Math.max( min, Math.min( max, value ) );

	};


	/**
	 * Return a random number from min (inclusive) to max (exclusive).
	 *
	 * @param {number} min Lowest possible value
	 * @param {number} max Upper bound
	 * @returns {number} Random number
	 */
	bm.Util.random = function( min, max ) {

		return min + Math.random() * ( max - min );

	};

} )( bm );


( function( bm ) {

	/**
	 * Frequently reused real-time movement and geometry functions.
	 */
	bm.Math = {};


	/**
	 * Calculate the straight-line distance between two points.
	 *
	 * @param {number} x1 First point horizontal coordinate
	 * @param {number} y1 First point vertical coordinate
	 * @param {number} x2 Second point horizontal coordinate
	 * @param {number} y2 Second point vertical coordinate
	 * @returns {number} Distance between the points
	 */
	bm.Math.distance = function( x1, y1, x2, y2 ) {

		return Math.hypot( x2 - x1, y2 - y1 );

	};


	/**
	 * Wrap a value into a zero-to-size range.
	 *
	 * @param {number} value Value to wrap
	 * @param {number} size Range size
	 * @returns {number} Wrapped value
	 */
	bm.Math.wrap = function( value, size ) {

		return ( value % size + size ) % size;

	};


	/**
	 * Linearly interpolate between two values.
	 *
	 * @param {number} start Starting value
	 * @param {number} end Ending value
	 * @param {number} amount Blend amount from 0 to 1
	 * @returns {number} Interpolated value
	 */
	bm.Math.lerp = function( start, end, amount ) {

		return start + ( end - start ) * amount;

	};


	/**
	 * Move an object that has x, y, vx, and vy properties.
	 *
	 * @param {{x:number, y:number, vx:number, vy:number}} object Moving object
	 * @param {number} deltaTime Elapsed time in seconds
	 * @returns {void}
	 */
	bm.Math.move = function( object, deltaTime ) {

		object.x += object.vx * deltaTime;
		object.y += object.vy * deltaTime;

	};

} )( bm );


( function( bm ) {

	/**
	 * Create a native BeepMicro vector asset.
	 *
	 * A path starts with an integer `[x, y]` point. Later `[x, y]` entries draw
	 * straight lines, while `[controlX, controlY, endX, endY]` entries draw
	 * compact quadratic Bezier curves. Assets may contain one or more paths, use
	 * any coordinate range, and rotate around their origin.
	 *
	 * @param {number[][][]} paths Vector paths
	 * @param {number} [originX=0] Horizontal registration point
	 * @param {number} [originY=0] Vertical registration point
	 * @returns {{paths:number[][][], originX:number, originY:number}} Asset data
	 */
	bm.asset = function( paths, originX = 0, originY = 0 ) {

		let radius = 0;

		// A rotation-safe radius is calculated once, allowing the renderer to skip
		// an off-screen asset without inspecting every point on every frame.
		for ( const path of paths ) {
			for ( const segment of path ) {
				// A quadratic curve is contained by its endpoint-control polygon, so
				// including its handle keeps culling safe without extra curve math.
				radius = Math.max( radius, Math.hypot( segment[ 0 ] - originX, segment[ 1 ] - originY ) );
				if ( segment.length === 4 ) {
					radius = Math.max( radius, Math.hypot( segment[ 2 ] - originX, segment[ 3 ] - originY ) );
				}
			}
		}

		return {
			paths,
			originX,
			originY,
			radius,
		};

	};

} )( bm );


( function( bm ) {

	/**
	 * Small ready-made vector assets for particles and quick prototype artwork.
	 *
	 * The helpers return normal BeepMicro assets, so the result can be drawn,
	 * stored, or supplied directly as a particle's `asset` without a special
	 * shape format or renderer path.
	 */
	bm.Shapes = {};


	/**
	 * A reusable one-point asset, useful for dot particles.
	 *
	 * @type {Object}
	 */
	bm.Shapes.dot = bm.asset( [ [ [ 0, 0 ] ] ] );


	/**
	 * Create a centred vector line.
	 *
	 * @param {number} [length=1] Full line length
	 * @returns {Object} Native vector asset
	 */
	bm.Shapes.line = function( length = 1 ) {

		const halfLength = length / 2;

		return bm.asset( [ [ [ -halfLength, 0 ], [ halfLength, 0 ] ] ] );

	};


	/**
	 * Create a centred outlined square.
	 *
	 * @param {number} [size=1] Full side length
	 * @returns {Object} Native vector asset
	 */
	bm.Shapes.square = function( size = 1 ) {

		const halfSize = size / 2;

		return bm.asset( [ [
			[ -halfSize, -halfSize ],
			[ halfSize, -halfSize ],
			[ halfSize, halfSize ],
			[ -halfSize, halfSize ],
			[ -halfSize, -halfSize ],
		] ] );

	};


	/**
	 * Create a centred cross from two short vector lines.
	 *
	 * @param {number} [size=1] Full line length in both directions
	 * @returns {Object} Native vector asset
	 */
	bm.Shapes.cross = function( size = 1 ) {

		const halfSize = size / 2;

		return bm.asset( [
			[ [ -halfSize, 0 ], [ halfSize, 0 ] ],
			[ [ 0, -halfSize ], [ 0, halfSize ] ],
		] );

	};


	/**
	 * Create a closed regular polygon centred on its origin.
	 *
	 * @param {number} [sides=3] Number of sides, with a minimum of three
	 * @param {number} [radius=1] Centre-to-corner distance
	 * @param {number} [angle=-Math.PI / 2] Rotation in radians for the first corner
	 * @returns {Object} Native vector asset
	 */
	bm.Shapes.polygon = function( sides = 3, radius = 1, angle = -Math.PI / 2 ) {

		const points = [];
		const count = Math.max( 3, Math.floor( sides ) || 3 );

		for ( let index = 0; index < count; index++ ) {
			const pointAngle = angle + index / count * Math.PI * 2;

			points.push( [ Math.cos( pointAngle ) * radius, Math.sin( pointAngle ) * radius ] );
		}

		// Reuse the original values rather than recalculating at 2π. That avoids a
		// microscopic floating-point gap, which can otherwise show in thin outlines.
		points.push( [ ...points[ 0 ] ] );

		return bm.asset( [ points ] );

	};

} )( bm );


( function( bm ) {

	/**
	 * Vector drawing and final-frame presentation.
	 *
	 * Artwork is drawn once to a private line canvas. Each stroke creates its own
	 * additive Canvas shadow glow before its crisp line is added on top. This keeps
	 * the final presentation pass tiny while leaving solid fills clean and sharp.
	 */
	bm.Draw = {};

	let lineCanvas;
	let lineContext;
	let lineResolution = 0;
	let background = bm.CONFIG[ CONFIG_BACKGROUND ];
	let shakeAmount = 0;
	let shakeRemaining = 0;
	let glowStrength = bm.CONFIG[ CONFIG_GLOW_STRENGTH ];
	let glowTransition = null;
	let glowPulse = null;
	let drawAlpha = 1;
	let alphaTransition = null;
	let worldCullBounds;
	let screenCullBounds;
	// Normal compositing keeps blurred glow affordable on lower-powered hardware.
	const GLOW_BLEND = 'source-over';


	/**
	 * Shake the final rendered frame for a short time.
	 *
	 * @param {number} [amount=6] Maximum displacement in screen pixels
	 * @param {number} [duration=0.18] Shake duration in seconds
	 * @returns {void}
	 */
	bm.shake = function( amount = 6, duration = 0.18 ) {

		// Retain the stronger of overlapping shakes instead of weakening it.
		shakeAmount = Math.max( shakeAmount, amount );
		shakeRemaining = Math.max( shakeRemaining, duration );

	};


	/**
	 * Smoothly change the global glow intensity.
	 *
	 * Strength 1 uses the configured blur and opacity values; values above 1 make
	 * glow brighter and wider, while 0 removes the bloom without hiding lines.
	 *
	 * @param {number} strength Desired glow multiplier
	 * @param {number} [duration=0] Transition time in seconds
	 * @returns {void}
	 */
	bm.setGlow = function( strength, duration = 0 ) {

		const target = normaliseGlowStrength( strength );

		glowPulse = null;

		if ( duration <= 0 ) {
			glowStrength = target;
			glowTransition = null;
			return;
		}

		glowTransition = {
			from: glowStrength,
			to: target,
			duration,
			elapsed: 0,
		};

	};


	/**
	 * Set the opacity used by all subsequently drawn vectors.
	 *
	 * Individual draw options still work: their `alpha` is multiplied by this
	 * value. This makes whole-scene fades possible without changing each asset.
	 *
	 * @param {number} alpha Global opacity from 0 to 1
	 * @param {number} [duration=0] Transition time in seconds
	 * @returns {void}
	 */
	bm.setAlpha = function( alpha, duration = 0 ) {

		const target = bm.Util.clamp( Number( alpha ) || 0, 0, 1 );

		if ( duration <= 0 ) {
			drawAlpha = target;
			alphaTransition = null;
			return;
		}

		alphaTransition = {
			from: drawAlpha,
			to: target,
			duration,
			elapsed: 0,
		};

	};


	/**
	 * Create one complete glow pulse, returning to the configured default amount.
	 *
	 * The duration covers the whole effect: the first half rises from the current
	 * strength to the peak, and the second half eases back to GLOW_STRENGTH.
	 *
	 * @param {number} strength Peak glow multiplier
	 * @param {number} [duration=1] Total pulse time in seconds
	 * @returns {void}
	 */
	bm.pulseGlow = function( strength, duration = 1 ) {

		glowTransition = null;

		if ( duration <= 0 ) {
			glowStrength = normaliseGlowStrength( strength );
			glowPulse = null;
			return;
		}

		glowPulse = {
			from: glowStrength,
			peak: normaliseGlowStrength( strength ),
			duration,
			elapsed: 0,
		};

	};


	/**
	 * Return a safe non-negative glow multiplier.
	 *
	 * @param {number} strength Requested glow strength
	 * @returns {number} Safe glow strength
	 * @private
	 */
	function normaliseGlowStrength( strength ) {

		return Math.max( 0, Number( strength ) || 0 );

	}

	/**
	 * Interpolate an animation amount without a sharp start or end.
	 *
	 * @param {number} amount Linear animation progress
	 * @returns {number} Smooth progress constrained from 0 to 1
	 * @private
	 */
	function easeGlow( amount ) {

		const value = bm.Util.clamp( amount, 0, 1 );

		return value * value * ( 3 - 2 * value );

	}


	/**
	 * Interpolate two glow values without requiring the optional math module.
	 *
	 * @param {number} from Starting value
	 * @param {number} to Ending value
	 * @param {number} amount Interpolation progress
	 * @returns {number} Interpolated value
	 * @private
	 */
	function lerpGlow( from, to, amount ) {

		return from + ( to - from ) * amount;

	}


	/**
	 * Advance a requested glow transition using real display-frame time.
	 *
	 * @param {number} deltaTime Elapsed display-frame time in seconds
	 * @returns {void}
	 * @private
	 */
	function updateGlow( deltaTime ) {

		if ( glowTransition ) {
			glowTransition.elapsed += deltaTime;
			const amount = easeGlow( glowTransition.elapsed / glowTransition.duration );

			glowStrength = lerpGlow( glowTransition.from, glowTransition.to, amount );

			if ( amount === 1 ) glowTransition = null;
		}

		if ( glowPulse ) {
			glowPulse.elapsed += deltaTime;
			const halfDuration = glowPulse.duration / 2;
			const isRising = glowPulse.elapsed <= halfDuration;
			const phaseAmount = isRising
				? easeGlow( glowPulse.elapsed / halfDuration )
				: easeGlow( ( glowPulse.elapsed - halfDuration ) / halfDuration );

			glowStrength = isRising
				? lerpGlow( glowPulse.from, glowPulse.peak, phaseAmount )
				: lerpGlow( glowPulse.peak, bm.CONFIG[ CONFIG_GLOW_STRENGTH ], phaseAmount );

			if ( glowPulse.elapsed >= glowPulse.duration ) {
				glowStrength = bm.CONFIG[ CONFIG_GLOW_STRENGTH ];
				glowPulse = null;
			}
		}

	}


	/**
	 * Advance a requested global-opacity transition using display-frame time.
	 *
	 * @param {number} deltaTime Elapsed display-frame time in seconds
	 * @returns {void}
	 * @private
	 */
	function updateAlpha( deltaTime ) {

		if ( !alphaTransition ) return;

		alphaTransition.elapsed += deltaTime;
		const amount = easeGlow( alphaTransition.elapsed / alphaTransition.duration );

		drawAlpha = lerpGlow( alphaTransition.from, alphaTransition.to, amount );

		if ( amount === 1 ) alphaTransition = null;

	}


	/**
	 * Return the active camera zoom for world or fixed-screen artwork.
	 *
	 * A single helper keeps drawing, culling, and stroke thickness in agreement
	 * while allowing the minifier to share their otherwise repeated validation.
	 *
	 * @param {boolean} [screen=false] Whether the caller draws fixed UI space
	 * @returns {number} Safe positive world-camera zoom
	 * @private
	 */
	function cameraZoom( screen = false ) {

		return screen ? 1 : Math.max( .01, Number( bm.CONFIG[ CONFIG_ZOOM ] ) || 1 );

	}


	/**
	 * Create or resize the off-screen vector layer to match the game canvas.
	 *
	 * @returns {CanvasRenderingContext2D} Context used for vector commands
	 * @private
	 */
	function ensureLineLayer( screen = false ) {

		const canvas = bm.Core.canvas;
		const resolution = bm.Core.resolution || 1;
		const zoom = cameraZoom( screen );

		if ( !lineCanvas ) {
			lineCanvas = document.createElement( 'canvas' );
		}

		if ( lineCanvas.width !== canvas.width || lineCanvas.height !== canvas.height || lineResolution !== resolution ) {

			lineCanvas.width = canvas.width;
			lineCanvas.height = canvas.height;
			lineContext = lineCanvas.getContext( '2d' );
			lineContext.lineCap = 'round';
			lineContext.lineJoin = 'round';
			lineResolution = resolution;

		}

		// Screen-space drawing skips the world-camera transform for fixed UI.
		lineContext.setTransform(
			resolution * zoom,
			0,
			0,
			resolution * zoom,
			canvas.width * ( 1 - zoom ) / 2,
			canvas.height * ( 1 - zoom ) / 2
		);

		return lineContext;

	}


	/**
	 * Clear the private vector layer and set the next frame's background colour.
	 *
	 * @param {string} [colour=bm.CONFIG[CONFIG_BACKGROUND]] CSS background colour
	 * @returns {void}
	 */
	bm.Draw.clear = function( colour = bm.CONFIG[ CONFIG_BACKGROUND ] ) {

		const context = ensureLineLayer();

		background = colour;
		// The logical viewport is unchanged for every primitive in this render.
		// Cache both coordinate spaces here so culling needs only comparisons.
		cacheCullBounds();
		cacheCullBounds( true );
		context.save();
		context.setTransform( 1, 0, 0, 1, 0, 0 );
		context.clearRect( 0, 0, lineCanvas.width, lineCanvas.height );
		context.restore();

	};


	/**
	 * Save and configure a context for drawing one vector primitive.
	 *
	 * Keeping the common stroke state here makes assets, lines and circles behave
	 * consistently. The caller must restore the context once its drawing is done.
	 *
	 * @param {CanvasRenderingContext2D} context Target line-layer context
	 * @param {Object} options Vector draw options
	 * @param {string} [options.colour='#ffffff'] Stroke colour
	 * @param {number} [options.width=bm.CONFIG[CONFIG_LINE_WIDTH]] Stroke width in pixels
	 * @param {number} [options.alpha=1] Opacity from 0 to 1
	 * @param {boolean} [options.additive=false] Use lighter blend mode for the crisp stroke
	 * @returns {void}
	 * @private
	 */
	function prepareLineContext( context, options ) {

		const zoom = cameraZoom( options.screen );

		context.save();
		context.strokeStyle = options.colour || '#ffffff';
		// Camera zoom changes world geometry, but vector strokes retain their
		// configured screen-pixel thickness just as they do for asset scaling.
		context.lineWidth = ( options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ] ) / zoom;
		context.globalAlpha = ( options.alpha ?? 1 ) * drawAlpha;
		// Fills must remain normal. The glow and final sharp-stroke passes choose
		// their individual blend modes after any fill has been painted.
		context.globalCompositeOperation = 'source-over';

	}


	/**
	 * Paint one Canvas drawing operation's shadow glow and then its crisp version.
	 *
	 * Canvas shadows are generated as the stroke is drawn, eliminating the old
	 * full-canvas blur passes. It is shared by paths, dots, and browser text so
	 * their glow state cannot drift apart. The glow pass is always additive;
	 * `additive` only changes the final crisp operation.
	 *
	 * @param {CanvasRenderingContext2D} context Configured vector-layer context
	 * @param {Object} options Original vector draw options
	 * @param {string|CanvasGradient|CanvasPattern} colour Default glow colour
	 * @param {Function} draw Canvas operation to perform for each pass
	 * @returns {void}
	 * @private
	 */
	function drawWithGlow( context, options, colour, draw ) {

		const alpha = context.globalAlpha;
		const glowAmount = alpha * bm.CONFIG[ CONFIG_GLOW_ALPHA ] * glowStrength;
		// Omitted glow follows the line colour; a CSS colour overrides only the
		// shadow, while false is useful for quiet HUD and background artwork.
		if ( options.glow !== false && glowAmount > 0 ) {
			context.globalCompositeOperation = GLOW_BLEND;
			context.shadowColor = options.glow || colour;
			context.shadowBlur = bm.CONFIG[ CONFIG_GLOW_BLUR ] * Math.max( .2, Math.sqrt( glowStrength ) );

			// Canvas clamps alpha at one. Repeating only the glow pass lets strengths
			// above one become brighter as well as wider without affecting crisp art.
			for ( let amount = glowAmount; amount > 0; amount-- ) {
				context.globalAlpha = Math.min( 1, amount );
				draw();
			}
		}

		context.shadowBlur = 0;
		context.shadowColor = 'transparent';
		context.globalAlpha = alpha;
		context.globalCompositeOperation = options.additive ? 'lighter' : 'source-over';
		draw();

	}


	/**
	 * Cache a logical culling rectangle for the current render.
	 *
	 * Render code normally begins with Draw.clear(), making this a once-per-frame
	 * calculation rather than repeated work for every submitted primitive.
	 *
	 * @param {boolean} [screen=false] Whether to cache fixed screen-space bounds
	 * @returns {void}
	 * @private
	 */
	function cacheCullBounds( screen = false ) {

		const zoom = cameraZoom( screen );
		const buffer = bm.CONFIG[ CONFIG_CULL_BUFFER ];
		const centreX = bm.Core.width / 2;
		const centreY = bm.Core.height / 2;
		const bounds = [
			centreX - centreX / zoom - buffer,
			centreY - centreY / zoom - buffer,
			centreX + centreX / zoom + buffer,
			centreY + centreY / zoom + buffer,
		];

		if ( screen ) screenCullBounds = bounds;
		else worldCullBounds = bounds;

	}


	/**
	 * Return whether a logical rectangular area overlaps the cached visible canvas.
	 *
	 * A small configurable margin avoids popping when fast objects approach an
	 * edge, while making off-screen draw calls nearly free.
	 *
	 * @param {number} left Left edge in logical coordinates
	 * @param {number} top Top edge in logical coordinates
	 * @param {number} right Right edge in logical coordinates
	 * @param {number} bottom Bottom edge in logical coordinates
	 * @returns {boolean} True when the area should be drawn
	 * @private
	 */
	function isVisible( left, top, right, bottom, screen = false ) {

		let bounds = screen ? screenCullBounds : worldCullBounds;

		// Keep direct one-off drawing usable even when the caller has not cleared.
		if ( !bounds ) {
			cacheCullBounds( screen );
			bounds = screen ? screenCullBounds : worldCullBounds;
		}

		return right >= bounds[ 0 ] && bottom >= bounds[ 1 ]
			&& left <= bounds[ 2 ] && top <= bounds[ 3 ];

	}


	/**
	 * Provide optional renderer modules with the private crisp-line context.
	 *
	 * The leading underscore marks these helpers as internal build-module glue,
	 * rather than stable game-facing APIs.
	 *
	 * @returns {CanvasRenderingContext2D} Active line-layer context
	 * @private
	 */
	bm.Draw._getLineContext = function( options = {} ) {

		return ensureLineLayer( options.screen );

	};


	/**
	 * Apply the standard vector colour, alpha and blend settings to a context.
	 *
	 * @param {CanvasRenderingContext2D} context Target line-layer context
	 * @param {Object} options Standard draw options
	 * @returns {void}
	 * @private
	 */
	bm.Draw._prepareLineContext = prepareLineContext;
	bm.Draw._drawWithGlow = drawWithGlow;


	/**
	 * Draw a native vector asset.
	 *
	 * @param {Object} asset Asset created by bm.asset()
	 * @param {number} x World horizontal position
	 * @param {number} y World vertical position
	 * @param {Object} [options={}] Draw options
	 * @param {number} [options.scale=1] Asset scale
	 * @param {number} [options.angle=0] Rotation in radians
	 * @param {string} [options.colour='#ffffff'] Stroke colour
	 * @param {number} [options.width=bm.CONFIG[CONFIG_LINE_WIDTH]] Screen-pixel stroke width
	 * @param {number} [options.alpha=1] Opacity from 0 to 1
	 * @param {string} [options.fill] Fill colour for closed paths
	 * @param {boolean} [options.forceFill=false] Fill open paths by closing them visually
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @param {boolean} [options.additive=false] Use lighter blend mode on the line layer
	 * @returns {void}
	 */
	bm.Draw.asset = function( asset, x, y, options = {} ) {

		const scale = options.scale || 1;
		// Hand-authored asset objects without the cached radius stay drawable.
		const radius = ( asset.radius ?? Infinity ) * Math.abs( scale );

		if ( !isVisible( x - radius, y - radius, x + radius, y + radius, options.screen ) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.translate( x, y );
		context.rotate( options.angle || 0 );
		context.scale( scale, scale );
		context.translate( -asset.originX, -asset.originY );

		// Canvas scales line width with coordinates. Divide to keep pixel width fixed.
		context.lineWidth /= Math.abs( scale );

		strokePaths( context, asset.paths, options.fill, options.forceFill, options );

		context.restore();

	};


	/**
	 * Draw all valid paths using the supplied current canvas state.
	 *
	 * @param {CanvasRenderingContext2D} context Target context
	 * @param {number[][][]} paths Vector paths with straight or quadratic segments
	 * @param {string} [fill] Optional fill colour for closed paths
	 * @param {boolean} [forceFill=false] Fill open paths by closing them visually
	 * @param {Object} options Original vector draw options
	 * @returns {void}
	 * @private
	 */
	function strokePaths( context, paths, fill, forceFill = false, options = {} ) {

		for ( const path of paths ) {

			// Empty paths intentionally draw nothing, which is useful for space glyphs.
			if ( path.length === 0 ) continue;

			if ( path.length === 1 ) {
				// Canvas does not reliably display a zero-length stroke. Draw a filled
				// round dot instead, with a diameter 1.5× the active line width. This
				// keeps punctuation clear at small font sizes and dots easy to see.
				const dotWidth = context.lineWidth * 1.5;

				context.beginPath();
				context.arc( path[ 0 ][ 0 ], path[ 0 ][ 1 ], dotWidth / 2, 0, Math.PI * 2 );
				// A dot represents a zero-length stroke, so it must retain the stroke
				// colour even when its containing asset uses a separate fill colour.
				// This also keeps dots visible on force-filled assets.
				context.fillStyle = context.strokeStyle;
				drawWithGlow( context, options, context.fillStyle, () => context.fill() );
				continue;
			}

			context.beginPath();
			context.moveTo( path[ 0 ][ 0 ], path[ 0 ][ 1 ] );

			for ( let index = 1; index < path.length; index++ ) {
				const segment = path[ index ];

				if ( segment.length === 4 ) {
					context.quadraticCurveTo( segment[ 0 ], segment[ 1 ], segment[ 2 ], segment[ 3 ] );
				} else {
					context.lineTo( segment[ 0 ], segment[ 1 ] );
				}
			}

			const firstPoint = path[ 0 ];
			const lastPoint = path[ path.length - 1 ];
			const lastX = lastPoint.length === 4 ? lastPoint[ 2 ] : lastPoint[ 0 ];
			const lastY = lastPoint.length === 4 ? lastPoint[ 3 ] : lastPoint[ 1 ];
			const isClosed = Math.abs( firstPoint[ 0 ] - lastX ) < .0001
				&& Math.abs( firstPoint[ 1 ] - lastY ) < .0001;

			// Open artwork normally stays open. forceFill deliberately closes only the
			// filled area, leaving the original stroke path unchanged.
			if ( fill && ( isClosed || forceFill ) ) {
				// A preceding additive crisp stroke must never affect this path's fill.
				context.globalCompositeOperation = 'source-over';
				context.fillStyle = fill;
				context.fill();
			}

			drawWithGlow( context, options, context.strokeStyle, () => context.stroke() );

		}

	}


	/**
	 * Draw a line primitive into the glowing vector layer.
	 *
	 * @param {number} x1 Line start horizontal position
	 * @param {number} y1 Line start vertical position
	 * @param {number} x2 Line end horizontal position
	 * @param {number} y2 Line end vertical position
	 * @param {Object} [options={}] Stroke options
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @returns {void}
	 */
	bm.Draw.line = function( x1, y1, x2, y2, options = {} ) {

		if ( !isVisible( Math.min( x1, x2 ), Math.min( y1, y2 ), Math.max( x1, x2 ), Math.max( y1, y2 ), options.screen ) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.beginPath();
		context.moveTo( x1, y1 );
		context.lineTo( x2, y2 );
		drawWithGlow( context, options, context.strokeStyle, () => context.stroke() );
		context.restore();

	};


	/**
	 * Draw a quadratic Bezier curve into the glowing vector layer.
	 *
	 * The control point pulls the otherwise straight line towards itself. Curves
	 * share line options, zoom, culling, screen-space UI drawing, and glow with
	 * `bm.Draw.line()`. The whole curve remains within the three supplied points,
	 * so their bounding box is a safe and compact culling bound.
	 *
	 * @param {number} x1 Curve start horizontal position
	 * @param {number} y1 Curve start vertical position
	 * @param {number} controlX Horizontal control-point position
	 * @param {number} controlY Vertical control-point position
	 * @param {number} x2 Curve end horizontal position
	 * @param {number} y2 Curve end vertical position
	 * @param {Object} [options={}] Stroke options accepted by bm.Draw.line()
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @returns {void}
	 */
	bm.Draw.curve = function( x1, y1, controlX, controlY, x2, y2, options = {} ) {

		if ( !isVisible(
			Math.min( x1, controlX, x2 ),
			Math.min( y1, controlY, y2 ),
			Math.max( x1, controlX, x2 ),
			Math.max( y1, controlY, y2 ),
			options.screen
		) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.beginPath();
		context.moveTo( x1, y1 );
		context.quadraticCurveTo( controlX, controlY, x2, y2 );
		drawWithGlow( context, options, context.strokeStyle, () => context.stroke() );
		context.restore();

	};


	/**
	 * Draw a circle primitive into the glowing vector layer.
	 *
	 * @param {number} x Circle centre horizontal position
	 * @param {number} y Circle centre vertical position
	 * @param {number} radius Circle radius
	 * @param {Object} [options={}] Stroke options
	 * @param {string} [options.fill] Interior fill colour
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @returns {void}
	 */
	bm.Draw.circle = function( x, y, radius, options = {} ) {

		if ( !isVisible( x - radius, y - radius, x + radius, y + radius, options.screen ) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.beginPath();
		context.arc( x, y, radius, 0, Math.PI * 2 );

		if ( options.fill ) {
			context.fillStyle = options.fill;
			context.fill();
		}

		drawWithGlow( context, options, context.strokeStyle, () => context.stroke() );
		context.restore();

	};


	/**
	 * Present the completed vector layer and its solid background to the canvas.
	 *
	 * @returns {void}
	 */
	bm.Draw.present = function() {

		if ( !lineCanvas ) return;

		const context = bm.Core.ctx;
		const resolution = bm.Core.resolution || 1;

		updateGlow( bm.Core.renderDeltaTime || 0 );
		updateAlpha( bm.Core.renderDeltaTime || 0 );

		const isShaking = shakeRemaining > 0;
		const offsetX = isShaking ? bm.Util.random( -shakeAmount, shakeAmount ) * resolution : 0;
		const offsetY = isShaking ? bm.Util.random( -shakeAmount, shakeAmount ) * resolution : 0;

		context.save();

		context.globalCompositeOperation = 'source-over';
		context.globalAlpha = 1;
		context.filter = 'none';

		context.clearRect( 0, 0, bm.Core.canvas.width, bm.Core.canvas.height );

		context.translate( offsetX, offsetY );

		// Draw beyond the visible edge so a shaken background does not reveal gaps.
		context.fillStyle = background;

		context.fillRect(
			-shakeAmount,
			-shakeAmount,
			bm.Core.canvas.width + shakeAmount * 2,
			bm.Core.canvas.height + shakeAmount * 2
		);

		// Glow has already been created while each vector was stroked, so presenting
		// a frame is now one direct copy rather than several full-canvas blur passes.
		context.filter = 'none';
		context.globalCompositeOperation = 'source-over';
		context.globalAlpha = 1;

		context.drawImage( lineCanvas, 0, 0 );

		context.restore();

		// Shake is a visual effect, so it follows real render time rather than the
		// fixed game-update clock. This keeps it the same duration on 60Hz and 120Hz displays.
		shakeRemaining = Math.max( 0, shakeRemaining - ( bm.Core.renderDeltaTime || 0 ) );

		if ( !shakeRemaining ) {
			shakeAmount = 0;
		}

	};

} )( bm );


( function( bm ) {

	/**
	 * Optional final-frame vignette.
	 *
	 * One corner gradient is made once, then mirrored into every corner. This
	 * avoids both a full-frame gradient fill and cache rebuilding on resize.
	 */
	let strength = 0.35;
	let mask;
	const present = bm.Draw.present;


	/**
	 * Set the final-frame corner-darkening amount.
	 *
	 * The cached mask stays opaque; alpha is applied only while compositing, so
	 * changing strength is immediate and does not recreate the Canvas bitmap.
	 *
	 * @param {number} [amount=0] Corner opacity from 0 (off) to 1 (black)
	 * @returns {void}
	 */
	bm.vignette = function( amount = 0 ) {

		strength = Math.max( 0, Math.min( 1, Number( amount ) || 0 ) );

	};


	/** Create the one reusable top-left corner mask from the first canvas size. */
	function createMask( width, height ) {

		if ( mask ) return;

		const cornerWidth = width / 4;
		const cornerHeight = height / 4;

		mask = document.createElement( 'canvas' );
		mask.width = cornerWidth;
		mask.height = cornerHeight;

		const context = mask.getContext( '2d' );
		const size = cornerWidth * cornerWidth + cornerHeight * cornerHeight;
		// The endpoint makes the transparent stop run exactly through both inner
		// corners. This leaves a diagonal, corner-only fade with no crop seam.
		const gradient = context.createLinearGradient(
			0,
			0,
			cornerWidth * cornerHeight * cornerHeight / size,
			cornerHeight * cornerWidth * cornerWidth / size
		);

		gradient.addColorStop( 0, '#000' );
		gradient.addColorStop( 1, 'transparent' );
		context.fillStyle = gradient;
		context.fillRect( 0, 0, cornerWidth, cornerHeight );

	}

	/** Present the normal frame, then composite only its four vignette corners. */
	bm.Draw.present = function() {

		present();

		if ( !strength ) return;

		const context = bm.Core.ctx;
		const width = bm.Core.canvas.width;
		const height = bm.Core.canvas.height;
		const cornerWidth = width / 4;
		const cornerHeight = height / 4;

		createMask( width, height );
		context.save();
		context.globalAlpha = strength;
		context.drawImage( mask, 0, 0, cornerWidth, cornerHeight );
		context.setTransform( -1, 0, 0, 1, width, 0 );
		context.drawImage( mask, 0, 0, cornerWidth, cornerHeight );
		context.setTransform( 1, 0, 0, -1, 0, height );
		context.drawImage( mask, 0, 0, cornerWidth, cornerHeight );
		context.setTransform( -1, 0, 0, -1, width, height );
		context.drawImage( mask, 0, 0, cornerWidth, cornerHeight );
		context.restore();

	};

} )( bm );


( function( bm ) {

	const DASH_LENGTH = 8;
	const DASH_GAP = 5.5;
	const DOT_LENGTH = .01;
	const DOT_GAP = 4.5;


	/**
	 * Apply one fixed arcade-style line pattern to a renderer context.
	 *
	 * Dash values scale with stroke width, then divide by object and camera scale
	 * so their finished on-screen proportions match the finished line width.
	 *
	 * @param {CanvasRenderingContext2D} context Target vector context
	 * @param {string} style Requested preset name
	 * @param {number} [scale=1] Combined asset and camera scale
	 * @param {number} [width=bm.CONFIG[CONFIG_LINE_WIDTH]] Requested line width
	 * @returns {void}
	 * @private
	 */
	function applyStyle( context, style, scale = 1, width = bm.CONFIG[ CONFIG_LINE_WIDTH ] ) {

		const size = Math.max( .0001, Math.abs( scale ) || 1 );
		const widthScale = Math.max( .1, Number( width ) || 0 ) / bm.CONFIG[ CONFIG_LINE_WIDTH ];
		const pattern = style === 'dashed'
			? [ DASH_LENGTH, DASH_GAP ]
			: [ DOT_LENGTH, DOT_GAP ];

		context.setLineDash( pattern.map( value => value * widthScale / size ) );

	}


	/**
	 * Add a line-style wrapper to one renderer primitive.
	 *
	 * The renderer saves and restores its own state, so this outer save preserves
	 * the preset only for the one draw call without changing later artwork.
	 *
	 * @param {string} method Draw method to extend
	 * @param {number} optionsIndex Argument index containing draw options
	 * @param {boolean} [scalesAsset=false] Whether this method scales its paths
	 * @returns {void}
	 * @private
	 */
	function addStyleSupport( method, optionsIndex, scalesAsset = false ) {

		const draw = bm.Draw[ method ];

		bm.Draw[ method ] = function( ...args ) {

			const options = args[ optionsIndex ] || {};
			const style = options.style;

			// Missing or unknown styles deliberately keep the ordinary solid stroke.
			if ( style !== 'dashed' && style !== 'dotted' ) return draw( ...args );

			const context = bm.Draw._getLineContext( options );
			const zoom = options.screen ? 1 : Math.max( .01, Number( bm.CONFIG[ CONFIG_ZOOM ] ) || 1 );
			const scale = ( scalesAsset ? options.scale || 1 : 1 ) * zoom;
			const width = options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ];

			context.save();
			applyStyle( context, style, scale, width );

			const result = draw( ...args );

			context.restore();

			return result;

		};

	}


	// Asset options are fourth; primitive options follow their coordinate arguments.
	addStyleSupport( 'asset', 3, true );
	addStyleSupport( 'line', 4 );
	addStyleSupport( 'curve', 6 );
	addStyleSupport( 'circle', 3 );

} )( bm );


( function( bm ) {

	/**
	 * Native vector font support.
	 *
	 * Fonts map characters to ordinary BeepMicro assets, so glyphs inherit the
	 * renderer's normal scale, rotation, colour, glow, and particle effects.
	 * Rendering belongs to the renderer module, leaving this module responsible
	 * only for turning editable glyph data into native vector assets.
	 */
	bm.Font = {};


	/**
	 * Measure one glyph once when its font is created.
	 *
	 * A one-unit gap is included in the automatic advance. Empty glyphs keep the
	 * font-wide advance instead, which makes a deliberately blank space easy to
	 * define without needing any invisible points.
	 *
	 * @param {{paths:number[][][]}} glyph Native vector glyph asset
	 * @returns {void}
	 * @private
	 */
	function measureGlyph( glyph ) {

		let minimumX = Infinity;
		let minimumY = Infinity;
		let maximumX = -Infinity;
		let maximumY = -Infinity;

		for ( const path of glyph.paths ) {
			for ( const segment of path ) {
				// Quadratic curves stay inside their endpoint-control polygon, making
				// this conservative measurement reliable for layout and alignment.
				minimumX = Math.min( minimumX, segment[ 0 ] );
				minimumY = Math.min( minimumY, segment[ 1 ] );
				maximumX = Math.max( maximumX, segment[ 0 ] );
				maximumY = Math.max( maximumY, segment[ 1 ] );
				if ( segment.length === 4 ) {
					minimumX = Math.min( minimumX, segment[ 2 ] );
					minimumY = Math.min( minimumY, segment[ 3 ] );
					maximumX = Math.max( maximumX, segment[ 2 ] );
					maximumY = Math.max( maximumY, segment[ 3 ] );
				}
			}
		}

		if ( minimumX === Infinity ) return;

		glyph.width = maximumX - minimumX;
		glyph.height = maximumY - minimumY;

		// Explicit advances remain useful for spaces, punctuation, and unusual
		// decorative lettering. Otherwise narrow glyphs such as I use their width.
		if ( !Number.isFinite( glyph.advance ) ) {
			glyph.advance = glyph.width + 1;
		}

	}


	/**
	 * Create a vector font from either a character map or editor glyph collection.
	 *
	 * @param {Object|Array} glyphs Character-to-asset map, or editor glyph array
	 * @param {number} [advance=8] Default cursor movement after a glyph
	 * @param {number} [lineHeight=12] Cursor movement after a newline
	 * @param {boolean} [uppercase=false] Convert supplied text to uppercase
	 * @returns {{glyphs:Object, advance:number, lineHeight:number, height:number, uppercase:boolean}} Font data
	 */
	bm.Font.create = function( glyphs, advance = 8, lineHeight = 12, uppercase = false ) {

		// The editor stores data as JSON-friendly objects. Convert its collection
		// to the character lookup used during every text draw.
		if ( Array.isArray( glyphs ) ) {
			glyphs = Object.fromEntries(
				glyphs.map(
					glyph => {

						// Omitted origins deliberately use bm.asset's compact 0,0 default.
						const asset = bm.asset(
							glyph.paths,
							glyph.origin?.x,
							glyph.origin?.y
						);

						// An individual glyph may have a different advance, such as a space.
						if ( Number.isFinite( glyph.advance ) ) {
							asset.advance = glyph.advance;
						}

						return [ glyph.name, asset ];

					}
				)
			);
		}

		// Character metrics never change after loading, so calculating them here
		// keeps the text renderer to a tiny lookup and addition per glyph. Reuse
		// this list for the font height instead of enumerating the map twice.
		const fontGlyphs = Object.values( glyphs );

		for ( const glyph of fontGlyphs ) measureGlyph( glyph );

		const height = Math.max( 1, ...fontGlyphs.map( glyph => glyph.height || 0 ) );

		return {
			glyphs,
			advance,
			lineHeight,
			height,
			uppercase,
		};

	};

} )( bm );


/** Paste this complete module into src/internal/font-data.js, then rebuild. */
( function( bm ) {

	const glyphs = [
		{
			"name": "A",
			"paths": [
				[
					[
						0,
						0
					],
					[
						0,
						-3
					],
					[
						1,
						-4
					],
					[
						2,
						-3
					],
					[
						2,
						0
					],
					[
						2,
						-1
					],
					[
						0,
						-1
					]
				]
			]
		},
		{
			"name": "B",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						0
					],
					[
						1,
						0
					],
					[
						2,
						-1
					],
					[
						1,
						-2
					],
					[
						0,
						-2
					],
					[
						1,
						-2
					],
					[
						2,
						-3
					],
					[
						1,
						-4
					],
					[
						1,
						-4
					],
					[
						0,
						-4
					]
				]
			]
		},
		{
			"name": "C",
			"paths": [
				[
					[
						2,
						-3
					],
					[
						1,
						-4
					],
					[
						0,
						-3
					],
					[
						0,
						-1
					],
					[
						1,
						0
					],
					[
						2,
						-1
					]
				]
			]
		},
		{
			"name": "D",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						0
					],
					[
						1,
						0
					],
					[
						2,
						-1
					],
					[
						2,
						-3
					],
					[
						1,
						-4
					],
					[
						0,
						-4
					]
				]
			]
		},
		{
			"name": "E",
			"paths": [
				[
					[
						2,
						-4
					],
					[
						0,
						-4
					],
					[
						0,
						0
					],
					[
						2,
						0
					]
				],
				[
					[
						0,
						-1
					],
					[
						2,
						-1
					]
				]
			]
		},
		{
			"name": "F",
			"paths": [
				[
					[
						2,
						-4
					],
					[
						0,
						-4
					],
					[
						0,
						0
					],
					[
						0,
						-1
					],
					[
						2,
						-1
					]
				]
			]
		},
		{
			"name": "G",
			"paths": [
				[
					[
						2,
						-3
					],
					[
						1,
						-4
					],
					[
						0,
						-3
					],
					[
						0,
						-1
					],
					[
						1,
						0
					],
					[
						2,
						-1
					],
					[
						2,
						-2
					],
					[
						1,
						-2
					]
				]
			]
		},
		{
			"name": "H",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						0
					],
					[
						0,
						-1
					],
					[
						2,
						-1
					],
					[
						2,
						-4
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": "I",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						0
					]
				]
			]
		},
		{
			"name": "J",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						2,
						-4
					]
				],
				[
					[
						1,
						-4
					],
					[
						1,
						0
					],
					[
						0,
						-1
					]
				]
			]
		},
		{
			"name": "K",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						0
					],
					[
						2,
						-4
					]
				],
				[
					[
						1,
						-2
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": "L",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						0
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": "M",
			"paths": [
				[
					[
						0,
						0
					],
					[
						0,
						-4
					],
					[
						1,
						-2
					],
					[
						2,
						-4
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": "N",
			"paths": [
				[
					[
						0,
						0
					],
					[
						0,
						-4
					],
					[
						2,
						0
					],
					[
						2,
						-4
					]
				]
			]
		},
		{
			"name": "O",
			"paths": [
				[
					[
						1,
						-4
					],
					[
						0,
						-3
					],
					[
						0,
						-1
					],
					[
						1,
						0
					],
					[
						2,
						-1
					],
					[
						2,
						-3
					],
					[
						1,
						-4
					]
				]
			]
		},
		{
			"name": "P",
			"paths": [
				[
					[
						0,
						0
					],
					[
						0,
						-4
					],
					[
						1,
						-4
					],
					[
						2,
						-3
					],
					[
						1,
						-2
					],
					[
						0,
						-2
					]
				]
			]
		},
		{
			"name": "Q",
			"paths": [
				[
					[
						1,
						-4
					],
					[
						0,
						-3
					],
					[
						0,
						-1
					],
					[
						1,
						0
					],
					[
						2,
						-1
					],
					[
						2,
						-3
					],
					[
						1,
						-4
					]
				],
				[
					[
						1,
						-2
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": "R",
			"paths": [
				[
					[
						0,
						0
					],
					[
						0,
						-4
					],
					[
						1,
						-4
					],
					[
						2,
						-3
					],
					[
						1,
						-2
					],
					[
						0,
						-2
					],
					[
						1,
						-2
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": "S",
			"paths": [
				[
					[
						2,
						-3
					],
					[
						1,
						-4
					],
					[
						0,
						-3
					],
					[
						2,
						-1
					],
					[
						1,
						0
					],
					[
						0,
						-1
					]
				]
			]
		},
		{
			"name": "T",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						2,
						-4
					],
					[
						1,
						-4
					],
					[
						1,
						0
					]
				]
			]
		},
		{
			"name": "U",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						-1
					],
					[
						1,
						0
					],
					[
						2,
						-1
					],
					[
						2,
						-4
					]
				]
			]
		},
		{
			"name": "V",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						1,
						0
					],
					[
						2,
						-4
					]
				]
			]
		},
		{
			"name": "W",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						0
					],
					[
						1,
						-2
					],
					[
						2,
						0
					],
					[
						2,
						-4
					]
				]
			]
		},
		{
			"name": "X",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						2,
						0
					]
				],
				[
					[
						0,
						0
					],
					[
						2,
						-4
					]
				]
			]
		},
		{
			"name": "Y",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						1,
						-2
					],
					[
						2,
						-4
					],
					[
						1,
						-2
					],
					[
						1,
						0
					]
				],
				[]
			]
		},
		{
			"name": "Z",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						2,
						-4
					],
					[
						0,
						0
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": "1",
			"paths": [
				[
					[
						0,
						-3
					],
					[
						1,
						-4
					],
					[
						1,
						0
					]
				]
			]
		},
		{
			"name": "2",
			"paths": [
				[
					[
						0,
						-3
					],
					[
						1,
						-4
					],
					[
						2,
						-3
					],
					[
						0,
						0
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": "3",
			"paths": [
				[
					[
						0,
						-3
					],
					[
						1,
						-4
					],
					[
						2,
						-3
					],
					[
						1,
						-2
					],
					[
						2,
						-1
					],
					[
						1,
						0
					],
					[
						0,
						-1
					]
				]
			]
		},
		{
			"name": "4",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						-1
					],
					[
						2,
						-1
					]
				],
				[
					[
						1,
						-4
					],
					[
						1,
						0
					]
				]
			]
		},
		{
			"name": "5",
			"paths": [
				[
					[
						2,
						-4
					],
					[
						0,
						-4
					],
					[
						0,
						-2
					],
					[
						1,
						-3
					],
					[
						2,
						-2
					],
					[
						2,
						-1
					],
					[
						1,
						0
					],
					[
						0,
						-1
					]
				]
			]
		},
		{
			"name": "6",
			"paths": [
				[
					[
						2,
						-3
					],
					[
						1,
						-4
					],
					[
						0,
						-3
					],
					[
						0,
						-1
					],
					[
						1,
						0
					],
					[
						2,
						-1
					],
					[
						2,
						-2
					],
					[
						1,
						-3
					],
					[
						0,
						-2
					]
				]
			]
		},
		{
			"name": "7",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						2,
						-4
					],
					[
						1,
						0
					]
				]
			]
		},
		{
			"name": "8",
			"paths": [
				[
					[
						1,
						-4
					],
					[
						0,
						-3
					],
					[
						2,
						-1
					],
					[
						1,
						0
					],
					[
						0,
						-1
					],
					[
						2,
						-3
					],
					[
						1,
						-4
					]
				]
			]
		},
		{
			"name": "9",
			"paths": [
				[
					[
						2,
						-2
					],
					[
						1,
						-1
					],
					[
						0,
						-2
					],
					[
						0,
						-3
					],
					[
						1,
						-4
					],
					[
						2,
						-3
					],
					[
						2,
						-1
					],
					[
						1,
						0
					],
					[
						0,
						-1
					]
				]
			]
		},
		{
			"name": "0",
			"paths": [
				[
					[
						1,
						-4
					],
					[
						0,
						-3
					],
					[
						0,
						-1
					],
					[
						1,
						0
					],
					[
						2,
						-1
					],
					[
						2,
						-3
					],
					[
						1,
						-4
					]
				]
			]
		},
		{
			"name": ".",
			"paths": [
				[
					[
						0,
						0
					]
				]
			]
		},
		{
			"name": "!",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						-1
					]
				],
				[
					[
						0,
						0
					]
				]
			]
		},
		{
			"name": "?",
			"paths": [
				[
					[
						0,
						-3
					],
					[
						1,
						-4
					],
					[
						2,
						-3
					],
					[
						1,
						-2
					],
					[
						1,
						-1
					]
				],
				[
					[
						1,
						0
					]
				]
			]
		},
		{
			"name": ":",
			"paths": [
				[
					[
						0,
						-3
					]
				],
				[
					[
						0,
						-1
					]
				]
			]
		},
		{
			"name": ";",
			"paths": [
				[
					[
						0,
						-3
					]
				],
				[
					[
						0,
						-1
					],
					[
						0,
						0
					]
				]
			]
		},
		{
			"name": ",",
			"paths": [
				[
					[
						0,
						-1
					],
					[
						0,
						0
					]
				]
			]
		},
		{
			"name": "_",
			"paths": [
				[
					[
						0,
						0
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": "/",
			"paths": [
				[
					[
						0,
						0
					],
					[
						2,
						-4
					]
				]
			]
		},
		{
			"name": "\\",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						2,
						0
					]
				]
			]
		},
		{
			"name": ">",
			"paths": [
				[
					[
						0,
						0
					],
					[
						1,
						-2
					],
					[
						0,
						-4
					]
				]
			]
		},
		{
			"name": "<",
			"paths": [
				[
					[
						1,
						0
					],
					[
						0,
						-2
					],
					[
						1,
						-4
					]
				]
			]
		},
		{
			"name": "'",
			"paths": [
				[
					[
						0,
						-4
					],
					[
						0,
						-3
					]
				]
			]
		},
		{
			"name": "-",
			"paths": [
				[
					[
						0,
						-2
					],
					[
						1,
						-2
					]
				]
			]
		}
	];

	bm.Font.default = bm.Font.create( glyphs, 3, 6, true );

} )( bm );


( function( bm ) {

	/**
	 * Measure the unscaled advance width of one vector text line.
	 *
	 * @param {Object} font Font created by bm.Font.create()
	 * @param {string} text Text line to measure
	 * @param {number} [tracking=0] Extra rendered-space gap between glyphs
	 * @returns {number} Width after scale and tracking are applied
	 * @private
	 */
	function vectorLineWidth( font, text, scale = 1, tracking = 0 ) {

		let width = 0;

		for ( const character of text ) {
			const glyph = font.glyphs[ character ];

			width += glyph?.advance ?? font.advance;
		}

		return width * scale + Math.max( 0, text.length - 1 ) * tracking;

	}


	/**
	 * Measure the widest line using a supplied vector font.
	 *
	 * @param {Object} font Font created by bm.Font.create()
	 * @param {string} text Text to measure
	 * @param {Object} [options={}] Text options, including `size`, `scale`, or `width`
	 * @returns {number} Visible width of the widest line, including its stroke
	 */
	bm.Draw.vectorTextWidth = function( font, text, options = {} ) {

		const scale = options.scale ?? ( options.size || 16 ) / font.height;
		const tracking = options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ];
		// Glyph advances already include the font's normal gap. Add the full
		// physical outline width so heavy strokes always remain clearly separate.
		// Capitals-only fonts normalise once before measuring so their layout
		// always matches the rendered glyphs.
		const lines = ( font.uppercase ? text.toUpperCase() : text ).split( '\n' );

		// The stroke extends half its width beyond each horizontal edge.
		return Math.max( ...lines.map( line => line ? vectorLineWidth( font, line, scale, tracking ) + tracking : 0 ) );

	};


	/**
	 * Draw text using ordinary vector glyph assets.
	 *
	 * @param {Object} font Font created by bm.Font.create()
	 * @param {string} text Text to draw
	 * @param {number} x Baseline start horizontal coordinate
	 * @param {number} y Baseline start vertical coordinate
	 * @param {Object} [options={}] Vector draw options
	 * @returns {number} Visible width of the widest rendered line, including its stroke
	 */
	bm.Draw.vectorText = function( font, text, x, y, options = {} ) {

		const scale = options.scale ?? 1;
		// Custom fonts may include lowercase glyphs, while the built-in font
		// deliberately normalises its capitals-only character set.
		const lines = ( font.uppercase ? text.toUpperCase() : text ).split( '\n' );
		const align = options.align || 'left';
		const tracking = options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ];
		// Keep the rendered layout identical to vectorTextWidth().
		let widest = 0;

		for ( let lineIndex = 0; lineIndex < lines.length; lineIndex++ ) {
			const line = lines[ lineIndex ];
			const advanceWidth = vectorLineWidth( font, line, scale, tracking );
			let cursorX = x;

			// Alignment uses the advance box. Since the stroke expands evenly on both
			// sides, its visual centre is already identical to this box's centre.
			if ( align === 'center' ) cursorX -= advanceWidth / 2;
			if ( align === 'right' ) cursorX -= advanceWidth;

			for ( let characterIndex = 0; characterIndex < line.length; characterIndex++ ) {
				const character = line[ characterIndex ];
				const glyph = font.glyphs[ character ];

				if ( glyph ) bm.Draw.asset( glyph, cursorX, y + lineIndex * font.lineHeight * scale, options );

				cursorX += ( glyph?.advance ?? font.advance ) * scale + ( characterIndex < line.length - 1 ? tracking : 0 );
			}

			widest = Math.max( widest, line ? advanceWidth + tracking : 0 );
		}

		return widest;

	};

} )( bm );


( function( bm ) {

	/**
	 * Estimate a browser font's useful line height from its pixel size.
	 *
	 * @param {string} font CSS canvas-font shorthand
	 * @returns {number} Default line height in logical pixels
	 * @private
	 */
	function lineHeightForFont( font ) {

		return ( Number( /([\d.]+)px/.exec( font )?.[ 1 ] ) || 16 ) * 1.2;

	}


	/**
	 * Measure the widest line of browser canvas text.
	 *
	 * @param {string} font CSS canvas-font shorthand, such as `16px monospace`
	 * @param {string} text Text to measure
	 * @returns {number} Width of the widest line in logical pixels
	 */
	bm.Draw.canvasTextWidth = function( font, text ) {

		const context = bm.Draw._getLineContext();

		context.save();
		context.font = font;

		const width = Math.max( ...String( text ).split( '\n' ).map( line => context.measureText( line ).width ) );

		context.restore();

		return width;

	};


	/**
	 * Draw browser canvas text into the same glowing line layer as vector assets.
	 *
	 * Its arguments mirror bm.Draw.vectorText(), but `font` is standard Canvas 2D
	 * font shorthand. This module deliberately has no vector-font dependency.
	 *
	 * @param {string} font CSS canvas-font shorthand, such as `16px monospace`
	 * @param {string} text Text to draw
	 * @param {number} x Baseline start horizontal coordinate
	 * @param {number} y Baseline start vertical coordinate
	 * @param {Object} [options={}] Draw options
	 * @param {'left'|'center'|'right'} [options.align='left'] Horizontal alignment
	 * @param {CanvasTextBaseline} [options.baseline='alphabetic'] Vertical alignment
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @param {number} [options.lineHeight] Gap between multiline baselines
	 * @returns {number} Width of the widest rendered line
	 */
	bm.Draw.canvasText = function( font, text, x, y, options = {} ) {

		const context = bm.Draw._getLineContext( options );
		const lines = String( text ).split( '\n' );
		const lineHeight = options.lineHeight ?? lineHeightForFont( font );

		bm.Draw._prepareLineContext( context, options );
		// Canvas text is filled rather than stroked, so mirror the normal draw colour.
		context.fillStyle = options.colour || '#ffffff';
		context.font = font;
		context.textAlign = options.align || 'left';
		context.textBaseline = options.baseline || 'alphabetic';

		for ( let lineIndex = 0; lineIndex < lines.length; lineIndex++ ) {
			// Browser text is filled rather than path-stroked, but uses the same
			// shared shadow and crisp-pass sequence as every vector primitive.
			bm.Draw._drawWithGlow(
				context,
				options,
				context.fillStyle,
				() => context.fillText( lines[ lineIndex ], x, y + lineIndex * lineHeight )
			);
		}

		const width = Math.max( ...lines.map( line => context.measureText( line ).width ) );

		context.restore();

		return width;

	};

} )( bm );


( function( bm ) {

	/**
	 * Return whether the configured generic text API should use a browser font.
	 *
	 * @returns {boolean} True when canvas text is selected
	 * @private
	 */
	function usesCanvasText() {

		return bm.CONFIG[ CONFIG_TEXT_RENDERER ] === 'canvas';

	}


	/**
	 * Choose a configured browser font, allowing one draw-call override.
	 *
	 * @param {Object} options Generic text draw options
	 * @returns {string} CSS Canvas 2D font shorthand
	 * @private
	 */
	function canvasFont( options ) {

		return options.font || bm.CONFIG[ CONFIG_TEXT_FONT ];

	}


	/**
	 * Choose a vector font, allowing one draw-call override.
	 *
	 * @param {Object} options Generic text draw options
	 * @returns {Object} Vector font data
	 * @private
	 */
	function vectorFont( options ) {

		return options.font || bm.Font.default;

	}


	/**
	 * Measure generic text using the backend selected by TEXT_RENDERER.
	 *
	 * @param {string} text Text to measure
	 * @param {Object} [options={}] Text options
	 * @param {string|Object} [options.font] Backend-specific font override
	 * @returns {number} Width of the widest line in screen pixels
	 */
	bm.Draw.textWidth = function( text, options = {} ) {

		if ( usesCanvasText() ) {
			return bm.Draw.canvasTextWidth( canvasFont( options ), text );
		}

		return bm.Draw.vectorTextWidth( vectorFont( options ), text, options );

	};


	/**
	 * Draw generic text using the backend selected by TEXT_RENDERER.
	 *
	 * Vector text remains the default. Canvas text receives the same centred-y
	 * convention as the vector default, while canvasText() itself stays a direct
	 * baseline-oriented counterpart to vectorText().
	 *
	 * @param {string} text Text to draw
	 * @param {number} x Horizontal position
	 * @param {number} y Vertical centre position
	 * @param {Object} [options={}] Text options
	 * @param {string|Object} [options.font] Backend-specific font override
	 * @returns {number} Width of the widest rendered line
	 */
	bm.Draw.text = function( text, x, y, options = {} ) {

		if ( usesCanvasText() ) {
			return bm.Draw.canvasText(
				canvasFont( options ),
				text,
				x,
				y,
				{ ...options, baseline: 'middle' }
			);
		}

		const font = vectorFont( options );
		const scale = options.scale ?? ( options.size || 16 ) / font.height;

		return bm.Draw.vectorText( font, text, x, y + font.height * scale / 2, { ...options, scale } );

	};

} )( bm );


( function( bm ) {

	/**
	 * Small named-scene manager for title, gameplay, pause, and results screens.
	 */
	bm.Scenes = {};

	const scenes = new Map();
	let currentName = null;
	let currentScene = null;


	/**
	 * Register or replace a named scene.
	 *
	 * @param {string} name Unique scene name
	 * @param {Object} scene Scene callbacks
	 * @param {Function} [scene.enter] Called after this scene becomes active
	 * @param {Function} [scene.exit] Called before another scene replaces it
	 * @param {Function} [scene.update] Called at the fixed engine update rate with delta time
	 * @param {Function} [scene.render] Called once per display render
	 * @returns {void}
	 */
	bm.Scenes.add = function( name, scene ) {

		scenes.set( name, scene );

	};


	/**
	 * Make a named scene active.
	 *
	 * @param {string} name Scene name to activate
	 * @returns {void}
	 */
	bm.Scenes.set = function( name ) {

		const nextScene = scenes.get( name );

		if ( !nextScene ) {
			throw new Error( `BeepMicro Scenes: unknown scene "${name}"` );
		}

		if ( currentScene === nextScene ) return;

		const previousName = currentName;

		currentScene?.exit?.( name );
		currentName = name;
		currentScene = nextScene;
		currentScene.enter?.( previousName );

	};


	/**
	 * Return the name of the active scene, or null before a scene is selected.
	 *
	 * @returns {string|null} Active scene name
	 */
	bm.Scenes.current = function() {

		return currentName;

	};


	/**
	 * Start the fixed-step BeepMicro loop using scene update and render callbacks.
	 * Changing scenes automatically changes both callbacks for later updates and renders.
	 *
	 * @param {string} initialScene First scene to activate
	 * @returns {void}
	 */
	bm.Scenes.start = function( initialScene ) {

		bm.Scenes.set( initialScene );
		bm.frame( bm.Scenes.update, bm.Scenes.render );

	};


	/**
	 * Run the active scene's update callback.
	 *
	 * @param {number} deltaTime Elapsed time in seconds
	 * @returns {void}
	 */
	bm.Scenes.update = function( deltaTime ) {

		currentScene?.update?.( deltaTime );

	};


	/**
	 * Run the active scene's render callback.
	 *
	 * @returns {void}
	 */
	bm.Scenes.render = function() {

		currentScene?.render?.();

	};

} )( bm );


( function( bm ) {

	/**
	 * Action-based keyboard and standard-gamepad input for real-time games.
	 *
	 * Keyboard and controller sources are combined behind named actions, so one
	 * `held()` or `pressed()` check works for either device. Common actions need
	 * no setup:
	 *
	 * - Movement: `left`, `right`, `up`, and `down` use arrow keys or WASD plus
	 *   the D-pad or left stick.
	 * - Face buttons: `buttonA` and `buttonB` use X/C plus gamepad A/B.
	 * - Primary actions: `fire`, `action`, `launch`, `jump`, `shoot`, `play`, and
	 *   `next` use Space plus gamepad A.
	 * - Confirmation: `select` and `confirm` use Enter or Space plus gamepad A.
	 * - Navigation: `restart` uses R/Start; `pause` uses Escape/Start; and `back`
	 *   or `cancel` use Escape/gamepad B.
	 *
	 * `bind()` replaces an action's keyboard defaults only. Its standard gamepad
	 * mapping remains active, while `bindGamepad()` defines custom gamepad actions.
	 *
	 * @example
	 * if ( bm.Input.held( 'left' ) ) player.x -= speed * deltaTime;
	 * if ( bm.Input.pressed( 'jump' ) ) jump();
	 * if ( bm.Input.pressed( 'buttonB' ) ) openMap();
	 */
	bm.Input = {};

	// Physical key state is private; games use named actions through bm.Input.
	const heldKeys = new Set();
	const pressedKeys = new Set();
	/** Common actions work immediately with familiar keyboard controls. */
	const bindings = {
		left: [ 'ArrowLeft', 'KeyA' ],
		right: [ 'ArrowRight', 'KeyD' ],
		up: [ 'ArrowUp', 'KeyW' ],
		down: [ 'ArrowDown', 'KeyS' ],
		// Pico-8-style face buttons keep short letter action names free for games.
		buttonA: [ 'KeyX' ],
		buttonB: [ 'KeyC' ],
		fire: [ 'Space' ],
		action: [ 'Space' ],
		launch: [ 'Space' ],
		jump: [ 'Space' ],
		shoot: [ 'Space' ],
		play: [ 'Space' ],
		next: [ 'Space' ],
		select: [ 'Enter', 'Space' ],
		confirm: [ 'Enter', 'Space' ],
		restart: [ 'KeyR' ],
		pause: [ 'Escape' ],
		back: [ 'Escape' ],
		cancel: [ 'Escape' ],
	};
	const previousGamepadActions = new Set();
	const GAMEPAD_DEAD_ZONE = 0.45;

	/**
	 * Default standard-gamepad mappings.
	 *
	 * Existing examples already use these action names, so a gamepad works
	 * without requiring each game to declare a separate control scheme.
	 */
	const gamepadBindings = {
		left: { buttons: [ 14 ], axis: { index: 0, direction: -1 } },
		right: { buttons: [ 15 ], axis: { index: 0, direction: 1 } },
		up: { buttons: [ 12 ], axis: { index: 1, direction: -1 } },
		down: { buttons: [ 13 ], axis: { index: 1, direction: 1 } },
		buttonA: { buttons: [ 0 ] },
		buttonB: { buttons: [ 1 ] },
		fire: { buttons: [ 0 ] },
		action: { buttons: [ 0 ] },
		launch: { buttons: [ 0 ] },
		jump: { buttons: [ 0 ] },
		shoot: { buttons: [ 0 ] },
		play: { buttons: [ 0 ] },
		next: { buttons: [ 0 ] },
		select: { buttons: [ 0, 9 ] },
		confirm: { buttons: [ 0 ] },
		restart: { buttons: [ 9 ] },
		pause: { buttons: [ 9 ] },
		back: { buttons: [ 1 ] },
		cancel: { buttons: [ 1 ] },
	};


	/**
	 * Associate one or more physical keyboard codes with a game action.
	 *
	 * This replaces the action's default keyboard keys but leaves its standard
	 * gamepad mapping intact. Use bindGamepad() to customise that mapping too.
	 *
	 * @param {string} action Game-defined action name; may replace a standard action
	 * @param {string|string[]} keys KeyboardEvent.code values
	 * @returns {void}
	 */
	bm.Input.bind = function( action, keys ) {

		bindings[ action ] = Array.isArray( keys ) ? keys : [ keys ];

	};


	/**
	 * Bind a gamepad button or stick direction to a custom game action.
	 *
	 * @param {string} action Game-defined action name
	 * @param {Object} options Gamepad binding options
	 * @param {number[]} [options.buttons=[]] Standard Gamepad API button indexes
	 * @param {{index:number, direction:number}} [options.axis] Stick axis and direction
	 * @returns {void}
	 */
	bm.Input.bindGamepad = function( action, options ) {

		gamepadBindings[ action ] = {
			buttons: options.buttons || [],
			axis: options.axis,
		};

	};


	/**
	 * Check whether an action is currently held down.
	 *
	 * @param {string} action Action name, such as left, jump, buttonA, or a custom binding
	 * @returns {boolean} True while any bound key is held
	 */
	bm.Input.held = function( action ) {

		const keyboardHeld = ( bindings[ action ] || [] ).some( key => heldKeys.has( key ) );

		return keyboardHeld || gamepadActionHeld( action );

	};


	/**
	 * Check whether an action was pressed during the current game frame.
	 *
	 * @param {string} action Action name, such as select, buttonA, or a custom binding
	 * @returns {boolean} True only during the first frame of a key press
	 */
	bm.Input.pressed = function( action ) {

		const keyboardPressed = ( bindings[ action ] || [] ).some( key => pressedKeys.has( key ) );
		const gamepadPressed = gamepadActionHeld( action ) && !previousGamepadActions.has( action );

		return keyboardPressed || gamepadPressed;

	};


	/**
	 * Clear one-frame key presses. Games call this after reading input each frame.
	 *
	 * @returns {void}
	 */
	bm.Input.endFrame = function() {

		pressedKeys.clear();
		previousGamepadActions.clear();

		for ( const action of Object.keys( gamepadBindings ) ) {
			if ( gamepadActionHeld( action ) ) {
				previousGamepadActions.add( action );
			}
		}

	};


	/**
	 * Forget currently held keyboard actions and one-frame input events.
	 *
	 * Games can call this after a modal prompt or between scenes so a key released
	 * while the browser was not focused cannot continue to move a player.
	 *
	 * @returns {void}
	 */
	bm.Input.clear = function() {

		heldKeys.clear();
		pressedKeys.clear();
		previousGamepadActions.clear();

	};


	/**
	 * Check whether any connected standard gamepad currently holds an action.
	 *
	 * @param {string} action Action name
	 * @returns {boolean} True when a connected controller activates the action
	 * @private
	 */
	function gamepadActionHeld( action ) {

		const binding = gamepadBindings[ action ];

		if ( !binding || !navigator.getGamepads ) return false;

		for ( const gamepad of navigator.getGamepads() ) {

			if ( !gamepad?.connected ) continue;

			const buttonHeld = binding.buttons.some( index => gamepad.buttons[ index ]?.pressed );

			if ( buttonHeld ) return true;

			if ( binding.axis ) {
				const value = gamepad.axes[ binding.axis.index ] || 0;
				const threshold = GAMEPAD_DEAD_ZONE * binding.axis.direction;
				const axisHeld = binding.axis.direction < 0 ? value <= threshold : value >= threshold;

				if ( axisHeld ) return true;
			}

		}

		return false;

	}


	/**
	 * Record a key-down event and stop it scrolling the page when it is bound.
	 */
	window.addEventListener(
		'keydown',
		event => {

			if ( !heldKeys.has( event.code ) ) {
				pressedKeys.add( event.code );
			}

			heldKeys.add( event.code );

			const boundKeys = Object.values( bindings ).flat();
			if ( boundKeys.includes( event.code ) ) {
				event.preventDefault();
			}

		}
	);


	// Native prompts and switching applications can leave keys stuck down.
	window.addEventListener( 'blur', bm.Input.clear );


	/**
	 * Record a key release.
	 */
	window.addEventListener(
		'keyup',
		event => {

			heldKeys.delete( event.code );

		}
	);

} )( bm );


( function( bm ) {

	/**
	 * Small reusable menus for scene-driven title and pause screens.
	 *
	 * A menu deliberately stores no global state: create one menu for each screen
	 * that needs it, then call its update() and render() methods from that scene.
	 */
	bm.Menu = {};


	/**
	 * Create a keyboard- and gamepad-friendly vertical menu.
	 *
	 * The default `up`, `down`, and `select` actions work immediately with arrow
	 * keys/WASD and D-pad/left stick/A; games may replace any action binding when
	 * needed.
	 *
	 * @param {(string|Object)[]} items Menu labels or item objects
	 * @param {string} [items[].label] Label shown for an item object
	 * @param {Function} [items[].select] Callback when the item is selected
	 * @param {Object} [options={}] Display and input options
	 * @param {number} [options.x=320] Horizontal menu centre
	 * @param {number} [options.y=240] Vertical position of the first item
	 * @param {number} [options.lineHeight=28] Space between menu items
	 * @param {number} [options.size=18] Label size in pixels
	 * @param {string} [options.colour='#77e8ff'] Unselected label colour
	 * @param {string} [options.selectedColour='#ffffff'] Selected label colour
	 * @param {string} [options.marker='>'] Selected-item marker, drawn beside its label
	 * @param {boolean} [options.touch=true] Whether visible rows can be tapped
	 * @param {number} [options.tapWidth=280] Width of each tappable row in pixels
	 * @param {boolean} [options.screen=true] Draw and receive taps in fixed UI space
	 * @param {string} [options.upAction='up'] Input action that moves upward
	 * @param {string} [options.downAction='down'] Input action that moves downward
	 * @param {string} [options.selectAction='select'] Input action that chooses an item
	 * @returns {Object} Independent menu controller
	 */
	bm.Menu.create = function( items, options = {} ) {

		const entries = items.map(
			item => typeof item === 'string' ? { label: item } : item
		);
		let selected = 0;
		let tappedIndex = null;
		let touchEnabled = options.touch !== false;

		const settings = {
			x: options.x ?? 320,
			y: options.y ?? 240,
			lineHeight: options.lineHeight ?? 28,
			size: options.size ?? 18,
			colour: options.colour || '#77e8ff',
			selectedColour: options.selectedColour || '#ffffff',
			marker: options.marker ?? '>',
			screen: options.screen ?? true,
			tapWidth: options.tapWidth ?? 280,
			upAction: options.upAction || 'up',
			downAction: options.downAction || 'down',
			selectAction: options.selectAction || 'select',
		};


		/**
		 * Move the selection by one item, wrapping at either end.
		 *
		 * @param {number} direction Selection direction: -1 or 1
		 * @returns {void}
		 * @private
		 */
		function move( direction ) {

			if ( !entries.length ) return;

			selected = ( selected + direction + entries.length ) % entries.length;

		}


		/**
		 * Store a tapped item for the next update, keeping callbacks frame-safe.
		 *
		 * @param {PointerEvent} event Browser pointer event
		 * @returns {void}
		 * @private
		 */
		function handlePointer( event ) {

			if ( !touchEnabled ) return;

			const point = bm.pointerPosition( event, settings.screen );
			const itemIndex = Math.floor(
				( point.y - settings.y + settings.lineHeight / 2 ) / settings.lineHeight
			);
			const isInMenu = Math.abs( point.x - settings.x ) <= settings.tapWidth / 2;

			if ( !isInMenu || itemIndex < 0 || itemIndex >= entries.length ) return;

			// A tap both shows the new selection and chooses it on the next game frame.
			selected = itemIndex;
			tappedIndex = itemIndex;
			event.preventDefault();

		}


		// One canvas listener is enough: inactive menus discard queued taps.
		bm.Core.canvas?.addEventListener( 'pointerdown', handlePointer, { passive: false } );


		return {

			/**
			 * Move selection and run the selected item's callback when chosen.
			 *
			 * @returns {void}
			 */
			update() {

				if ( bm.Input.pressed( settings.upAction ) ) move( -1 );
				if ( bm.Input.pressed( settings.downAction ) ) move( 1 );

				if ( tappedIndex !== null ) {
					const index = tappedIndex;

					tappedIndex = null;
					entries[ index ]?.select?.( entries[ index ], index );
				} else if ( bm.Input.pressed( settings.selectAction ) ) {
					entries[ selected ]?.select?.( entries[ selected ], selected );
				}

			},


			/**
			 * Draw centred labels and place the active marker beside, not inside, them.
		 *
		 * @returns {void}
			 */
			render() {

				entries.forEach(
					( item, index ) => {

						const isSelected = index === selected;

						const textOptions = {
							align: 'center',
							size: settings.size,
							colour: isSelected ? settings.selectedColour : settings.colour,
							screen: settings.screen,
						};
						const y = settings.y + index * settings.lineHeight;

						bm.Draw.text(
							item.label,
							settings.x,
							y,
							textOptions
						);

						if ( isSelected && settings.marker ) {
							const labelLeft = settings.x - bm.Draw.textWidth( item.label, textOptions ) / 2;

							bm.Draw.text(
								settings.marker,
								labelLeft - settings.size * .35,
								y,
								{
									align: 'right',
									size: settings.size,
									colour: settings.selectedColour,
									screen: settings.screen,
								}
							);
						}

					}
				);

			},


			/**
			 * Return the zero-based index of the active item.
			 *
			 * @returns {number} Zero-based active item index
			 */
			selected() {

				return selected;

			},


			/**
			 * Choose an item by index, wrapping safely around the menu.
			 *
			 * @param {number} index Item index to select
			 * @returns {void}
			 */
			setSelected( index ) {

				if ( entries.length ) selected = ( index % entries.length + entries.length ) % entries.length;

			},


			/**
			 * Allow this menu to receive taps, useful when its scene becomes active.
			 *
			 * @returns {void}
			 */
			enableTouch() {

				touchEnabled = true;

			},


			/**
			 * Ignore taps while another scene is active and discard any queued tap.
			 *
			 * @returns {void}
			 */
			disableTouch() {

				touchEnabled = false;
				tappedIndex = null;

			},

		};

	};

} )( bm );


( function( bm ) {

	/**
	 * Local high-score tables with optional remote-service hooks.
	 *
	 * The module stores scores in localStorage by default. A game can later
	 * provide asynchronous load and save handlers for its own online service
	 * without changing its local-score workflow.
	 */
	bm.Highscores = {};

	const DEFAULT_LIST = 'default';
	const DEFAULT_LIMIT = 10;
	const DEFAULT_NAME = 'GUEST';
	let storagePrefix = 'beepmicro-highscores';
	const defaultTables = {};


	/**
	 * Set the localStorage key prefix used by this game.
	 *
	 * Each game should use a distinct prefix so its score tables do not overlap
	 * with another BeepMicro game played in the same browser.
	 *
	 * @param {string} prefix Local-storage key prefix
	 * @returns {void}
	 */
	bm.Highscores.setStoragePrefix = function( prefix ) {

		storagePrefix = prefix;

	};


	/**
	 * Set the entries shown before a local table has been saved.
	 *
	 * Default entries are useful as targets for a new player. They are copied into
	 * local storage with the first submitted score, and reappear after clear().
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {Object[]} [scores=[]] Seed entries containing name and score
	 * @param {number} [limit=10] Maximum number of default entries to retain
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {void}
	 */
	bm.Highscores.setDefaults = function( listName = DEFAULT_LIST, scores = [], limit = DEFAULT_LIMIT, options = {} ) {

		defaultTables[ storageKey( listName ) ] = normaliseScores( scores, limit, options );

	};


	/**
	 * Set one named target entry for a new high-score table.
	 *
	 * This is a compact shortcut for setDefaults() when players only need one
	 * score or time to beat. The target follows the supplied table sort options.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {number} [score=0] Target score or elapsed seconds
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {void}
	 */
	bm.Highscores.setTarget = function( listName = DEFAULT_LIST, score = 0, options = {} ) {

		bm.Highscores.setDefaults( listName, [ { name: 'TARGET', score } ], DEFAULT_LIMIT, options );

	};


	/**
	 * Load one local high-score table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {Object} [options={}] Table options
	 * @param {'asc'|'desc'} [options.order='desc'] Score order; use asc for best times
	 * @param {boolean} [options.time=false] Preserve score decimals as elapsed seconds
	 * @returns {{name:string, score:number}[]} Sorted score entries
	 */
	bm.Highscores.load = function( listName = DEFAULT_LIST, options = {} ) {

		try {
			const savedScores = localStorage.getItem( storageKey( listName ) );

			// Normalising also returns fresh entries, so add() cannot mutate the
			// reusable defaults before the first real score is saved.
			if ( !savedScores ) return normaliseScores( defaultTables[ storageKey( listName ) ] || [], DEFAULT_LIMIT, options );

			return normaliseScores( JSON.parse( savedScores ), DEFAULT_LIMIT, options );
		} catch ( error ) {

			// Private browsing or damaged saved data should never stop a game running.
			return [];

		}

	};


	/**
	 * Replace one local high-score table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {Object[]} scores Score entries to save
	 * @param {number} [limit=10] Maximum number of scores to retain
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {{name:string, score:number}[]} Saved, sorted score table
	 */
	bm.Highscores.save = function( listName = DEFAULT_LIST, scores = [], limit = DEFAULT_LIMIT, options = {} ) {

		const savedScores = normaliseScores( scores, limit, options );

		try {
			localStorage.setItem( storageKey( listName ), JSON.stringify( savedScores ) );
		} catch ( error ) {

			// The returned value is still useful when browser storage is unavailable.
		}

		return savedScores;

	};


	/**
	 * Add a score to a named local table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {string} [name='GUEST'] Player name
	 * @param {number} [score=0] Numeric score or elapsed seconds when options.time is true
	 * @param {number} [limit=10] Maximum number of scores to retain
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {{name:string, score:number}[]} Updated score table
	 */
	bm.Highscores.add = function( listName = DEFAULT_LIST, name = DEFAULT_NAME, score = 0, limit = DEFAULT_LIMIT, options = {} ) {

		const scores = bm.Highscores.load( listName, options );
		const submittedName = cleanName( name ) || DEFAULT_NAME;

		scores.push( { name: submittedName, score } );
		saveLastName( submittedName );

		return bm.Highscores.save( listName, scores, limit, options );

	};


	/**
	 * Ask for a short player name using the browser's built-in prompt dialog.
	 *
	 * The result is uppercased for simple vector fonts and reduced to ten safe
	 * display characters: letters and numbers only.
	 * The most recently submitted name for this game is offered by default, unless
	 * the caller provides a non-empty defaultName override.
	 * Cancelling returns null so the game can leave the score unsaved; entering
	 * no valid characters uses the supplied fallback instead.
	 *
	 * @param {string} [defaultName] Optional name that overrides the remembered name
	 * @returns {string|null} Cleaned player name, or null when cancelled
	 */
	bm.Highscores.promptName = function( defaultName = '' ) {

		const fallback = cleanName( defaultName ) || loadLastName() || DEFAULT_NAME;

		if ( typeof window.prompt !== 'function' ) return fallback;

		const answer = window.prompt(
			'ENTER NAME: MAX 10 CHARACTERS\nA-Z AND 0-9 ONLY',
			fallback
		);

		if ( answer === null ) return null;

		return cleanName( answer ) || fallback;

	};


	/**
	 * Prompt for a player name, then add the score to a local table.
	 *
	 * This is the usual one-call score-saving method for an arcade game. Games
	 * still may use add() directly when their own name-entry UI is preferred.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {number} [score=0] Numeric score
	 * @param {number} [limit=10] Maximum number of scores to retain
	 * @param {string} [defaultName] Optional name that overrides the remembered name
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {{name:string, score:number}[]|null} Updated table, or null when cancelled
	 */
	bm.Highscores.addPrompted = function(
		listName = DEFAULT_LIST,
		score = 0,
		limit = DEFAULT_LIMIT,
		defaultName = '',
		options = {}
	) {

		const name = bm.Highscores.promptName( defaultName );

		if ( name === null ) return null;

		return bm.Highscores.add( listName, name, score, limit, options );

	};


	/**
	 * Remove one local high-score table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @returns {void}
	 */
	bm.Highscores.clear = function( listName = DEFAULT_LIST ) {

		try {
			localStorage.removeItem( storageKey( listName ) );
		} catch ( error ) {

			// Clearing a missing or inaccessible local table is harmless.
		}

	};


	/**
	 * Draw a local high-score table using either vector or temporary Canvas text.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {number} [x=0] Left text position
	 * @param {number} [y=0] First text baseline
	 * @param {Object} [options={}] Display options
	 * @param {Object} [options.font] Vector font created by bm.Font.create()
	 * @param {string} [options.title='HIGH SCORES'] Heading text
	 * @param {number} [options.lineHeight=18] Distance between lines in pixels
	 * @param {number} [options.limit=10] Maximum visible entries
	 * @param {'asc'|'desc'} [options.order='desc'] Display order; use asc for best times
	 * @param {boolean} [options.time=false] Format scores as elapsed seconds
	 * @param {number} [options.columnGap=10] Gap between the left-aligned columns
	 * @param {string|false} [options.emptyMessage='NO SCORES YET'] Text for an empty table; false hides it
	 * @param {boolean} [options.screen=true] Draw in fixed UI space
	 * @returns {void}
	 */
	bm.Highscores.draw = function( listName = DEFAULT_LIST, x = 0, y = 0, options = {} ) {

		const lineHeight = options.lineHeight || 18;
		const scores = bm.Highscores.load( listName, options ).slice( 0, options.limit || DEFAULT_LIMIT );
		const drawOptions = { screen: true, ...options, align: 'left' };
		const emptyMessage = options.emptyMessage ?? 'NO SCORES YET';

		if ( !scores.length ) {
			// Keep the empty state on the same first-row baseline as a real entry.
			if ( emptyMessage ) bm.Draw.text( emptyMessage, x, y + lineHeight, drawOptions );
			return;
		}

		const gap = options.columnGap ?? 10;
		const rankWidth = bm.Draw.textWidth( `${scores.length}.`, drawOptions );
		const nameWidth = Math.max( 0, ...scores.map( entry => bm.Draw.textWidth( entry.name, drawOptions ) ) );
		const nameX = x + rankWidth + gap;
		const scoreX = nameX + nameWidth + gap;

		for ( let index = 0; index < scores.length; index++ ) {

			const entry = scores[ index ];
			const score = options.time ? formatTime( entry.score ) : formatNumber( entry.score );
			const rowY = y + ( index + 1 ) * lineHeight;

			// Draw fields independently rather than padding strings. This works with
			// proportional browser fonts and variable-width vector glyphs alike.
			bm.Draw.text( `${index + 1}.`, x, rowY, drawOptions );
			bm.Draw.text( entry.name, nameX, rowY, drawOptions );
			// Scores are numeric internally, while both text backends receive text.
			bm.Draw.text( String( score ), scoreX, rowY, drawOptions );

		}

	};


	/**
	 * Create the localStorage key for one named score table.
	 *
	 * @param {string} listName Table name
	 * @returns {string} Storage key
	 * @private
	 */
	function storageKey( listName ) {

		return `${storagePrefix}:${listName}`;

	}


	/**
	 * Create the game-wide key used to remember a player's most recent name.
	 *
	 * @returns {string} Local-storage key
	 * @private
	 */
	function nameKey() {

		return `${storagePrefix}:last-name`;

	}


	/**
	 * Read a previously submitted name without allowing storage failures to affect play.
	 *
	 * @returns {string} Clean remembered name, or an empty string when unavailable
	 * @private
	 */
	function loadLastName() {

		try {
			return cleanName( localStorage.getItem( nameKey() ) );
		} catch ( error ) {

			return '';

		}

	}


	/**
	 * Persist the name from a successful score submission for the next prompt.
	 *
	 * @param {string} name Clean player name
	 * @returns {void}
	 * @private
	 */
	function saveLastName( name ) {

		try {
			localStorage.setItem( nameKey(), name );
		} catch ( error ) {

			// Name remembering is a convenience and must stay optional.
		}

	}


	/**
	 * Clean, sort, and limit score data before it is displayed or persisted.
	 *
	 * @param {Object[]} scores Potential score entries
	 * @param {number} [limit=10] Maximum output length
	 * @param {Object} [options={}] Table options
	 * @returns {{name:string, score:number}[]} Valid score entries
	 * @private
	 */
	function normaliseScores( scores, limit = DEFAULT_LIMIT, options = {} ) {

		if ( !Array.isArray( scores ) ) return [];

		return scores
			.filter( entry => Number.isFinite( Number( entry?.score ) ) )
			.map(
				entry => ( {
					name: cleanName( entry.name ) || DEFAULT_NAME,
					// Ordinary arcade scores remain integers. Times retain centiseconds,
					// giving readable race-style tables without storing floating-point noise.
					score: options.time
						? Math.max( 0, Math.round( Number( entry.score ) * 100 ) ) / 100
						: Math.floor( Number( entry.score ) ),
				} )
			)
			.sort( ( a, b ) => options.order === 'asc' ? a.score - b.score : b.score - a.score )
			.slice( 0, limit );

	}


	/**
	 * Format elapsed seconds as M:SS.CC, adding hours only when required.
	 *
	 * @param {number} seconds Elapsed time in seconds
	 * @returns {string} Compact clock display
	 * @private
	 */
	function formatTime( seconds ) {

		const centiseconds = Math.max( 0, Math.round( Number( seconds ) * 100 ) || 0 );
		const minutes = Math.floor( centiseconds / 6000 );
		const secondPart = Math.floor( centiseconds / 100 ) % 60;
		const fractionPart = centiseconds % 100;
		const minutePart = minutes % 60;
		const prefix = minutes >= 60 ? `${Math.floor( minutes / 60 )}:${String( minutePart ).padStart( 2, '0' )}` : minutePart;

		return `${prefix}:${String( secondPart ).padStart( 2, '0' )}.${String( fractionPart ).padStart( 2, '0' )}`;

	}


	/**
	 * Add comma thousands separators to an ordinary integer score.
	 *
	 * @param {number} score Numeric score
	 * @returns {string} Readable score, such as 12,500
	 * @private
	 */
	function formatNumber( score ) {

		return String( score ).replace( /\B(?=(\d{3})+(?!\d))/g, ',' );

	}


	/**
	 * Restrict a displayed arcade name to compact, predictable characters.
	 *
	 * @param {*} value Potential player name
	 * @returns {string} Uppercase name containing only allowed characters
	 * @private
	 */
	function cleanName( value ) {

		return String( value || '' )
			.toUpperCase()
			.replace( /[^A-Z0-9]/g, '' )
			.slice( 0, 10 );

	}

} )( bm );


( function( bm ) {

	/**
	 * Optional remote high-score hooks.
	 *
	 * This is intentionally separate from local high scores so an offline arcade
	 * game does not include async service code in its submission-sized bundle.
	 */
	let loadHandler = null;
	let saveHandler = null;


	/**
	 * Register the game's own remote load and save functions.
	 *
	 * @param {Object} handlers Remote callbacks
	 * @param {Function} [handlers.load] Async callback receiving a list name
	 * @param {Function} [handlers.save] Async callback receiving list name and scores
	 * @returns {void}
	 */
	bm.Highscores.setRemoteHandlers = function( handlers = {} ) {

		loadHandler = handlers.load || null;
		saveHandler = handlers.save || null;

	};


	/**
	 * Load a table through the registered remote callback, when present.
	 *
	 * @param {string} [listName='default'] Table name supplied to the game callback
	 * @returns {Promise<*|null>} Callback result, or null without a handler
	 */
	bm.Highscores.loadRemote = async function( listName = 'default' ) {

		return loadHandler ? await loadHandler( listName ) : null;

	};


	/**
	 * Save the current local table through the registered remote callback.
	 *
	 * @param {string} [listName='default'] Table name supplied to the game callback
	 * @param {Object} [options={}] Local table options, such as time and order
	 * @returns {Promise<*|null>} Callback result, or null without a handler
	 */
	bm.Highscores.saveRemote = async function( listName = 'default', options = {} ) {

		return saveHandler ? await saveHandler( listName, bm.Highscores.load( listName, options ) ) : null;

	};

} )( bm );


( function( bm ) {

	/**
	 * Small geometric collision tests for games that do not need a physics engine.
	 */
	bm.Collision = {};


	/**
	 * Test two circles for overlap.
	 *
	 * @param {{x:number, y:number, radius:number}} a First circle
	 * @param {{x:number, y:number, radius:number}} b Second circle
	 * @returns {boolean} True when the circles touch or overlap
	 */
	bm.Collision.circleCircle = function( a, b ) {

		const combinedRadius = a.radius + b.radius;
		const distanceSquared = ( a.x - b.x ) ** 2 + ( a.y - b.y ) ** 2;

		return distanceSquared <= combinedRadius ** 2;

	};


	/**
	 * Test a line segment against a circle.
	 *
	 * This is useful for fast bullets: test the complete movement from the old
	 * position to the new position instead of testing only the final point.
	 *
	 * @param {number} x1 Line start horizontal coordinate
	 * @param {number} y1 Line start vertical coordinate
	 * @param {number} x2 Line end horizontal coordinate
	 * @param {number} y2 Line end vertical coordinate
	 * @param {{x:number, y:number, radius:number}} circle Circle to test
	 * @returns {boolean} True when the segment touches or crosses the circle
	 */
	bm.Collision.lineCircle = function( x1, y1, x2, y2, circle ) {

		const deltaX = x2 - x1;
		const deltaY = y2 - y1;
		const lengthSquared = deltaX * deltaX + deltaY * deltaY;

		// Project the circle centre onto the line and keep the result on the segment.
		const projection = lengthSquared
			? bm.Util.clamp(
				( ( circle.x - x1 ) * deltaX + ( circle.y - y1 ) * deltaY ) / lengthSquared,
				0,
				1
			)
			: 0;

		const nearestX = x1 + deltaX * projection;
		const nearestY = y1 + deltaY * projection;
		const distanceSquared = ( nearestX - circle.x ) ** 2 + ( nearestY - circle.y ) ** 2;

		return distanceSquared <= circle.radius ** 2;

	};


	/**
	 * Test a circle against an axis-aligned box centred on x and y.
	 *
	 * @param {{x:number, y:number, radius:number}} circle Circle to test
	 * @param {{x:number, y:number, width:number, height:number}} box Box to test
	 * @returns {boolean} True when the shapes touch or overlap
	 */
	bm.Collision.circleBox = function( circle, box ) {

		const nearestX = bm.Util.clamp(
			circle.x,
			box.x - box.width / 2,
			box.x + box.width / 2
		);
		const nearestY = bm.Util.clamp(
			circle.y,
			box.y - box.height / 2,
			box.y + box.height / 2
		);
		const distanceSquared = ( circle.x - nearestX ) ** 2 + ( circle.y - nearestY ) ** 2;

		return distanceSquared <= circle.radius ** 2;

	};

} )( bm );


( function( bm ) {

	/**
	 * Lightweight vector particles.
	 *
	 * Particles use ordinary vector assets and renderer options rather than a
	 * separate visual format. This keeps effects small and visually consistent.
	 */
	bm.Particles = {};

	const particles = [];


	/**
	 * Add one configurable vector particle.
	 *
	 * @param {Object} particle Particle properties
	 * @returns {void}
	 */
	bm.Particles.add = function( particle ) {

		const nextParticle = {
			life: 0.5,
			age: 0,
			vx: 0,
			vy: 0,
			angle: 0,
			spin: 0,
			scale: 1,
			endScale: 0,
			...particle,
		};

		// Remember the original scale so update() can interpolate towards endScale.
		nextParticle.startScale = nextParticle.scale;
		particles.push( nextParticle );

	};


	/**
	 * Advance all active particles and remove expired ones.
	 *
	 * @param {number} deltaTime Elapsed time in seconds
	 * @returns {void}
	 */
	bm.Particles.update = function( deltaTime ) {

		for ( let index = particles.length - 1; index >= 0; index-- ) {

			const particle = particles[ index ];

			particle.age += deltaTime;
			particle.x += particle.vx * deltaTime;
			particle.y += particle.vy * deltaTime;
			particle.angle += particle.spin * deltaTime;
			// Keep this tiny interpolation local so ordinary particles do not need
			// to pull the otherwise optional math module into a jam build.
			particle.scale = particle.startScale + ( particle.endScale - particle.startScale ) * particle.age / particle.life;

			if ( particle.age >= particle.life ) {
				particles.splice( index, 1 );
			}

		}

	};


	/**
	 * Draw every active particle through the normal vector renderer.
	 *
	 * Optional offsets let particles remain in world coordinates while a camera
	 * scrolls the view. Existing `bm.Particles.draw()` calls remain unchanged.
	 *
	 * @param {number} [offsetX=0] Horizontal camera offset to subtract
	 * @param {number} [offsetY=0] Vertical camera offset to subtract
	 * @returns {void}
	 */
	bm.Particles.draw = function( offsetX = 0, offsetY = 0 ) {

		for ( const particle of particles ) {

			bm.Draw.asset(
				particle.asset,
				particle.x - offsetX,
				particle.y - offsetY,
				{
					...particle,
					alpha: 1 - particle.age / particle.life,
				}
			);

		}

	};


	/**
	 * Remove every active particle.
	 *
	 * @returns {void}
	 */
	bm.Particles.clear = function() {

		particles.length = 0;

	};


	/**
	 * Number of active particles.
	 *
	 * @type {number}
	 */
	Object.defineProperty(
		bm.Particles,
		'count',
		{
			get() {

				return particles.length;

			},
		}
	);

} )( bm );


( function( bm ) {

	/**
	 * Optional vector-asset shattering for the base particle module.
	 *
	 * Keeping this effect separate lets games with ordinary spark particles omit
	 * the segment extraction and asset-creation code from their jam bundle.
	 */
	/**
	 * Break every line segment in an asset into its own spinning particle.
	 *
	 * @param {Object} asset Native vector asset to shatter
	 * @param {number} x World horizontal position
	 * @param {number} y World vertical position
	 * @param {Object} [options={}] Particle settings overriding the defaults
	 * @returns {void}
	 */
	bm.Particles.explode = function( asset, x, y, options = {} ) {

		const settings = {
			life: 0.7,
			speed: 110,
			spin: 8,
			scale: 1,
			endScale: 0.15,
			...options,
		};

		for ( const path of asset.paths ) {

			for ( let index = 1; index < path.length; index++ ) {

				const previous = path[ index - 1 ];
				const segment = path[ index ];
				const start = previous.length === 4 ? [ previous[ 2 ], previous[ 3 ] ] : previous;
				const end = segment.length === 4 ? [ segment[ 2 ], segment[ 3 ] ] : segment;
				const middleX = ( start[ 0 ] + end[ 0 ] ) / 2 - asset.originX;
				const middleY = ( start[ 1 ] + end[ 1 ] ) / 2 - asset.originY;

				// Centre each line segment on itself so it spins naturally in flight.
				const particleSegment = segment.length === 4
					? [
						segment[ 0 ] - asset.originX - middleX,
						segment[ 1 ] - asset.originY - middleY,
						end[ 0 ] - asset.originX - middleX,
						end[ 1 ] - asset.originY - middleY,
					]
					: [ end[ 0 ] - asset.originX - middleX, end[ 1 ] - asset.originY - middleY ];
				const particle = bm.asset(
					[ [
						[ start[ 0 ] - asset.originX - middleX, start[ 1 ] - asset.originY - middleY ],
						particleSegment,
					] ]
				);

				const direction = bm.Util.random( 0, Math.PI * 2 );
				const speed = bm.Util.random( settings.speed * 0.45, settings.speed );

				bm.Particles.add(
					{
						...settings,
						asset: particle,
						x: x + middleX,
						y: y + middleY,
						vx: Math.cos( direction ) * speed,
						vy: Math.sin( direction ) * speed,
						spin: bm.Util.random( -settings.spin, settings.spin ),
					}
				);

			}

		}

	};

} )( bm );


( function( bm ) {

	/**
	 * Lightweight Web Audio playback helpers.
	 */
	bm.Audio = {};

	let audioContext;


	/**
	 * Play a short oscillator sound effect.
	 *
	 * Browsers require a user interaction before audio starts. Calling this from
	 * a key or pointer-triggered game event satisfies that requirement.
	 *
	 * @param {number} [frequency=440] Oscillator frequency in hertz
	 * @param {number} [duration=0.08] Effect duration in seconds
	 * @param {OscillatorType} [type='square'] Oscillator waveform
	 * @param {number} [volume=1] Initial gain from 0 to 1
	 * @returns {void}
	 */
	bm.Audio.beep = function( frequency = 440, duration = 0.08, type = 'square', volume = 0.5 ) {

		audioContext ||= new AudioContext();

		const oscillator = audioContext.createOscillator();
		const gain = audioContext.createGain();

		oscillator.type = type;
		oscillator.frequency.value = frequency;

		// Direct assignment is sufficient before the oscillator starts and is
		// smaller than scheduling an identical immediate gain event.
		gain.gain.value = volume;
		// The optional final-quarter fade is currently disabled for louder effects.
		// gain.gain.setValueAtTime( volume, audioContext.currentTime + duration * .75 );
		// gain.gain.linearRampToValueAtTime( 0.001, audioContext.currentTime + duration );

		oscillator.connect( gain ).connect( audioContext.destination );
		oscillator.start();
		oscillator.stop( audioContext.currentTime + duration );

	};

} )( bm );


( function( bm ) {

	/**
	 * Tiny pre-scheduled Web Audio music playback.
	 *
	 * A song is an array of tracks. Each track is
	 * `[ baseFrequency, noteLengthSteps, waveform, events ]`, where `events`
	 * alternates semitone offset and integer start step. This leaves rests out of
	 * the data completely, keeping exported songs small and editor-friendly.
	 */
	bm.Music = {};

	let audioContext;
	let loopTimer = 0;
	let output;
	let phraseStart = 0;
	let song;
	let pendingSong;


	/**
	 * Start one song and optionally loop its complete phrase.
	 *
	 * Call from a player gesture, such as a first key press or menu selection, to
	 * satisfy browser audio rules. Track events are `[ pitch, step, ... ]`; pitch
	 * is a semitone offset from the track's base frequency. Omit tracks to stop.
	 *
	 * @param {Array<[number, number, OscillatorType, number[]]>} [tracks] Song tracks
	 * @param {Object} [options={}] Song-wide playback settings
	 * @param {number} [options.step=.25] Seconds represented by one event step
	 * @param {number} [options.loop=0] Phrase length in steps; zero plays once
	 * @param {number} [options.volume=.15] Master volume from 0 to 1
	 * @returns {void}
	 */
	bm.Music.play = function( tracks, options = {} ) {

		// A new song always replaces the previous phrase. With no track data this
		// compactly acts as the public stop command without a second API method.
		clearTimeout( loopTimer );
		loopTimer = 0;

		if ( output ) {
			output.gain.value = 0;
			output.disconnect();
			output = null;
		}
		phraseStart = 0;
		song = undefined;
		pendingSong = undefined;

		if ( !tracks ) return;

		audioContext ||= new AudioContext();
		audioContext.resume();

		song = { tracks, options };
		phraseStart = audioContext.currentTime + .05;


		/** Schedule one phrase against Web Audio's stable clock. */
		function playPhrase() {
			// A queued edit becomes the next complete phrase, never an abrupt cut.
			if ( pendingSong ) {
				song = pendingSong;
				pendingSong = undefined;
			}

			const step = song.options.step ?? .25;
			const loop = song.options.loop || 0;
			const volume = song.options.volume ?? .15;

			const start = phraseStart;

			// Keep the previous gain connected while the next phrase is scheduled a
			// little early. Its voices are still audible until their exact end time.
			output = audioContext.createGain();
			output.gain.value = volume;
			output.connect( audioContext.destination );

			for ( const track of song.tracks ) {
				const [ base, length, type, events ] = track;

				for ( let index = 0; index < events.length; index += 2 ) {
					const oscillator = audioContext.createOscillator();
					const when = start + events[ index + 1 ] * step;

					oscillator.type = type || 'triangle';
					oscillator.frequency.value = base * 1.06 ** events[ index ];
					oscillator.connect( output );
					oscillator.start( when );
					oscillator.stop( when + length * step );
				}
			}

			if ( loop ) {
				phraseStart += loop * step;
				// Wake just before the next boundary, while the oscillator start times
				// themselves stay locked to the absolute Web Audio clock.
				loopTimer = setTimeout( playPhrase, Math.max( 0, ( phraseStart - audioContext.currentTime - .05 ) * 1000 ) );
			}

		}


		playPhrase();

	};


	/**
	 * Queue replacement music for the following loop boundary.
	 *
	 * Existing notes complete normally, then the next phrase is scheduled using
	 * the supplied tracks. This is useful for live music editors and does not
	 * require a new browser audio gesture.
	 *
	 * @param {Array<[number, number, OscillatorType, number[]]>} tracks Replacement song tracks
	 * @param {Object} [options={}] Replacement song-wide playback settings
	 * @returns {void}
	 */
	bm.Music.update = function( tracks, options = {} ) {

		if ( song && tracks ) pendingSong = { tracks, options };

	};
} )( bm );
