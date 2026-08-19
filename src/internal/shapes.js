( function( bm ) {

	/**
	 * Small ready-made vector assets for particles and quick prototype artwork.
	 *
	 * The helpers return normal BeepMicro assets, so the result can be drawn,
	 * stored, or supplied directly as a particle's `asset` without a special
	 * shape format or renderer path.
	 */
	bm.Shapes = {};


	/**
	 * A reusable one-point asset, useful for dot particles.
	 *
	 * @type {Object}
	 */
	bm.Shapes.dot = bm.asset( [ [ [ 0, 0 ] ] ] );


	/**
	 * Create a centred vector line.
	 *
	 * @param {number} [length=1] Full line length
	 * @returns {Object} Native vector asset
	 */
	bm.Shapes.line = function( length = 1 ) {

		const halfLength = length / 2;

		return bm.asset( [ [ [ -halfLength, 0 ], [ halfLength, 0 ] ] ] );

	};


	/**
	 * Create a centred outlined square.
	 *
	 * @param {number} [size=1] Full side length
	 * @returns {Object} Native vector asset
	 */
	bm.Shapes.square = function( size = 1 ) {

		const halfSize = size / 2;

		return bm.asset( [ [
			[ -halfSize, -halfSize ],
			[ halfSize, -halfSize ],
			[ halfSize, halfSize ],
			[ -halfSize, halfSize ],
			[ -halfSize, -halfSize ],
		] ] );

	};


	/**
	 * Create a centred cross from two short vector lines.
	 *
	 * @param {number} [size=1] Full line length in both directions
	 * @returns {Object} Native vector asset
	 */
	bm.Shapes.cross = function( size = 1 ) {

		const halfSize = size / 2;

		return bm.asset( [
			[ [ -halfSize, 0 ], [ halfSize, 0 ] ],
			[ [ 0, -halfSize ], [ 0, halfSize ] ],
		] );

	};


	/**
	 * Create a closed regular polygon centred on its origin.
	 *
	 * @param {number} [sides=3] Number of sides, with a minimum of three
	 * @param {number} [radius=1] Centre-to-corner distance
	 * @param {number} [angle=-Math.PI / 2] Rotation in radians for the first corner
	 * @returns {Object} Native vector asset
	 */
	bm.Shapes.polygon = function( sides = 3, radius = 1, angle = -Math.PI / 2 ) {

		const points = [];
		const count = Math.max( 3, Math.floor( sides ) || 3 );

		for ( let index = 0; index < count; index++ ) {
			const pointAngle = angle + index / count * Math.PI * 2;

			points.push( [ Math.cos( pointAngle ) * radius, Math.sin( pointAngle ) * radius ] );
		}

		// Reuse the original values rather than recalculating at 2π. That avoids a
		// microscopic floating-point gap, which can otherwise show in thin outlines.
		points.push( [ ...points[ 0 ] ] );

		return bm.asset( [ points ] );

	};

} )( bm );
