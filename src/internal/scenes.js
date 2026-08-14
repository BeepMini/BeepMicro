( function( bm ) {

	/**
	 * Small named-scene manager for title, gameplay, pause, and results screens.
	 */
	bm.Scenes = {};

	const scenes = new Map();
	let currentName = null;
	let currentScene = null;


	/**
	 * Register or replace a named scene.
	 *
	 * @param {string} name Unique scene name
	 * @param {Object} scene Scene callbacks
	 * @param {Function} [scene.enter] Called after this scene becomes active
	 * @param {Function} [scene.exit] Called before another scene replaces it
	 * @param {Function} [scene.update] Called at the fixed engine update rate with delta time
	 * @param {Function} [scene.render] Called once per display render
	 * @returns {void}
	 */
	bm.Scenes.add = function( name, scene ) {

		scenes.set( name, scene );

	};


	/**
	 * Make a named scene active.
	 *
	 * @param {string} name Scene name to activate
	 * @returns {void}
	 */
	bm.Scenes.set = function( name ) {

		const nextScene = scenes.get( name );

		if ( !nextScene ) {
			throw new Error( `BeepMicro Scenes: unknown scene "${name}"` );
		}

		if ( currentScene === nextScene ) return;

		const previousName = currentName;

		currentScene?.exit?.( name );
		currentName = name;
		currentScene = nextScene;
		currentScene.enter?.( previousName );

	};


	/**
	 * Return the name of the active scene, or null before a scene is selected.
	 *
	 * @returns {string|null} Active scene name
	 */
	bm.Scenes.current = function() {

		return currentName;

	};


	/**
	 * Start the fixed-step BeepMicro loop using scene update and render callbacks.
	 * Changing scenes automatically changes both callbacks for later updates and renders.
	 *
	 * @param {string} initialScene First scene to activate
	 * @returns {void}
	 */
	bm.Scenes.start = function( initialScene ) {

		bm.Scenes.set( initialScene );
		bm.frame( bm.Scenes.update, bm.Scenes.render );

	};


	/**
	 * Run the active scene's update callback.
	 *
	 * @param {number} deltaTime Elapsed time in seconds
	 * @returns {void}
	 */
	bm.Scenes.update = function( deltaTime ) {

		currentScene?.update?.( deltaTime );

	};


	/**
	 * Run the active scene's render callback.
	 *
	 * @returns {void}
	 */
	bm.Scenes.render = function() {

		currentScene?.render?.();

	};

} )( bm );
