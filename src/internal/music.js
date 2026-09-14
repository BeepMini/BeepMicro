( function( bm ) {

	/**
	 * Tiny pre-scheduled Web Audio music playback.
	 *
	 * A song is an array of tracks. Each track is
	 * `[ baseFrequency, noteLengthSteps, waveform, events ]`, where `events`
	 * alternates semitone offset and integer start step. This leaves rests out of
	 * the data completely, keeping exported songs small and editor-friendly.
	 */
	bm.Music = {};

	let audioContext;
	let loopTimer = 0;
	let output;
	let phraseStart = 0;
	let song;
	let pendingSong;


	/**
	 * Start one song and optionally loop its complete phrase.
	 *
	 * Call from a player gesture, such as a first key press or menu selection, to
	 * satisfy browser audio rules. Track events are `[ pitch, step, ... ]`; pitch
	 * is a semitone offset from the track's base frequency. Omit tracks to stop.
	 *
	 * @param {Array<[number, number, OscillatorType, number[]]>} [tracks] Song tracks
	 * @param {Object} [options={}] Song-wide playback settings
	 * @param {number} [options.step=.25] Seconds represented by one event step
	 * @param {number} [options.loop=0] Phrase length in steps; zero plays once
	 * @param {number} [options.volume=.15] Master volume from 0 to 1
	 * @returns {void}
	 */
	bm.Music.play = function( tracks, options = {} ) {

		// A new song always replaces the previous phrase. With no track data this
		// compactly acts as the public stop command without a second API method.
		clearTimeout( loopTimer );
		loopTimer = 0;

		if ( output ) {
			output.gain.value = 0;
			output.disconnect();
			output = null;
		}
		phraseStart = 0;
		song = undefined;
		pendingSong = undefined;

		if ( !tracks ) return;

		audioContext ||= new AudioContext();
		audioContext.resume();

		song = { tracks, options };
		phraseStart = audioContext.currentTime + .05;


		/** Schedule one phrase against Web Audio's stable clock. */
		function playPhrase() {
			// A queued edit becomes the next complete phrase, never an abrupt cut.
			if ( pendingSong ) {
				song = pendingSong;
				pendingSong = undefined;
			}

			const step = song.options.step ?? .25;
			const loop = song.options.loop || 0;
			const volume = song.options.volume ?? .15;

			const start = phraseStart;

			// Keep the previous gain connected while the next phrase is scheduled a
			// little early. Its voices are still audible until their exact end time.
			output = audioContext.createGain();
			output.gain.value = volume;
			output.connect( audioContext.destination );

			for ( const track of song.tracks ) {
				const [ base, length, type, events ] = track;

				for ( let index = 0; index < events.length; index += 2 ) {
					const oscillator = audioContext.createOscillator();
					const when = start + events[ index + 1 ] * step;

					oscillator.type = type || 'triangle';
					oscillator.frequency.value = base * 1.06 ** events[ index ];
					oscillator.connect( output );
					oscillator.start( when );
					oscillator.stop( when + length * step );
				}
			}

			if ( loop ) {
				phraseStart += loop * step;
				// Wake just before the next boundary, while the oscillator start times
				// themselves stay locked to the absolute Web Audio clock.
				loopTimer = setTimeout( playPhrase, Math.max( 0, ( phraseStart - audioContext.currentTime - .05 ) * 1000 ) );
			}

		}


		playPhrase();

	};


	/**
	 * Queue replacement music for the following loop boundary.
	 *
	 * Existing notes complete normally, then the next phrase is scheduled using
	 * the supplied tracks. This is useful for live music editors and does not
	 * require a new browser audio gesture.
	 *
	 * @param {Array<[number, number, OscillatorType, number[]]>} tracks Replacement song tracks
	 * @param {Object} [options={}] Replacement song-wide playback settings
	 * @returns {void}
	 */
	bm.Music.update = function( tracks, options = {} ) {

		if ( song && tracks ) pendingSong = { tracks, options };

	};
} )( bm );
