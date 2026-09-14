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
