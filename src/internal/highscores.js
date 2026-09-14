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
	const defaultTables = {};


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
	 * Set the entries shown before a local table has been saved.
	 *
	 * Default entries are useful as targets for a new player. They are copied into
	 * local storage with the first submitted score, and reappear after clear().
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {Object[]} [scores=[]] Seed entries containing name and score
	 * @param {number} [limit=10] Maximum number of default entries to retain
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {void}
	 */
	bm.Highscores.setDefaults = function( listName = DEFAULT_LIST, scores = [], limit = DEFAULT_LIMIT, options = {} ) {

		defaultTables[ storageKey( listName ) ] = normaliseScores( scores, limit, options );

	};


	/**
	 * Set one named target entry for a new high-score table.
	 *
	 * This is a compact shortcut for setDefaults() when players only need one
	 * score or time to beat. The target follows the supplied table sort options.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {number} [score=0] Target score or elapsed seconds
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {void}
	 */
	bm.Highscores.setTarget = function( listName = DEFAULT_LIST, score = 0, options = {} ) {

		bm.Highscores.setDefaults( listName, [ { name: 'TARGET', score } ], DEFAULT_LIMIT, options );

	};


	/**
	 * Load one local high-score table.
	 *
	 * @param {string} [listName='default'] Table name
	 * @param {Object} [options={}] Table options
	 * @param {'asc'|'desc'} [options.order='desc'] Score order; use asc for best times
	 * @param {boolean} [options.time=false] Preserve score decimals as elapsed seconds
	 * @returns {{name:string, score:number}[]} Sorted score entries
	 */
	bm.Highscores.load = function( listName = DEFAULT_LIST, options = {} ) {

		try {
			const savedScores = localStorage.getItem( storageKey( listName ) );

			// Normalising also returns fresh entries, so add() cannot mutate the
			// reusable defaults before the first real score is saved.
			if ( !savedScores ) return normaliseScores( defaultTables[ storageKey( listName ) ] || [], DEFAULT_LIMIT, options );

			return normaliseScores( JSON.parse( savedScores ), DEFAULT_LIMIT, options );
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
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {{name:string, score:number}[]} Saved, sorted score table
	 */
	bm.Highscores.save = function( listName = DEFAULT_LIST, scores = [], limit = DEFAULT_LIMIT, options = {} ) {

		const savedScores = normaliseScores( scores, limit, options );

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
	 * @param {number} [score=0] Numeric score or elapsed seconds when options.time is true
	 * @param {number} [limit=10] Maximum number of scores to retain
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {{name:string, score:number}[]} Updated score table
	 */
	bm.Highscores.add = function( listName = DEFAULT_LIST, name = DEFAULT_NAME, score = 0, limit = DEFAULT_LIMIT, options = {} ) {

		const scores = bm.Highscores.load( listName, options );
		const submittedName = cleanName( name ) || DEFAULT_NAME;

		scores.push( { name: submittedName, score } );
		saveLastName( submittedName );

		return bm.Highscores.save( listName, scores, limit, options );

	};


	/**
	 * Ask for a short player name using the browser's built-in prompt dialog.
	 *
	 * The result is uppercased for simple vector fonts and reduced to ten safe
	 * display characters: letters and numbers only.
	 * The most recently submitted name for this game is offered by default, unless
	 * the caller provides a non-empty defaultName override.
	 * Cancelling returns null so the game can leave the score unsaved; entering
	 * no valid characters uses the supplied fallback instead.
	 *
	 * @param {string} [defaultName] Optional name that overrides the remembered name
	 * @returns {string|null} Cleaned player name, or null when cancelled
	 */
	bm.Highscores.promptName = function( defaultName = '' ) {

		const fallback = cleanName( defaultName ) || loadLastName() || DEFAULT_NAME;

		if ( typeof window.prompt !== 'function' ) return fallback;

		const answer = window.prompt(
			'ENTER NAME: MAX 10 CHARACTERS\nA-Z AND 0-9 ONLY',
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
	 * @param {string} [defaultName] Optional name that overrides the remembered name
	 * @param {Object} [options={}] Table options accepted by load()
	 * @returns {{name:string, score:number}[]|null} Updated table, or null when cancelled
	 */
	bm.Highscores.addPrompted = function(
		listName = DEFAULT_LIST,
		score = 0,
		limit = DEFAULT_LIMIT,
		defaultName = '',
		options = {}
	) {

		const name = bm.Highscores.promptName( defaultName );

		if ( name === null ) return null;

		return bm.Highscores.add( listName, name, score, limit, options );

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
	 * @param {number} [options.lineHeight=20] Distance between lines in pixels
	 * @param {number} [options.limit=10] Maximum visible entries
	 * @param {'asc'|'desc'} [options.order='desc'] Display order; use asc for best times
	 * @param {boolean} [options.time=false] Format scores as elapsed seconds
	 * @param {number} [options.columnGap=10] Gap between the left-aligned columns
	 * @param {boolean} [options.center=false] Centre the full table around x
	 * @param {string|false} [options.emptyMessage='NO SCORES YET'] Text for an empty table; false hides it
	 * @param {boolean} [options.screen=true] Draw in fixed UI space
	 * @returns {void}
	 */
	bm.Highscores.draw = function( listName = DEFAULT_LIST, x = 0, y = 0, options = {} ) {

		const lineHeight = options.lineHeight || 20;
		const scores = bm.Highscores.load( listName, options ).slice( 0, options.limit || DEFAULT_LIMIT );
		const drawOptions = { screen: true, ...options, align: 'left' };
		const emptyMessage = options.emptyMessage ?? 'NO SCORES YET';

		if ( !scores.length ) {
			// Keep the empty state on the same first-row baseline as a real entry.
			if ( !emptyMessage ) return;

			const messageX = options.center ? x - bm.Draw.textWidth( emptyMessage, drawOptions ) / 2 : x;

			bm.Draw.text( emptyMessage, messageX, y + lineHeight, drawOptions );
			return;
		}

		const gap = options.columnGap ?? 10;
		const rankWidth = bm.Draw.textWidth( `${scores.length}.`, drawOptions );
		const nameWidth = Math.max( 0, ...scores.map( entry => bm.Draw.textWidth( entry.name, drawOptions ) ) );
		const scoreTexts = scores.map( entry => options.time ? formatTime( entry.score ) : formatNumber( entry.score ) );
		const scoreWidth = Math.max( 0, ...scoreTexts.map( score => bm.Draw.textWidth( score, drawOptions ) ) );
		const tableX = options.center ? x - ( rankWidth + nameWidth + scoreWidth + gap * 2 ) / 2 : x;
		const nameX = tableX + rankWidth + gap;
		const scoreX = nameX + nameWidth + gap;

		for ( let index = 0; index < scores.length; index++ ) {

			const entry = scores[ index ];
			const score = scoreTexts[ index ];
			const rowY = y + ( index + 1 ) * lineHeight;

			// Draw fields independently rather than padding strings. This works with
			// proportional browser fonts and variable-width vector glyphs alike.
			bm.Draw.text( `${index + 1}.`, tableX, rowY, drawOptions );
			bm.Draw.text( entry.name, nameX, rowY, drawOptions );
			// Scores are numeric internally, while both text backends receive text.
			bm.Draw.text( String( score ), scoreX, rowY, drawOptions );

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
	 * Create the game-wide key used to remember a player's most recent name.
	 *
	 * @returns {string} Local-storage key
	 * @private
	 */
	function nameKey() {

		return `${storagePrefix}:last-name`;

	}


	/**
	 * Read a previously submitted name without allowing storage failures to affect play.
	 *
	 * @returns {string} Clean remembered name, or an empty string when unavailable
	 * @private
	 */
	function loadLastName() {

		try {
			return cleanName( localStorage.getItem( nameKey() ) );
		} catch ( error ) {

			return '';

		}

	}


	/**
	 * Persist the name from a successful score submission for the next prompt.
	 *
	 * @param {string} name Clean player name
	 * @returns {void}
	 * @private
	 */
	function saveLastName( name ) {

		try {
			localStorage.setItem( nameKey(), name );
		} catch ( error ) {

			// Name remembering is a convenience and must stay optional.
		}

	}


	/**
	 * Clean, sort, and limit score data before it is displayed or persisted.
	 *
	 * @param {Object[]} scores Potential score entries
	 * @param {number} [limit=10] Maximum output length
	 * @param {Object} [options={}] Table options
	 * @returns {{name:string, score:number}[]} Valid score entries
	 * @private
	 */
	function normaliseScores( scores, limit = DEFAULT_LIMIT, options = {} ) {

		if ( !Array.isArray( scores ) ) return [];

		return scores
			.filter( entry => Number.isFinite( Number( entry?.score ) ) )
			.map(
				entry => ( {
					name: cleanName( entry.name ) || DEFAULT_NAME,
					// Ordinary arcade scores remain integers. Times retain centiseconds,
					// giving readable race-style tables without storing floating-point noise.
					score: options.time
						? Math.max( 0, Math.round( Number( entry.score ) * 100 ) ) / 100
						: Math.floor( Number( entry.score ) ),
				} )
			)
			.sort( ( a, b ) => options.order === 'asc' ? a.score - b.score : b.score - a.score )
			.slice( 0, limit );

	}


	/**
	 * Format elapsed seconds as M:SS.CC, adding hours only when required.
	 *
	 * @param {number} seconds Elapsed time in seconds
	 * @returns {string} Compact clock display
	 * @private
	 */
	function formatTime( seconds ) {

		const centiseconds = Math.max( 0, Math.round( Number( seconds ) * 100 ) || 0 );
		const minutes = Math.floor( centiseconds / 6000 );
		const secondPart = Math.floor( centiseconds / 100 ) % 60;
		const fractionPart = centiseconds % 100;
		const minutePart = minutes % 60;
		const prefix = minutes >= 60 ? `${Math.floor( minutes / 60 )}:${String( minutePart ).padStart( 2, '0' )}` : minutePart;

		return `${prefix}:${String( secondPart ).padStart( 2, '0' )}.${String( fractionPart ).padStart( 2, '0' )}`;

	}


	/**
	 * Add comma thousands separators to an ordinary integer score.
	 *
	 * @param {number} score Numeric score
	 * @returns {string} Readable score, such as 12,500
	 * @private
	 */
	function formatNumber( score ) {

		return String( score ).replace( /\B(?=(\d{3})+(?!\d))/g, ',' );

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
			.replace( /[^A-Z0-9]/g, '' )
			.slice( 0, 10 );

	}

} )( bm );
