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
	 * @param {number} [volume=0.04] Initial gain from 0 to 1
	 * @returns {void}
	 */
	bm.Audio.beep = function( frequency = 440, duration = 0.08, type = 'square', volume = 0.04 ) {

		audioContext ||= new AudioContext();

		const oscillator = audioContext.createOscillator();
		const gain = audioContext.createGain();

		oscillator.type = type;
		oscillator.frequency.value = frequency;

		gain.gain.setValueAtTime( volume, audioContext.currentTime );
		gain.gain.exponentialRampToValueAtTime( 0.001, audioContext.currentTime + duration );

		oscillator.connect( gain ).connect( audioContext.destination );
		oscillator.start();
		oscillator.stop( audioContext.currentTime + duration );

	};

} )( bm );
