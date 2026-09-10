( function( bm ) {

	/**
	 * Optional final-frame vignette.
	 *
	 * This wraps presentation rather than changing every draw routine: one radial
	 * gradient darkens the display edges after the completed vector frame exists.
	 */
	// A gentle default suits the complete development bundle. Omit this optional
	// module from a tailored game build when no vignette is wanted at all.
	let strength = 0.75;
	const present = bm.Draw.present;


	/**
	 * Set the final-frame edge-darkening amount.
	 *
	 * Passing zero disables the effect. The value is deliberately a single number
	 * so games can tune it without carrying a larger post-processing system.
	 *
	 * @param {number} [amount=0] Edge opacity from 0 (off) to 1 (black)
	 * @returns {void}
	 */
	bm.vignette = function( amount = 0 ) {

		strength = Math.max( 0, Math.min( 1, Number( amount ) || 0 ) );

	};


	/** Present the normal frame, then darken its edges when the effect is enabled. */
	bm.Draw.present = function() {

		present();

		if ( !strength ) return;

		const context = bm.Core.ctx;
		const width = bm.Core.canvas.width;
		const height = bm.Core.canvas.height;
		const largestSide = Math.max( width, height );
		// The outer ellipse radius is 115% of each canvas dimension, so it extends
		// well beyond the visible frame and leaves the side midpoints unaffected.
		const radius = largestSide * 1.15;

		context.save();
		context.translate( width / 2, height / 2 );
		// A scaled circular gradient becomes an ellipse that follows the canvas,
		// rather than leaving the corners noticeably brighter on wide games.
		context.scale( width / largestSide, height / largestSide );
		// A 40% clear radius keeps the middle of each edge clear while the diagonal
		// distance to each corner passes into the soft darkening range.
		const gradient = context.createRadialGradient( 0, 0, radius * .4, 0, 0, radius );

		gradient.addColorStop( 0, 'transparent' );
		gradient.addColorStop( 1, `rgba( 0, 0, 0, ${strength} )` );
		context.fillStyle = gradient;
		context.fillRect( -radius, -radius, radius * 2, radius * 2 );
		context.restore();

	};

} )( bm );
