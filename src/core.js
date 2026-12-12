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
	let animationRequest = null;
	// A generation identifies the loop even when game callbacks restart it.
	let loopGeneration = 0;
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

		bm.stop();
		updateHandler = updateFn || function() {};
		renderHandler = renderFn || function() {};
		running = true;
		previousTime = performance.now();
		accumulatedTime = 0;

		scheduleTick();

	};


	/**
	 * Cancel the pending frame and stop further work after the active game callback.
	 *
	 * @returns {void}
	 */
	bm.stop = function() {

		running = false;
		loopGeneration++;
		if ( animationRequest !== null ) cancelAnimationFrame( animationRequest );
		animationRequest = null;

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
	 * @param {number} generation Loop that scheduled this callback
	 * @returns {void}
	 * @private
	 */
	function tick( now, generation ) {

		if ( !running || generation !== loopGeneration ) return;
		animationRequest = null;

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
			// A stopped or replaced loop must not touch the new loop's timing.
			if ( !running || generation !== loopGeneration ) return;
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
		if ( !running || generation !== loopGeneration ) return;

		// Renderer is optional because it belongs to a separately-included module.
		bm.Draw?.present?.();

		if ( running && generation === loopGeneration ) scheduleTick();

	}


	/** Schedule one callback belonging to the current loop generation. */
	function scheduleTick() {

		const generation = loopGeneration;
		animationRequest = requestAnimationFrame( now => tick( now, generation ) );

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
