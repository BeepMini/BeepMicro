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


	/**
	 * Create a drawing canvas, or configure a canvas supplied by the game.
	 *
	 * @param {Object} [options={}] Canvas options
	 * @param {HTMLCanvasElement} [options.canvas] Existing canvas to use
	 * @param {number} [options.width=bm.CONFIG.CANVAS_WIDTH] Internal canvas width in pixels
	 * @param {number} [options.height=bm.CONFIG.CANVAS_HEIGHT] Internal canvas height in pixels
	 * @param {number} [options.resolution=bm.CONFIG.RESOLUTION] Physical pixels per game coordinate
	 * @param {HTMLElement} [options.container=document.body] Parent for a new canvas
	 * @returns {HTMLCanvasElement} The active game canvas
	 */
	bm.init = function( options = {} ) {

		const suppliedCanvas = options.canvas;
		const logicalWidth = options.width ?? ( suppliedCanvas ? suppliedCanvas.width : bm.CONFIG.CANVAS_WIDTH );
		const logicalHeight = options.height ?? ( suppliedCanvas ? suppliedCanvas.height : bm.CONFIG.CANVAS_HEIGHT );
		const resolution = Math.max( 1, Number( options.resolution ?? bm.CONFIG.RESOLUTION ) || 1 );

		canvas = suppliedCanvas || document.createElement( 'canvas' );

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
	 * Updates run in steady slices at CONFIG.UPDATE_RATE (60 by default), while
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
	 * @returns {{x:number, y:number}} Logical game position
	 */
	bm.pointerPosition = function( event ) {

		const bounds = canvas.getBoundingClientRect();

		return {
			x: ( event.clientX - bounds.left ) * bm.Core.width / bounds.width,
			y: ( event.clientY - bounds.top ) * bm.Core.height / bounds.height,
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
		const fixedDeltaTime = 1 / bm.CONFIG.UPDATE_RATE;
		const maximumUpdates = bm.CONFIG.MAX_UPDATES_PER_FRAME;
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

} )( bm );


( function( bm ) {

	/**
	 * Optional PNG screenshot support.
	 *
	 * This stays outside core because a jam build normally does not need browser
	 * download code, while the complete BeepMicro bundle can still include it.
	 */
	/** Download the current visible game canvas as a timestamped PNG image. */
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


	/** Capture one screenshot when the configured key is pressed outside key-repeat. */
	window.addEventListener(
		'keydown',
		event => {

			if ( event.code !== bm.CONFIG.SCREENSHOT_KEY || event.repeat ) return;

			event.preventDefault();
			bm.screenshot();

		}
	);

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
	 * Namespace for native vector asset support.
	 */
	bm.Assets = {};


	/**
	 * Create a native BeepMicro vector asset.
	 *
	 * A path is an array of integer `[x, y]` points. Assets may contain one or
	 * more paths, use any coordinate range, and rotate around their origin.
	 *
	 * @param {number[][][]} paths Vector paths
	 * @param {number} [originX=0] Horizontal registration point
	 * @param {number} [originY=0] Vertical registration point
	 * @returns {{paths:number[][][], originX:number, originY:number}} Asset data
	 */
	bm.asset = function( paths, originX = 0, originY = 0 ) {

		return {
			paths,
			originX,
			originY,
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


	/** A reusable one-point asset, useful for dot particles. */
	bm.Shapes.dot = bm.asset( [ [ [ 0, 0 ] ] ] );


	/** Create a centred vector line. */
	bm.Shapes.line = function( length = 1 ) {

		const halfLength = length / 2;

		return bm.asset( [ [ [ -halfLength, 0 ], [ halfLength, 0 ] ] ] );

	};


	/** Create a centred outlined square. */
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


	/** Create a centred cross from two short vector lines. */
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

		for ( let index = 0; index <= count; index++ ) {
			const pointAngle = angle + index / count * Math.PI * 2;

			points.push( [ Math.cos( pointAngle ) * radius, Math.sin( pointAngle ) * radius ] );
		}

		return bm.asset( [ points ] );

	};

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
			for ( const point of path ) {
				minimumX = Math.min( minimumX, point[ 0 ] );
				minimumY = Math.min( minimumY, point[ 1 ] );
				maximumX = Math.max( maximumX, point[ 0 ] );
				maximumY = Math.max( maximumY, point[ 1 ] );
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
		// keeps the text renderer to a tiny lookup and addition per glyph.
		for ( const glyph of Object.values( glyphs ) ) measureGlyph( glyph );

		const height = Math.max( 1, ...Object.values( glyphs ).map( glyph => glyph.height || 0 ) );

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
	 * Vector drawing and final-frame presentation.
	 *
	 * Artwork is first drawn to a private line canvas. The visible canvas then
	 * receives several blurred screen-blended copies followed by the sharp lines.
	 * This makes glow automatic and keeps every asset visually consistent.
	 */
	bm.Draw = {};

	let lineCanvas;
	let lineContext;
	let lineResolution = 0;
	let background = bm.CONFIG.BACKGROUND;
	let shakeAmount = 0;
	let shakeRemaining = 0;
	let glowStrength = bm.CONFIG.GLOW_STRENGTH;
	let glowTransition = null;
	let glowPulse = null;
	let drawAlpha = 1;
	let alphaTransition = null;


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

		const target = normaliseAlpha( alpha );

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


	/** Return a safe non-negative glow multiplier. */
	function normaliseGlowStrength( strength ) {

		return Math.max( 0, Number( strength ) || 0 );

	}


	/** Return a safe opacity value without allowing invisible negative drawing. */
	function normaliseAlpha( alpha ) {

		return bm.Util.clamp( Number( alpha ) || 0, 0, 1 );

	}


	/** Interpolate an animation amount without a sharp start or end. */
	function easeGlow( amount ) {

		const value = bm.Util.clamp( amount, 0, 1 );

		return value * value * ( 3 - 2 * value );

	}


	/** Interpolate two glow values without requiring the optional math module. */
	function lerpGlow( from, to, amount ) {

		return from + ( to - from ) * amount;

	}


	/** Advance a requested glow transition using real display-frame time. */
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
				: lerpGlow( glowPulse.peak, bm.CONFIG.GLOW_STRENGTH, phaseAmount );

			if ( glowPulse.elapsed >= glowPulse.duration ) {
				glowStrength = bm.CONFIG.GLOW_STRENGTH;
				glowPulse = null;
			}
		}

	}


	/** Advance a requested global-opacity transition using display-frame time. */
	function updateAlpha( deltaTime ) {

		if ( !alphaTransition ) return;

		alphaTransition.elapsed += deltaTime;
		const amount = easeGlow( alphaTransition.elapsed / alphaTransition.duration );

		drawAlpha = lerpGlow( alphaTransition.from, alphaTransition.to, amount );

		if ( amount === 1 ) alphaTransition = null;

	}


	/**
	 * Create or resize the off-screen line layer to match the game canvas.
	 *
	 * @returns {CanvasRenderingContext2D} Context used for vector commands
	 * @private
	 */
	function ensureLineLayer() {

		const canvas = bm.Core.canvas;
		const resolution = bm.Core.resolution || 1;

		if ( !lineCanvas ) {
			lineCanvas = document.createElement( 'canvas' );
		}

		if ( lineCanvas.width !== canvas.width || lineCanvas.height !== canvas.height || lineResolution !== resolution ) {

			lineCanvas.width = canvas.width;
			lineCanvas.height = canvas.height;
			lineContext = lineCanvas.getContext( '2d' );
			lineContext.lineCap = 'round';
			lineContext.lineJoin = 'round';
			lineContext.setTransform( resolution, 0, 0, resolution, 0, 0 );
			lineResolution = resolution;

		}

		return lineContext;

	}


	/**
	 * Clear the private vector layer and set the next frame's background colour.
	 *
	 * @param {string} [colour=bm.CONFIG.BACKGROUND] CSS background colour
	 * @returns {void}
	 */
	bm.Draw.clear = function( colour = bm.CONFIG.BACKGROUND ) {

		const context = ensureLineLayer();

		background = colour;
		context.save();
		context.setTransform( 1, 0, 0, 1, 0, 0 );
		context.clearRect( 0, 0, lineCanvas.width, lineCanvas.height );
		context.restore();

	};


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
	 * @param {number} [options.width=bm.CONFIG.LINE_WIDTH] Screen-pixel stroke width
	 * @param {number} [options.alpha=1] Opacity from 0 to 1
	 * @param {boolean} [options.additive=false] Use lighter blend mode on the line layer
	 * @returns {void}
	 */
	bm.Draw.asset = function( asset, x, y, options = {} ) {

		const context = ensureLineLayer();
		const scale = options.scale || 1;
		const strokeWidth = options.width ?? bm.CONFIG.LINE_WIDTH;

		context.save();
		context.translate( x, y );
		context.rotate( options.angle || 0 );
		context.scale( scale, scale );
		context.translate( -asset.originX, -asset.originY );

		context.strokeStyle = options.colour || '#ffffff';
		context.globalAlpha = ( options.alpha ?? 1 ) * drawAlpha;
		context.globalCompositeOperation = options.additive ? 'lighter' : 'source-over';

		// Canvas scales line width with coordinates. Divide to keep pixel width fixed.
		context.lineWidth = strokeWidth / Math.abs( scale );

		strokePaths( context, asset.paths );

		context.restore();

	};


	/**
	 * Stroke all valid paths using the supplied current canvas state.
	 *
	 * @param {CanvasRenderingContext2D} context Target context
	 * @param {number[][][]} paths Vector paths
	 * @returns {void}
	 * @private
	 */
	function strokePaths( context, paths ) {

		for ( const path of paths ) {

			// Empty paths intentionally draw nothing, which is useful for space glyphs.
			if ( path.length === 0 ) continue;

			if ( path.length === 1 ) {
				// Canvas does not reliably display a zero-length stroke. Draw a filled
				// round dot instead. Its effective stroke is 1.5× heavier than normal,
				// then its round cap is enlarged too, keeping punctuation clear at small
				// font sizes and making one-point particles easier to see.
				const dotWidth = context.lineWidth * 1.5;

				context.beginPath();
				context.arc( path[ 0 ][ 0 ], path[ 0 ][ 1 ], dotWidth * 0.75, 0, Math.PI * 2 );
				context.fillStyle = context.strokeStyle;
				context.fill();
				continue;
			}

			context.beginPath();
			context.moveTo( path[ 0 ][ 0 ], path[ 0 ][ 1 ] );

			for ( let index = 1; index < path.length; index++ ) {
				context.lineTo( path[ index ][ 0 ], path[ index ][ 1 ] );
			}

			context.stroke();

		}

	}


	/** Return the unscaled advance width of one line of vector text. */
	function vectorLineWidth( font, text ) {

		let width = 0;

		for ( const character of text ) {
			const glyph = font.glyphs[ character ];

			width += glyph?.advance ?? font.advance;
		}

		return width;

	}


	/**
	 * Measure the widest line of text using the built-in vector font.
	 *
	 * This is useful for UI decorations such as menu cursors, which should sit
	 * beside centred text rather than becoming part of the centred text itself.
	 *
	 * @param {string} text Text to measure
	 * @param {Object} [options={}] Text options, including `size` or `scale`
	 * @returns {number} Width of the widest line in screen pixels
	 */
	bm.Draw.textWidth = function( text, options = {} ) {

		const font = bm.Font.default;
		const scale = options.scale ?? ( options.size || 16 ) / font.height;
		const lines = ( font.uppercase ? text.toUpperCase() : text ).split( '\n' );

		return Math.max( ...lines.map( line => vectorLineWidth( font, line ) * scale ) );

	};


	/**
	 * Draw text using ordinary vector glyph assets.
	 *
	 * @param {Object} font Font created by bm.Font.create()
	 * @param {string} text Text to draw
	 * @param {number} x Baseline start horizontal coordinate
	 * @param {number} y Baseline start vertical coordinate
	 * @param {Object} [options={}] Vector draw options
	 * @returns {number} Width of the widest rendered line
	 */
	bm.Draw.vectorText = function( font, text, x, y, options = {} ) {

		const scale = options.scale ?? 1;
		const lines = ( font.uppercase ? text.toUpperCase() : text ).split( '\n' );
		const align = options.align || 'left';
		let widest = 0;

		for ( let lineIndex = 0; lineIndex < lines.length; lineIndex++ ) {
			const line = lines[ lineIndex ];
			const width = vectorLineWidth( font, line ) * scale;
			let cursorX = x;

			if ( align === 'center' ) cursorX -= width / 2;
			if ( align === 'right' ) cursorX -= width;

			for ( const character of line ) {
				const glyph = font.glyphs[ character ];

				if ( glyph ) bm.Draw.asset( glyph, cursorX, y + lineIndex * font.lineHeight * scale, options );

				cursorX += ( glyph?.advance ?? font.advance ) * scale;
			}

			widest = Math.max( widest, width );
		}

		return widest;

	};


	/**
	 * Draw built-in vector text into the glowing vector layer.
	 *
	 * The existing `size` and `align` options remain supported so every current
	 * game automatically adopts the native font without changing its UI code.
	 *
	 * @param {string} text Text to draw
	 * @param {number} x Horizontal position
	 * @param {number} y Vertical centre position
	 * @param {Object} [options={}] Text options
	 * @returns {number} Width of the widest rendered line
	 */
	bm.Draw.text = function( text, x, y, options = {} ) {

		const font = bm.Font.default;
		const scale = options.scale ?? ( options.size || 16 ) / font.height;

		return bm.Draw.vectorText( font, text, x, y + font.height * scale / 2, { ...options, scale } );

	};


	/**
	 * Draw a line primitive into the glowing vector layer.
	 *
	 * @param {number} x1 Line start horizontal position
	 * @param {number} y1 Line start vertical position
	 * @param {number} x2 Line end horizontal position
	 * @param {number} y2 Line end vertical position
	 * @param {Object} [options={}] Stroke options
	 * @returns {void}
	 */
	bm.Draw.line = function( x1, y1, x2, y2, options = {} ) {

		const context = ensureLineLayer();

		context.save();
		context.strokeStyle = options.colour || '#ffffff';
		context.lineWidth = options.width ?? bm.CONFIG.LINE_WIDTH;
		context.globalAlpha = ( options.alpha ?? 1 ) * drawAlpha;
		context.beginPath();
		context.moveTo( x1, y1 );
		context.lineTo( x2, y2 );
		context.stroke();
		context.restore();

	};


	/**
	 * Draw a circle primitive into the glowing vector layer.
	 *
	 * @param {number} x Circle centre horizontal position
	 * @param {number} y Circle centre vertical position
	 * @param {number} radius Circle radius
	 * @param {Object} [options={}] Stroke options
	 * @returns {void}
	 */
	bm.Draw.circle = function( x, y, radius, options = {} ) {

		const context = ensureLineLayer();

		context.save();
		context.strokeStyle = options.colour || '#ffffff';
		context.lineWidth = options.width ?? bm.CONFIG.LINE_WIDTH;
		context.globalAlpha = ( options.alpha ?? 1 ) * drawAlpha;
		context.beginPath();
		context.arc( x, y, radius, 0, Math.PI * 2 );
		context.stroke();
		context.restore();

	};


	/**
	 * Composite the blurry glow layers and crisp line layer to the visible canvas.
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

		// Several blur radii create a bright close halo and a wider soft bloom.
		context.globalCompositeOperation = 'screen';
		context.globalAlpha = Math.min( 1, bm.CONFIG.GLOW_ALPHA * glowStrength );

		if ( context.globalAlpha > 0 ) {
			for ( const blur of bm.CONFIG.GLOW_BLURS ) {
				// Wider glow uses a square-root curve so high strengths remain attractive
				// rather than becoming an impractically soft full-screen blur.
				context.filter = `blur(${blur * resolution * Math.max( .2, Math.sqrt( glowStrength ) )}px)`;
				context.drawImage( lineCanvas, 0, 0 );
			}
		}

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
	 * Action-based keyboard input for real-time games.
	 */
	bm.Input = {};

	// Physical key state is private; games use named actions through bm.Input.
	const heldKeys = new Set();
	const pressedKeys = new Set();
	const bindings = {};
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
		fire: { buttons: [ 0 ] },
		action: { buttons: [ 0 ] },
		launch: { buttons: [ 0 ] },
		select: { buttons: [ 0, 9 ] },
		restart: { buttons: [ 9 ] },
	};


	/**
	 * Associate one or more physical keyboard codes with a game action.
	 *
	 * @param {string} action Game-defined action name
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
	 * @param {string} action Action name
	 * @returns {boolean} True while any bound key is held
	 */
	bm.Input.held = function( action ) {

		const keyboardHeld = ( bindings[ action ] || [] ).some( key => heldKeys.has( key ) );

		return keyboardHeld || gamepadActionHeld( action );

	};


	/**
	 * Check whether an action was pressed during the current game frame.
	 *
	 * @param {string} action Action name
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


	/** Clear keyboard state when focus leaves the page, including native prompts. */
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
	 * The calling game binds the named `up`, `down`, and `select` input actions.
	 * Standard gamepads already provide up/down and select support through Input.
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
			tapWidth: options.tapWidth ?? 280,
			upAction: options.upAction || 'up',
			downAction: options.downAction || 'down',
			selectAction: options.selectAction || 'select',
		};


		/** Move the selection by one item, wrapping at either end. */
		function move( direction ) {

			if ( !entries.length ) return;

			selected = ( selected + direction + entries.length ) % entries.length;

		}


		/** Store a tapped item for the next update, keeping callbacks frame-safe. */
		function handlePointer( event ) {

			if ( !touchEnabled ) return;

			const point = bm.pointerPosition( event );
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


		/** Attach one pointer listener to the game canvas when touch is available. */
		bm.Core.canvas?.addEventListener( 'pointerdown', handlePointer, { passive: false } );


		return {

			/** Move selection and run the selected item's callback when chosen. */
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


			/** Draw centred labels and place the active marker beside, not inside, them. */
			render() {

				entries.forEach(
					( item, index ) => {

						const isSelected = index === selected;

						const textOptions = {
							align: 'center',
							size: settings.size,
							colour: isSelected ? settings.selectedColour : settings.colour,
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

							bm.Draw.text( settings.marker, labelLeft - settings.size * .35, y, { align: 'right', size: settings.size, colour: settings.selectedColour } );
						}

					}
				);

			},


			/** Return the zero-based index of the active item. */
			selected() {

				return selected;

			},


			/** Choose an item by index, wrapping safely around the menu. */
			setSelected( index ) {

				if ( entries.length ) selected = ( index % entries.length + entries.length ) % entries.length;

			},


			/** Allow this menu to receive taps, useful when its scene becomes active. */
			enableTouch() {

				touchEnabled = true;

			},


			/** Ignore taps while another scene is active and discard any queued tap. */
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
	 * Load one local high-score table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @returns {{name:string, score:number}[]} Scores sorted from highest to lowest
	 */
	bm.Highscores.load = function( listName = DEFAULT_LIST ) {

		try {
			const savedScores = localStorage.getItem( storageKey( listName ) );

			if ( !savedScores ) return [];

			return normaliseScores( JSON.parse( savedScores ) );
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
	 * @returns {{name:string, score:number}[]} Saved, sorted score table
	 */
	bm.Highscores.save = function( listName = DEFAULT_LIST, scores = [], limit = DEFAULT_LIMIT ) {

		const savedScores = normaliseScores( scores, limit );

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
	 * @param {number} [score=0] Numeric score
	 * @param {number} [limit=10] Maximum number of scores to retain
	 * @returns {{name:string, score:number}[]} Updated score table
	 */
	bm.Highscores.add = function( listName = DEFAULT_LIST, name = DEFAULT_NAME, score = 0, limit = DEFAULT_LIMIT ) {

		const scores = bm.Highscores.load( listName );

		scores.push( { name, score } );

		return bm.Highscores.save( listName, scores, limit );

	};


	/**
	 * Ask for a short player name using the browser's built-in prompt dialog.
	 *
	 * The result is uppercased for simple vector fonts and reduced to five safe
	 * display characters: letters, numbers, and common arcade-style symbols.
	 * Cancelling returns null so the game can leave the score unsaved; entering
	 * no valid characters uses the supplied fallback instead.
	 *
	 * @param {string} [defaultName='GUEST'] Name used when the prompt is cancelled
	 * @returns {string|null} Cleaned player name, or null when cancelled
	 */
	bm.Highscores.promptName = function( defaultName = DEFAULT_NAME ) {

		const fallback = cleanName( defaultName ) || DEFAULT_NAME;

		if ( typeof window.prompt !== 'function' ) return fallback;

		const answer = window.prompt(
			'ENTER NAME: MAX 5 CHARACTERS\nA-Z, 0-9, AND ! ? . @ # _ -',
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
	 * @param {string} [defaultName='GUEST'] Name used when no name is entered
	 * @returns {{name:string, score:number}[]|null} Updated table, or null when cancelled
	 */
	bm.Highscores.addPrompted = function( listName = DEFAULT_LIST, score = 0, limit = DEFAULT_LIMIT, defaultName = DEFAULT_NAME ) {

		const name = bm.Highscores.promptName( defaultName );

		if ( name === null ) return null;

		return bm.Highscores.add( listName, name, score, limit );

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
	 * @returns {void}
	 */
	bm.Highscores.draw = function( listName = DEFAULT_LIST, x = 0, y = 0, options = {} ) {

		const title = options.title || 'HIGH SCORES';
		const lineHeight = options.lineHeight || 18;
		const scores = bm.Highscores.load( listName ).slice( 0, options.limit || DEFAULT_LIMIT );

		drawText( title, x, y, options );

		for ( let index = 0; index < scores.length; index++ ) {

			const entry = scores[ index ];
			const line = `${index + 1}. ${entry.name}  ${entry.score}`;

			drawText( line, x, y + ( index + 1 ) * lineHeight, options );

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
	 * Clean, sort, and limit score data before it is displayed or persisted.
	 *
	 * @param {Object[]} scores Potential score entries
	 * @param {number} [limit=10] Maximum output length
	 * @returns {{name:string, score:number}[]} Valid score entries
	 * @private
	 */
	function normaliseScores( scores, limit = DEFAULT_LIMIT ) {

		if ( !Array.isArray( scores ) ) return [];

		return scores
			.filter( entry => Number.isFinite( Number( entry?.score ) ) )
			.map(
				entry => ( {
					name: cleanName( entry.name ) || DEFAULT_NAME,
					score: Math.floor( Number( entry.score ) ),
				} )
			)
			.sort( ( a, b ) => b.score - a.score )
			.slice( 0, limit );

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
			.replace( /[^A-Z0-9!?.@#_-]/g, '' )
			.slice( 0, 5 );

	}


	/**
	 * Draw one line using a supplied vector font when available.
	 *
	 * @param {string} text Text to draw
	 * @param {number} x Horizontal position
	 * @param {number} y Vertical baseline
	 * @param {Object} options Display options
	 * @returns {void}
	 * @private
	 */
	function drawText( text, x, y, options ) {

		if ( options.font && bm.Draw.vectorText ) {
			bm.Draw.vectorText( options.font, text, x, y, options );
			return;
		}

		bm.Draw.text( text, x, y, options );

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


	/** Load a table through the registered remote callback, when present. */
	bm.Highscores.loadRemote = async function( listName = 'default' ) {

		return loadHandler ? await loadHandler( listName ) : null;

	};


	/** Save the current local table through the registered remote callback. */
	bm.Highscores.saveRemote = async function( listName = 'default' ) {

		return saveHandler ? await saveHandler( listName, bm.Highscores.load( listName ) ) : null;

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
			particle.scale = bm.Math.lerp(
				particle.startScale,
				particle.endScale,
				particle.age / particle.life
			);

			if ( particle.age >= particle.life ) {
				particles.splice( index, 1 );
			}

		}

	};


	/**
	 * Draw every active particle through the normal vector renderer.
	 *
	 * @returns {void}
	 */
	bm.Particles.draw = function() {

		for ( const particle of particles ) {

			bm.Draw.asset(
				particle.asset,
				particle.x,
				particle.y,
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

				const start = path[ index - 1 ];
				const end = path[ index ];
				const middleX = ( start[ 0 ] + end[ 0 ] ) / 2 - asset.originX;
				const middleY = ( start[ 1 ] + end[ 1 ] ) / 2 - asset.originY;

				// Centre each line segment on itself so it spins naturally in flight.
				const segment = bm.asset(
					[ [
						[ start[ 0 ] - asset.originX - middleX, start[ 1 ] - asset.originY - middleY ],
						[ end[ 0 ] - asset.originX - middleX, end[ 1 ] - asset.originY - middleY ],
					] ]
				);

				const direction = bm.Util.random( 0, Math.PI * 2 );
				const speed = bm.Util.random( settings.speed * 0.45, settings.speed );

				bm.Particles.add(
					{
						...settings,
						asset: segment,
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
	 * @param {number} [volume=0.04] Initial gain from 0 to 1
	 * @returns {void}
	 */
	bm.Audio.beep = function( frequency = 440, duration = 0.08, type = 'square', volume = 0.04 ) {

		audioContext ||= new AudioContext();

		const oscillator = audioContext.createOscillator();
		const gain = audioContext.createGain();

		oscillator.type = type;
		oscillator.frequency.value = frequency;

		gain.gain.setValueAtTime( volume, audioContext.currentTime );
		gain.gain.exponentialRampToValueAtTime( 0.001, audioContext.currentTime + duration );

		oscillator.connect( gain ).connect( audioContext.destination );
		oscillator.start();
		oscillator.stop( audioContext.currentTime + duration );

	};

} )( bm );
