( function( bm ) {

	/**
	 * Action-based keyboard input for real-time games.
	 */
	bm.Input = {};

	// Physical key state is private; games use named actions through bm.Input.
	const heldKeys = new Set();
	const pressedKeys = new Set();
	const bindings = {};
	const previousGamepadActions = new Set();
	const GAMEPAD_DEAD_ZONE = 0.45;

	/**
	 * Default standard-gamepad mappings.
	 *
	 * Existing examples already use these action names, so a gamepad works
	 * without requiring each game to declare a separate control scheme.
	 */
	const gamepadBindings = {
		left: { buttons: [ 14 ], axis: { index: 0, direction: -1 } },
		right: { buttons: [ 15 ], axis: { index: 0, direction: 1 } },
		up: { buttons: [ 12 ], axis: { index: 1, direction: -1 } },
		down: { buttons: [ 13 ], axis: { index: 1, direction: 1 } },
		fire: { buttons: [ 0 ] },
		action: { buttons: [ 0 ] },
		launch: { buttons: [ 0 ] },
		select: { buttons: [ 0, 9 ] },
		restart: { buttons: [ 9 ] },
	};


	/**
	 * Associate one or more physical keyboard codes with a game action.
	 *
	 * @param {string} action Game-defined action name
	 * @param {string|string[]} keys KeyboardEvent.code values
	 * @returns {void}
	 */
	bm.Input.bind = function( action, keys ) {

		bindings[ action ] = Array.isArray( keys ) ? keys : [ keys ];

	};


	/**
	 * Bind a gamepad button or stick direction to a custom game action.
	 *
	 * @param {string} action Game-defined action name
	 * @param {Object} options Gamepad binding options
	 * @param {number[]} [options.buttons=[]] Standard Gamepad API button indexes
	 * @param {{index:number, direction:number}} [options.axis] Stick axis and direction
	 * @returns {void}
	 */
	bm.Input.bindGamepad = function( action, options ) {

		gamepadBindings[ action ] = {
			buttons: options.buttons || [],
			axis: options.axis,
		};

	};


	/**
	 * Check whether an action is currently held down.
	 *
	 * @param {string} action Action name
	 * @returns {boolean} True while any bound key is held
	 */
	bm.Input.held = function( action ) {

		const keyboardHeld = ( bindings[ action ] || [] ).some( key => heldKeys.has( key ) );

		return keyboardHeld || gamepadActionHeld( action );

	};


	/**
	 * Check whether an action was pressed during the current game frame.
	 *
	 * @param {string} action Action name
	 * @returns {boolean} True only during the first frame of a key press
	 */
	bm.Input.pressed = function( action ) {

		const keyboardPressed = ( bindings[ action ] || [] ).some( key => pressedKeys.has( key ) );
		const gamepadPressed = gamepadActionHeld( action ) && !previousGamepadActions.has( action );

		return keyboardPressed || gamepadPressed;

	};


	/**
	 * Clear one-frame key presses. Games call this after reading input each frame.
	 *
	 * @returns {void}
	 */
	bm.Input.endFrame = function() {

		pressedKeys.clear();
		previousGamepadActions.clear();

		for ( const action of Object.keys( gamepadBindings ) ) {
			if ( gamepadActionHeld( action ) ) {
				previousGamepadActions.add( action );
			}
		}

	};


	/**
	 * Forget currently held keyboard actions and one-frame input events.
	 *
	 * Games can call this after a modal prompt or between scenes so a key released
	 * while the browser was not focused cannot continue to move a player.
	 *
	 * @returns {void}
	 */
	bm.Input.clear = function() {

		heldKeys.clear();
		pressedKeys.clear();
		previousGamepadActions.clear();

	};


	/**
	 * Check whether any connected standard gamepad currently holds an action.
	 *
	 * @param {string} action Action name
	 * @returns {boolean} True when a connected controller activates the action
	 * @private
	 */
	function gamepadActionHeld( action ) {

		const binding = gamepadBindings[ action ];

		if ( !binding || !navigator.getGamepads ) return false;

		for ( const gamepad of navigator.getGamepads() ) {

			if ( !gamepad?.connected ) continue;

			const buttonHeld = binding.buttons.some( index => gamepad.buttons[ index ]?.pressed );

			if ( buttonHeld ) return true;

			if ( binding.axis ) {
				const value = gamepad.axes[ binding.axis.index ] || 0;
				const threshold = GAMEPAD_DEAD_ZONE * binding.axis.direction;
				const axisHeld = binding.axis.direction < 0 ? value <= threshold : value >= threshold;

				if ( axisHeld ) return true;
			}

		}

		return false;

	}


	/**
	 * Record a key-down event and stop it scrolling the page when it is bound.
	 */
	window.addEventListener(
		'keydown',
		event => {

			if ( !heldKeys.has( event.code ) ) {
				pressedKeys.add( event.code );
			}

			heldKeys.add( event.code );

			const boundKeys = Object.values( bindings ).flat();
			if ( boundKeys.includes( event.code ) ) {
				event.preventDefault();
			}

		}
	);


	/** Clear keyboard state when focus leaves the page, including native prompts. */
	window.addEventListener( 'blur', bm.Input.clear );


	/**
	 * Record a key release.
	 */
	window.addEventListener(
		'keyup',
		event => {

			heldKeys.delete( event.code );

		}
	);

} )( bm );
