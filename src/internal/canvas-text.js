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
		// Match vector primitives: accept British colour plus color/stroke aliases.
		// stroke:false only applies to vector outlines, not this fill-based text.
		context.fillStyle = options.colour ?? options.color ?? ( options.stroke === false ? '#ffffff' : options.stroke ?? '#ffffff' );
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
