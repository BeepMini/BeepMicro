( function( bm ) {

	/**
	 * Local high-score tables with optional remote-service hooks.
	 *
	 * The module stores scores in localStorage by default. A game can later
	 * provide asynchronous load and save handlers for its own online service
	 * without changing its local-score workflow.
	 */
	bm.Highscores = {};

	const DEFAULT_LIST = 'default';
	const DEFAULT_LIMIT = 10;
	const DEFAULT_NAME = 'GUEST';
	let storagePrefix = 'beepmicro-highscores';


	/**
	 * Set the localStorage key prefix used by this game.
	 *
	 * Each game should use a distinct prefix so its score tables do not overlap
	 * with another BeepMicro game played in the same browser.
	 *
	 * @param {string} prefix Local-storage key prefix
	 * @returns {void}
	 */
	bm.Highscores.setStoragePrefix = function( prefix ) {

		storagePrefix = prefix;

	};


	/**
	 * Load one local high-score table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @returns {{name:string, score:number}[]} Scores sorted from highest to lowest
	 */
	bm.Highscores.load = function( listName = DEFAULT_LIST ) {

		try {
			const savedScores = localStorage.getItem( storageKey( listName ) );

			if ( !savedScores ) return [];

			return normaliseScores( JSON.parse( savedScores ) );
		} catch ( error ) {

			// Private browsing or damaged saved data should never stop a game running.
			return [];

		}

	};


	/**
	 * Replace one local high-score table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {Object[]} scores Score entries to save
	 * @param {number} [limit=10] Maximum number of scores to retain
	 * @returns {{name:string, score:number}[]} Saved, sorted score table
	 */
	bm.Highscores.save = function( listName = DEFAULT_LIST, scores = [], limit = DEFAULT_LIMIT ) {

		const savedScores = normaliseScores( scores, limit );

		try {
			localStorage.setItem( storageKey( listName ), JSON.stringify( savedScores ) );
		} catch ( error ) {

			// The returned value is still useful when browser storage is unavailable.
		}

		return savedScores;

	};


	/**
	 * Add a score to a named local table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {string} [name='GUEST'] Player name
	 * @param {number} [score=0] Numeric score
	 * @param {number} [limit=10] Maximum number of scores to retain
	 * @returns {{name:string, score:number}[]} Updated score table
	 */
	bm.Highscores.add = function( listName = DEFAULT_LIST, name = DEFAULT_NAME, score = 0, limit = DEFAULT_LIMIT ) {

		const scores = bm.Highscores.load( listName );

		scores.push( { name, score } );

		return bm.Highscores.save( listName, scores, limit );

	};


	/**
	 * Ask for a short player name using the browser's built-in prompt dialog.
	 *
	 * The result is uppercased for simple vector fonts and reduced to five safe
	 * display characters: letters, numbers, and common arcade-style symbols.
	 * Cancelling returns null so the game can leave the score unsaved; entering
	 * no valid characters uses the supplied fallback instead.
	 *
	 * @param {string} [defaultName='GUEST'] Name used when the prompt is cancelled
	 * @returns {string|null} Cleaned player name, or null when cancelled
	 */
	bm.Highscores.promptName = function( defaultName = DEFAULT_NAME ) {

		const fallback = cleanName( defaultName ) || DEFAULT_NAME;

		if ( typeof window.prompt !== 'function' ) return fallback;

		const answer = window.prompt(
			'ENTER NAME: MAX 5 CHARACTERS\nA-Z, 0-9, AND ! ? . @ # _ -',
			fallback
		);

		if ( answer === null ) return null;

		return cleanName( answer ) || fallback;

	};


	/**
	 * Prompt for a player name, then add the score to a local table.
	 *
	 * This is the usual one-call score-saving method for an arcade game. Games
	 * still may use add() directly when their own name-entry UI is preferred.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {number} [score=0] Numeric score
	 * @param {number} [limit=10] Maximum number of scores to retain
	 * @param {string} [defaultName='GUEST'] Name used when no name is entered
	 * @returns {{name:string, score:number}[]|null} Updated table, or null when cancelled
	 */
	bm.Highscores.addPrompted = function(
		listName = DEFAULT_LIST,
		score = 0,
		limit = DEFAULT_LIMIT,
		defaultName = DEFAULT_NAME
	) {

		const name = bm.Highscores.promptName( defaultName );

		if ( name === null ) return null;

		return bm.Highscores.add( listName, name, score, limit );

	};


	/**
	 * Remove one local high-score table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @returns {void}
	 */
	bm.Highscores.clear = function( listName = DEFAULT_LIST ) {

		try {
			localStorage.removeItem( storageKey( listName ) );
		} catch ( error ) {

			// Clearing a missing or inaccessible local table is harmless.
		}

	};


	/**
	 * Draw a local high-score table using either vector or temporary Canvas text.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {number} [x=0] Left text position
	 * @param {number} [y=0] First text baseline
	 * @param {Object} [options={}] Display options
	 * @param {Object} [options.font] Vector font created by bm.Font.create()
	 * @param {string} [options.title='HIGH SCORES'] Heading text
	 * @param {number} [options.lineHeight=18] Distance between lines in pixels
	 * @param {number} [options.limit=10] Maximum visible entries
	 * @param {boolean} [options.screen=true] Draw in fixed UI space
	 * @returns {void}
	 */
	bm.Highscores.draw = function( listName = DEFAULT_LIST, x = 0, y = 0, options = {} ) {

		const title = options.title || 'HIGH SCORES';
		const lineHeight = options.lineHeight || 18;
		const scores = bm.Highscores.load( listName ).slice( 0, options.limit || DEFAULT_LIMIT );
		const drawOptions = { screen: true, ...options };

		drawText( title, x, y, drawOptions );

		for ( let index = 0; index < scores.length; index++ ) {

			const entry = scores[ index ];
			const line = `${index + 1}. ${entry.name}  ${entry.score}`;

			drawText( line, x, y + ( index + 1 ) * lineHeight, drawOptions );

		}

	};


	/**
	 * Create the localStorage key for one named score table.
	 *
	 * @param {string} listName Table name
	 * @returns {string} Storage key
	 * @private
	 */
	function storageKey( listName ) {

		return `${storagePrefix}:${listName}`;

	}


	/**
	 * Clean, sort, and limit score data before it is displayed or persisted.
	 *
	 * @param {Object[]} scores Potential score entries
	 * @param {number} [limit=10] Maximum output length
	 * @returns {{name:string, score:number}[]} Valid score entries
	 * @private
	 */
	function normaliseScores( scores, limit = DEFAULT_LIMIT ) {

		if ( !Array.isArray( scores ) ) return [];

		return scores
			.filter( entry => Number.isFinite( Number( entry?.score ) ) )
			.map(
				entry => ( {
					name: cleanName( entry.name ) || DEFAULT_NAME,
					score: Math.floor( Number( entry.score ) ),
				} )
			)
			.sort( ( a, b ) => b.score - a.score )
			.slice( 0, limit );

	}


	/**
	 * Restrict a displayed arcade name to compact, predictable characters.
	 *
	 * @param {*} value Potential player name
	 * @returns {string} Uppercase name containing only allowed characters
	 * @private
	 */
	function cleanName( value ) {

		return String( value || '' )
			.toUpperCase()
			.replace( /[^A-Z0-9!?.@#_-]/g, '' )
			.slice( 0, 5 );

	}


	/**
	 * Draw one line using the configured generic text renderer.
	 *
	 * @param {string} text Text to draw
	 * @param {number} x Horizontal position
	 * @param {number} y Vertical centre
	 * @param {Object} options Display options
	 * @returns {void}
	 * @private
	 */
	function drawText( text, x, y, options ) {

		bm.Draw.text( text, x, y, options );

	}

} )( bm );
