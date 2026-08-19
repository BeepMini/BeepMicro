( function( bm ) {

	/**
	 * Namespace for native vector asset support.
	 */
	bm.Assets = {};


	/**
	 * Create a native BeepMicro vector asset.
	 *
	 * A path is an array of integer `[x, y]` points. Assets may contain one or
	 * more paths, use any coordinate range, and rotate around their origin.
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
			for ( const point of path ) {
				radius = Math.max( radius, Math.hypot( point[ 0 ] - originX, point[ 1 ] - originY ) );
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
