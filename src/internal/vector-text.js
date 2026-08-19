( function( bm ) {

	/**
	 * Measure the unscaled advance width of one vector text line.
	 *
	 * @param {Object} font Font created by bm.Font.create()
	 * @param {string} text Text line to measure
	 * @returns {number} Width before scale is applied
	 * @private
	 */
	function vectorLineWidth( font, text ) {

		let width = 0;

		for ( const character of text ) {
			const glyph = font.glyphs[ character ];

			width += glyph?.advance ?? font.advance;
		}

		return width;

	}


	/**
	 * Measure the widest line using a supplied vector font.
	 *
	 * @param {Object} font Font created by bm.Font.create()
	 * @param {string} text Text to measure
	 * @param {Object} [options={}] Text options, including `size` or `scale`
	 * @returns {number} Width of the widest line in screen pixels
	 */
	bm.Draw.vectorTextWidth = function( font, text, options = {} ) {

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

} )( bm );
