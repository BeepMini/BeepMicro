( function( bm ) {

	/**
	 * Lightweight Web Audio playback helpers.
	 */
	bm.Audio = {};

	let audioContext;


	/**
	 * Play a short oscillator sound effect.
	 *
	 * Browsers require a user interaction before audio starts. Calling this from
	 * a key or pointer-triggered game event satisfies that requirement.
	 *
	 * @param {number} [frequency=440] Oscillator frequency in hertz
	 * @param {number} [duration=0.08] Effect duration in seconds
	 * @param {OscillatorType} [type='square'] Oscillator waveform
	 * @param {number} [volume=1] Initial gain from 0 to 1
	 * @returns {void}
	 */
	bm.Audio.beep = function( frequency = 440, duration = 0.08, type = 'square', volume = 1 ) {

		audioContext ||= new AudioContext();

		const oscillator = audioContext.createOscillator();
		const gain = audioContext.createGain();

		oscillator.type = type;
		oscillator.frequency.value = frequency;

		// Direct assignment is sufficient before the oscillator starts and is
		// smaller than scheduling an identical immediate gain event.
		gain.gain.value = volume;
		// Hold the audible body of a short effect, then fade only its final quarter
		// so it remains clear without ending in an abrupt speaker click.
		gain.gain.setValueAtTime( volume, audioContext.currentTime + duration * .75 );
		gain.gain.linearRampToValueAtTime( 0.001, audioContext.currentTime + duration );

		oscillator.connect( gain ).connect( audioContext.destination );
		oscillator.start();
		oscillator.stop( audioContext.currentTime + duration );

	};

} )( bm );
