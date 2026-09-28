( function( bm ) {

	/**
	 * Optional named-section performance profiler.
	 *
	 * This development-only module measures only sections a game explicitly marks.
	 * Its overlay is painted directly onto the presented canvas afterwards, keeping
	 * native text and diagnostic drawing out of the game's measured render work.
	 */
	bm.Profile = {
		enabled: false,
		visible: false,
		samples: 1000,
	};

	const measurements = new Map();
	const present = bm.Draw.present;
	let drawRequested = false;


	/**
	 * Start a named timing section.
	 *
	 * @returns {number} High-resolution timestamp, or zero while disabled
	 */
	bm.Profile.start = function() {

		return bm.Profile.enabled ? performance.now() : 0;

	};


	/**
	 * Record one completed timing section using an exponential rolling average.
	 *
	 * `samples` is an approximate number of recent frames contributing to the
	 * result: larger values are steadier, while smaller values react faster.
	 *
	 * @param {string} name Section name shown in the overlay
	 * @param {number} startedAt Timestamp returned by start()
	 * @returns {void}
	 */
	bm.Profile.mark = function( name, startedAt ) {

		if ( !startedAt || !bm.Profile.enabled ) return;

		const elapsed = performance.now() - startedAt;
		const previous = measurements.get( name );
		const samples = Math.max( 1, Number( bm.Profile.samples ) || 1 );
		const blend = 2 / ( samples + 1 );

		measurements.set( name, previous === undefined ? elapsed : previous + ( elapsed - previous ) * blend );

	};


	/**
	 * Request the compact overlay after the current game frame is presented.
	 *
	 * Call this at the end of a game's render function. The deferred placement
	 * means this native canvas text cannot affect render timings marked above it.
	 *
	 * @returns {void}
	 */
	bm.Profile.draw = function() {

		if ( bm.Profile.enabled && bm.Profile.visible ) drawRequested = true;

	};


	/**
	 * Toggle the profiler overlay, enabling measurement when first opened.
	 *
	 * @returns {boolean} New visibility state
	 */
	bm.Profile.toggle = function() {

		bm.Profile.enabled = true;
		bm.Profile.visible = !bm.Profile.visible;

		return bm.Profile.visible;

	};


	/**
	 * Clear all named timing averages without changing profiler visibility.
	 *
	 * @returns {void}
	 */
	bm.Profile.reset = function() {

		measurements.clear();
		drawRequested = false;

	};


	/**
	 * Present the ordinary game frame, then draw any requested diagnostic overlay.
	 *
	 * @returns {void}
	 * @private
	 */
	bm.Draw.present = function() {

		present();
		if ( drawRequested ) drawOverlay();

	};


	/** Draw the compact native-text overlay on the final output canvas. */
	function drawOverlay() {

		drawRequested = false;

		const context = bm.Core.ctx;
		const resolution = bm.Core.resolution || 1;
		const lineHeight = 10;
		const width = 150;
		const height = measurements.size * lineHeight + 12;
		let y = 16;

		context.save();
		context.setTransform( resolution, 0, 0, resolution, 0, 0 );
		context.globalCompositeOperation = 'source-over';
		context.globalAlpha = .8;
		context.fillStyle = '#000000';
		context.fillRect( 6, 6, width, height );
		context.globalAlpha = 1;
		context.font = '8px monospace';
		context.textBaseline = 'middle';
		context.textAlign = 'left';

		for ( const [ name, average ] of measurements ) {
			context.fillStyle = '#77e8ff';
			context.fillText( name, 12, y );
			context.fillStyle = '#ffffff';
			context.textAlign = 'right';
			context.fillText( `${average.toFixed( 2 )}ms`, width, y );
			context.textAlign = 'left';
			y += lineHeight;
		}

		context.restore();

	}

} )( bm );
