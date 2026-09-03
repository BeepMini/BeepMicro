( function( bm ) {

	const DASH_LENGTH = 8;
	const DASH_GAP = 5.5;
	const DOT_LENGTH = .01;
	const DOT_GAP = 4.5;


	/**
	 * Apply one fixed arcade-style line pattern to a renderer context.
	 *
	 * Dash values scale with stroke width, then divide by object and camera scale
	 * so their finished on-screen proportions match the finished line width.
	 *
	 * @param {CanvasRenderingContext2D} context Target vector context
	 * @param {string} style Requested preset name
	 * @param {number} [scale=1] Combined asset and camera scale
	 * @param {number} [width=bm.CONFIG[CONFIG_LINE_WIDTH]] Requested line width
	 * @returns {void}
	 * @private
	 */
	function applyStyle( context, style, scale = 1, width = bm.CONFIG[ CONFIG_LINE_WIDTH ] ) {

		const size = Math.max( .0001, Math.abs( scale ) || 1 );
		const widthScale = Math.max( .1, Number( width ) || 0 ) / bm.CONFIG[ CONFIG_LINE_WIDTH ];
		let pattern = [];

		if ( style === 'dashed' ) pattern = [ DASH_LENGTH * widthScale / size, DASH_GAP * widthScale / size ];
		if ( style === 'dotted' ) pattern = [ DOT_LENGTH * widthScale / size, DOT_GAP * widthScale / size ];

		context.setLineDash( pattern );

	}


	/**
	 * Add a line-style wrapper to one renderer primitive.
	 *
	 * The renderer saves and restores its own state, so this outer save preserves
	 * the preset only for the one draw call without changing later artwork.
	 *
	 * @param {string} method Draw method to extend
	 * @param {number} optionsIndex Argument index containing draw options
	 * @param {boolean} [scalesAsset=false] Whether this method scales its paths
	 * @returns {void}
	 * @private
	 */
	function addStyleSupport( method, optionsIndex, scalesAsset = false ) {

		const draw = bm.Draw[ method ];

		bm.Draw[ method ] = function( ...args ) {

			const options = args[ optionsIndex ] || {};
			const style = options.style || 'solid';

			if ( style === 'solid' ) return draw( ...args );

			const context = bm.Draw._getLineContext( options );
			const zoom = options.screen ? 1 : Math.max( .01, Number( bm.CONFIG[ CONFIG_ZOOM ] ) || 1 );
			const scale = ( scalesAsset ? options.scale || 1 : 1 ) * zoom;
			const width = options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ];

			context.save();
			applyStyle( context, style, scale, width );

			const result = draw( ...args );

			context.restore();

			return result;

		};

	}


	// Asset options are fourth; primitive options follow their coordinate arguments.
	addStyleSupport( 'asset', 3, true );
	addStyleSupport( 'line', 4 );
	addStyleSupport( 'curve', 6 );
	addStyleSupport( 'circle', 3 );

} )( bm );
