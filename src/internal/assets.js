( function( bm ) {

	/**
	 * Namespace for native vector asset support.
	 */
	bm.Assets = {};


	/**
	 * Create a native BeepMicro vector asset.
	 *
	 * A path starts with an integer `[x, y]` point. Later `[x, y]` entries draw
	 * straight lines, while `[controlX, controlY, endX, endY]` entries draw
	 * compact quadratic Bezier curves. Assets may contain one or more paths, use
	 * any coordinate range, and rotate around their origin.
	 *
	 * @param {number[][][]} paths Vector paths
	 * @param {number} [originX=0] Horizontal registration point
	 * @param {number} [originY=0] Vertical registration point
	 * @returns {{paths:number[][][], originX:number, originY:number}} Asset data
	 */
	bm.asset = function( paths, originX = 0, originY = 0 ) {

		let radius = 0;

		// A rotation-safe radius is calculated once, allowing the renderer to skip
		// an off-screen asset without inspecting every point on every frame.
		for ( const path of paths ) {
			for ( const segment of path ) {
				// A quadratic curve is contained by its endpoint-control polygon, so
				// including its handle keeps culling safe without extra curve math.
				radius = Math.max( radius, Math.hypot( segment[ 0 ] - originX, segment[ 1 ] - originY ) );
				if ( segment.length === 4 ) {
					radius = Math.max( radius, Math.hypot( segment[ 2 ] - originX, segment[ 3 ] - originY ) );
				}
			}
		}

		return {
			paths,
			originX,
			originY,
			radius,
		};

	};

} )( bm );
