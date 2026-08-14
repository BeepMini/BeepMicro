( function( bm ) {

	/**
	 * Frequently reused real-time movement and geometry functions.
	 */
	bm.Math = {};


	/**
	 * Calculate the straight-line distance between two points.
	 *
	 * @param {number} x1 First point horizontal coordinate
	 * @param {number} y1 First point vertical coordinate
	 * @param {number} x2 Second point horizontal coordinate
	 * @param {number} y2 Second point vertical coordinate
	 * @returns {number} Distance between the points
	 */
	bm.Math.distance = function( x1, y1, x2, y2 ) {

		return Math.hypot( x2 - x1, y2 - y1 );

	};


	/**
	 * Wrap a value into a zero-to-size range.
	 *
	 * @param {number} value Value to wrap
	 * @param {number} size Range size
	 * @returns {number} Wrapped value
	 */
	bm.Math.wrap = function( value, size ) {

		return ( value % size + size ) % size;

	};


	/**
	 * Linearly interpolate between two values.
	 *
	 * @param {number} start Starting value
	 * @param {number} end Ending value
	 * @param {number} amount Blend amount from 0 to 1
	 * @returns {number} Interpolated value
	 */
	bm.Math.lerp = function( start, end, amount ) {

		return start + ( end - start ) * amount;

	};


	/**
	 * Move an object that has x, y, vx, and vy properties.
	 *
	 * @param {{x:number, y:number, vx:number, vy:number}} object Moving object
	 * @param {number} deltaTime Elapsed time in seconds
	 * @returns {void}
	 */
	bm.Math.move = function( object, deltaTime ) {

		object.x += object.vx * deltaTime;
		object.y += object.vy * deltaTime;

	};

} )( bm );
