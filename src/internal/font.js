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
