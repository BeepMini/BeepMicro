( function( bm ) {

	/**
	 * Small helpers shared by multiple library modules.
	 */
	bm.Util = {};


	/**
	 * Restrict a value to an inclusive range.
	 *
	 * @param {number} value Value to limit
	 * @param {number} min Lowest allowed value
	 * @param {number} max Highest allowed value
	 * @returns {number} Limited value
	 */
	bm.Util.clamp = function( value, min, max ) {

		return Math.max( min, Math.min( max, value ) );

	};


	/**
	 * Return a random number from min (inclusive) to max (exclusive).
	 *
	 * @param {number} min Lowest possible value
	 * @param {number} max Upper bound
	 * @returns {number} Random number
	 */
	bm.Util.random = function( min, max ) {

		return min + Math.random() * ( max - min );

	};

} )( bm );
