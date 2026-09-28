( function( bm ) {

	/**
	 * A minimal BeepMicro click-to-start screen.
	 *
	 * Browsers permit Web Audio only after a player gesture. Showing this before
	 * a game begins makes that gesture explicit, while also giving games a small,
	 * consistent opening screen without requiring scenes or menus.
	 */
	bm.Splash = {};


	/**
	 * Show the standard BeepMicro start screen and start a game after interaction.
	 *
	 * The callback runs directly inside the pointer, keyboard, or controller
	 * interaction. Calling `bm.Audio.beep()` or `bm.Music.play()` there therefore
	 * satisfies the browser's audio-permission requirement. This function draws
	 * one static frame; the callback normally starts the game's `bm.frame()` loop.
	 *
	 * @param {Function} start Function that starts the game after player input
	 * @param {Object} [options={}] Splash appearance options
	 * @param {string|false} [options.title='BEEPMICRO'] Heading text; false hides it
	 * @param {string|false} [options.message='CLICK TO START'] Prompt text; false hides it
	 * @param {string} [options.colour='#77e8ff'] Heading colour
	 * @param {string} [options.messageColour='#ffffff'] Prompt colour
	 * @param {string} [options.background=bm.CONFIG[CONFIG_BACKGROUND]] Clear colour
	 * @returns {void}
	 */
	bm.Splash.show = function( start, options = {} ) {

		const canvas = bm.Core.canvas;

		if ( !canvas ) throw new Error( 'Call bm.init() before bm.Splash.show().' );

		let active = true;
		let animationFrame = 0;
		const title = options.title ?? 'BEEPMICRO';
		const message = options.message ?? 'CLICK TO START';


		/** Draw the one static splash frame in fixed screen coordinates. */
		function render() {

			bm.Draw.clear( options.background ?? bm.CONFIG[ CONFIG_BACKGROUND ] );

			if ( title !== false ) {
				bm.Draw.text( title, bm.getWidth() / 2, bm.getHeight() * .43, {
					align: 'center',
					size: 28,
					// A heavier heading distinguishes the engine name from ordinary
					// game text without needing a separate font asset or option.
					width: 4,
					colour: options.colour || '#77e8ff',
					screen: true,
				} );
			}

			if ( message !== false ) {
				bm.Draw.text( message, bm.getWidth() / 2, bm.getHeight() * .59, {
					align: 'center',
					size: 12,
					colour: options.messageColour || '#ffffff',
					screen: true,
				} );
			}

			bm.Draw.present();

		}


		/** Remove splash listeners before the game takes ownership of input. */
		function removeListeners() {

			canvas.removeEventListener( 'pointerdown', begin, true );
			window.removeEventListener( 'keydown', handleKey );
			cancelAnimationFrame( animationFrame );

		}


		/** Start exactly once, retaining the originating user gesture for audio. */
		function begin( event ) {

			if ( !active ) return;

			// Capture the opening tap before menu listeners can queue it as a
			// selection in the scene that the callback is about to reveal.
			event?.preventDefault();
			event?.stopImmediatePropagation();
			active = false;
			removeListeners();
			start?.();
			// Avoid a keyboard start immediately selecting the first menu item.
			bm.Input?.clear?.();

		}


		/** Accept the common keyboard confirmation keys without a running game loop. */
		function handleKey( event ) {

			if ( event.code !== 'Enter' && event.code !== 'Space' ) return;

			event.preventDefault();
			begin();

		}


		/** Poll standard controller A/Start while the static splash is visible. */
		function pollGamepad() {

			if ( !active ) return;

			for ( const gamepad of navigator.getGamepads?.() || [] ) {
				if ( gamepad?.connected && ( gamepad.buttons[ 0 ]?.pressed || gamepad.buttons[ 9 ]?.pressed ) ) {
					begin();
					return;
				}
			}

			animationFrame = requestAnimationFrame( pollGamepad );

		}


		// Capturing runs before ordinary canvas listeners such as bm.Menu's touch
		// handler, allowing the splash to consume its own start gesture.
		canvas.addEventListener( 'pointerdown', begin, { capture: true, once: true } );
		window.addEventListener( 'keydown', handleKey );
		render();
		pollGamepad();

	};

} )( bm );
