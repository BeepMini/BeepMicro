( function( bm ) {

	/**
	 * Small geometric collision tests for games that do not need a physics engine.
	 */
	bm.Collision = {};


	/**
	 * Test two circles for overlap.
	 *
	 * @param {{x:number, y:number, radius:number}} a First circle
	 * @param {{x:number, y:number, radius:number}} b Second circle
	 * @returns {boolean} True when the circles touch or overlap
	 */
	bm.Collision.circleCircle = function( a, b ) {

		const combinedRadius = a.radius + b.radius;
		const distanceSquared = ( a.x - b.x ) ** 2 + ( a.y - b.y ) ** 2;

		return distanceSquared <= combinedRadius ** 2;

	};


	/**
	 * Test a line segment against a circle.
	 *
	 * This is useful for fast bullets: test the complete movement from the old
	 * position to the new position instead of testing only the final point.
	 *
	 * @param {number} x1 Line start horizontal coordinate
	 * @param {number} y1 Line start vertical coordinate
	 * @param {number} x2 Line end horizontal coordinate
	 * @param {number} y2 Line end vertical coordinate
	 * @param {{x:number, y:number, radius:number}} circle Circle to test
	 * @returns {boolean} True when the segment touches or crosses the circle
	 */
	bm.Collision.lineCircle = function( x1, y1, x2, y2, circle ) {

		const deltaX = x2 - x1;
		const deltaY = y2 - y1;
		const lengthSquared = deltaX * deltaX + deltaY * deltaY;

		// Project the circle centre onto the line and keep the result on the segment.
		const projection = lengthSquared
			? bm.Util.clamp(
				( ( circle.x - x1 ) * deltaX + ( circle.y - y1 ) * deltaY ) / lengthSquared,
				0,
				1
			)
			: 0;

		const nearestX = x1 + deltaX * projection;
		const nearestY = y1 + deltaY * projection;
		const distanceSquared = ( nearestX - circle.x ) ** 2 + ( nearestY - circle.y ) ** 2;

		return distanceSquared <= circle.radius ** 2;

	};


	/**
	 * Test a circle against an axis-aligned box centred on x and y.
	 *
	 * @param {{x:number, y:number, radius:number}} circle Circle to test
	 * @param {{x:number, y:number, width:number, height:number}} box Box to test
	 * @returns {boolean} True when the shapes touch or overlap
	 */
	bm.Collision.circleBox = function( circle, box ) {

		const nearestX = bm.Util.clamp(
			circle.x,
			box.x - box.width / 2,
			box.x + box.width / 2
		);
		const nearestY = bm.Util.clamp(
			circle.y,
			box.y - box.height / 2,
			box.y + box.height / 2
		);
		const distanceSquared = ( circle.x - nearestX ) ** 2 + ( circle.y - nearestY ) ** 2;

		return distanceSquared <= circle.radius ** 2;

	};

} )( bm );
