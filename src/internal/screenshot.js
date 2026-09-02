( function( bm ) {

	/**
	 * Optional PNG screenshot support.
	 *
	 * This stays outside core because a jam build normally does not need browser
	 * download code, while the complete BeepMicro bundle can still include it.
	 */
	/**
	 * Download the current visible game canvas as a timestamped PNG image.
	 *
	 * The downloaded file uses the physical canvas resolution, so it benefits
	 * from an optional higher `CONFIG_RESOLUTION` setting.
	 *
	 * @param {string} [filename] Optional filename, including extension
	 * @returns {void}
	 */
	bm.screenshot = function( filename ) {

		const canvas = bm.Core.canvas;

		if ( !canvas ) return;

		canvas.toBlob(
			blob => {

				if ( !blob ) return;

				const link = document.createElement( 'a' );
				const timestamp = new Date().toISOString().replace( /[:.]/g, '-' );

				link.href = URL.createObjectURL( blob );
				link.download = filename || `beepmicro-${timestamp}.png`;
				link.click();

				// Release the temporary browser resource after the download starts.
				setTimeout( () => URL.revokeObjectURL( link.href ), 0 );

			},
			'image/png'
		);

	};


	/**
	 * Capture one screenshot when the configured key is pressed outside key-repeat.
	 *
	 * @param {KeyboardEvent} event Browser keyboard event
	 * @returns {void}
	 * @private
	 */
	function handleScreenshotKey( event ) {

		if ( event.code !== bm.CONFIG[ CONFIG_SCREENSHOT_KEY ] || event.repeat ) return;

		event.preventDefault();
		bm.screenshot();

	}


	window.addEventListener( 'keydown', handleScreenshotKey );

} )( bm );
