( function( bm ) {

	/**
	 * Optional development-only profiling helpers.
	 *
	 * Keep diagnostics here rather than in gameplay APIs, so production and jam
	 * builds remain compact while future counters can share one clear namespace.
	 */
	bm.Debug = {};

	let cacheCount = 0;


	/**
	 * Record an asset/style bitmap cache created by the optional cache module.
	 *
	 * Asset caches use a WeakMap, so this hook observes creations without making
	 * the cache enumerable or preventing unused assets from being collected.
	 *
	 * @returns {void}
	 * @private
	 */
	bm.Debug._cacheCreated = function() {

		cacheCount++;

	};


	/**
	 * Return the number of cached asset appearances created since page load.
	 *
	 * A differently coloured, filled, or stroked appearance of the same asset is
	 * a separate cache entry, as it needs a different rasterised bitmap.
	 *
	 * @returns {number} Number of cached asset appearance entries
	 */
	bm.Debug.cacheCount = function() {

		return cacheCount;

	};

} )( bm );
