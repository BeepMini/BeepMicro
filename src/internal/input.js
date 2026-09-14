( function( bm ) {

	/**
	 * Action-based keyboard and standard-gamepad input for real-time games.
	 *
	 * Keyboard and controller sources are combined behind named actions, so one
	 * `held()` or `pressed()` check works for either device. Common actions need
	 * no setup:
	 *
	 * - Movement: `left`, `right`, `up`, and `down` use arrow keys or WASD plus
	 *   the D-pad or left stick.
	 * - Face buttons: `buttonA` and `buttonB` use X/C plus gamepad A/B.
	 * - Primary actions: `fire`, `action`, `launch`, `jump`, `shoot`, `play`, and
	 *   `next` use Space plus gamepad A.
	 * - Confirmation: `select` and `confirm` use Enter or Space plus gamepad A.
	 * - Navigation: `restart` uses R/Start; `pause` uses Escape/Start; and `back`
	 *   or `cancel` use Escape/gamepad B.
	 *
	 * `bind()` replaces an action's keyboard defaults only. Its standard gamepad
	 * mapping remains active, while `bindGamepad()` defines custom gamepad actions.
	 *
	 * @example
	 * if ( bm.Input.held( 'left' ) ) player.x -= speed * deltaTime;
	 * if ( bm.Input.pressed( 'jump' ) ) jump();
	 * if ( bm.Input.pressed( 'buttonB' ) ) openMap();
	 */
	bm.Input = {};

	// Physical key state is private; games use named actions through bm.Input.
	const heldKeys = new Set();
	const pressedKeys = new Set();
	/** Common actions work immediately with familiar keyboard controls. */
	const bindings = {
		left: [ 'ArrowLeft', 'KeyA' ],
		right: [ 'ArrowRight', 'KeyD' ],
		up: [ 'ArrowUp', 'KeyW' ],
		down: [ 'ArrowDown', 'KeyS' ],
		// Pico-8-style face buttons keep short letter action names free for games.
		buttonA: [ 'KeyX' ],
		buttonB: [ 'KeyC' ],
		fire: [ 'Space' ],
		action: [ 'Space' ],
		launch: [ 'Space' ],
		jump: [ 'Space' ],
		shoot: [ 'Space' ],
		play: [ 'Space' ],
		next: [ 'Space' ],
		select: [ 'Enter', 'Space' ],
		confirm: [ 'Enter', 'Space' ],
		restart: [ 'KeyR' ],
		pause: [ 'Escape' ],
		back: [ 'Escape' ],
		cancel: [ 'Escape' ],
	};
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
		buttonA: { buttons: [ 0 ] },
		buttonB: { buttons: [ 1 ] },
		fire: { buttons: [ 0 ] },
		action: { buttons: [ 0 ] },
		launch: { buttons: [ 0 ] },
		jump: { buttons: [ 0 ] },
		shoot: { buttons: [ 0 ] },
		play: { buttons: [ 0 ] },
		next: { buttons: [ 0 ] },
		select: { buttons: [ 0, 9 ] },
		confirm: { buttons: [ 0 ] },
		restart: { buttons: [ 9 ] },
		pause: { buttons: [ 9 ] },
		back: { buttons: [ 1 ] },
		cancel: { buttons: [ 1 ] },
	};


	/**
	 * Associate one or more physical keyboard codes with a game action.
	 *
	 * This replaces the action's default keyboard keys but leaves its standard
	 * gamepad mapping intact. Use bindGamepad() to customise that mapping too.
	 *
	 * @param {string} action Game-defined action name; may replace a standard action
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
	 * @param {string} action Action name, such as left, jump, buttonA, or a custom binding
	 * @returns {boolean} True while any bound key is held
	 */
	bm.Input.held = function( action ) {

		const keyboardHeld = ( bindings[ action ] || [] ).some( key => heldKeys.has( key ) );

		return keyboardHeld || gamepadActionHeld( action );

	};


	/**
	 * Check whether an action was pressed during the current game frame.
	 *
	 * @param {string} action Action name, such as select, buttonA, or a custom binding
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


	// Native prompts and switching applications can leave keys stuck down.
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
