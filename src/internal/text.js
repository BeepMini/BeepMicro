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
