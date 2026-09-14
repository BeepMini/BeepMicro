( function( bm ) {

	/**
	 * Optional remote high-score hooks.
	 *
	 * This is intentionally separate from local high scores so an offline arcade
	 * game does not include async service code in its submission-sized bundle.
	 */
	let loadHandler = null;
	let saveHandler = null;


	/**
	 * Register the game's own remote load and save functions.
	 *
	 * @param {Object} handlers Remote callbacks
	 * @param {Function} [handlers.load] Async callback receiving a list name
	 * @param {Function} [handlers.save] Async callback receiving list name and scores
	 * @returns {void}
	 */
	bm.Highscores.setRemoteHandlers = function( handlers = {} ) {

		loadHandler = handlers.load || null;
		saveHandler = handlers.save || null;

	};


	/**
	 * Load a table through the registered remote callback, when present.
	 *
	 * @param {string} [listName='default'] Table name supplied to the game callback
	 * @returns {Promise<*|null>} Callback result, or null without a handler
	 */
	bm.Highscores.loadRemote = async function( listName = 'default' ) {

		return loadHandler ? await loadHandler( listName ) : null;

	};


	/**
	 * Save the current local table through the registered remote callback.
	 *
	 * @param {string} [listName='default'] Table name supplied to the game callback
	 * @param {Object} [options={}] Local table options, such as time and order
	 * @returns {Promise<*|null>} Callback result, or null without a handler
	 */
	bm.Highscores.saveRemote = async function( listName = 'default', options = {} ) {

		return saveHandler ? await saveHandler( listName, bm.Highscores.load( listName, options ) ) : null;

	};

} )( bm );
