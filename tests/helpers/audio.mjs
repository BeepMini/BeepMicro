/** A strict Web Audio substitute records scheduling and rejects nonfinite API values. */
export function audioContext() {
	const oscillators = [];
	const gains = [];
	let resumes = 0;
	const audio = {
		currentTime: 5, destination: {}, oscillators, gains,
		resume() { resumes++; return Promise.resolve(); },
		get resumes() { return resumes; },
		createGain() {
			const gain = { gain: {}, disconnected: false,
				connect( destination ) { this.destination = destination; return destination; },
				disconnect() { this.disconnected = true; },
			};
			gains.push( gain );
			return gain;
		},
		createOscillator() {
			let type;
			const oscillator = { frequency: {},
				set type( value ) {
					if ( ![ 'sine', 'square', 'sawtooth', 'triangle' ].includes( value ) ) throw new TypeError( 'Invalid waveform' );
					type = value;
				},
				get type() { return type; },
				connect( destination ) { this.destination = destination; return destination; },
				start( when = 0 ) { if ( !Number.isFinite( when ) || when < 0 ) throw new RangeError( 'Invalid start' ); this.startTime = when; },
				stop( when ) { if ( !Number.isFinite( when ) || when < 0 ) throw new RangeError( 'Invalid stop' ); this.stopTime = when; },
			};
			oscillators.push( oscillator );
			return oscillator;
		},
	};
	return audio;
}
