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
		const strokeWidth = options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ];
		// Glyph advances already include the font's normal gap. Add the full
		// physical outline width so heavy strokes always remain clearly separate.
		const tracking = strokeWidth;
		// Capitals-only fonts normalise once before measuring so their layout
		// always matches the rendered glyphs.
		const lines = ( font.uppercase ? text.toUpperCase() : text ).split( '\n' );

		// The stroke extends half its width beyond each horizontal edge.
		return Math.max( ...lines.map( line => line ? vectorLineWidth( font, line, scale, tracking ) + strokeWidth : 0 ) );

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
		const strokeWidth = options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ];
		// Keep the rendered layout identical to vectorTextWidth().
		const tracking = strokeWidth;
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

			widest = Math.max( widest, line ? advanceWidth + strokeWidth : 0 );
		}

		return widest;

	};

} )( bm );
