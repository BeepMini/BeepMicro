/**
 * A compact piano-roll editor for BeepMicro's optional integer-step music data.
 *
 * The editor deliberately exports the same plain arrays that bm.Music.play()
 * reads, so games do not need a conversion step or editor runtime code.
 */
( function() {
	'use strict';

	const roll = document.querySelector( '#roll' );
	const context = roll.getContext( '2d' );
	const trackList = document.querySelector( '#track-list' );
	const base = document.querySelector( '#base' );
	const length = document.querySelector( '#length' );
	const wave = document.querySelector( '#wave' );
	const columns = document.querySelector( '#columns' );
	const rows = document.querySelector( '#rows' );
	const step = document.querySelector( '#step' );
	const volume = document.querySelector( '#volume' );
	const exportData = document.querySelector( '#export-data' );
	const importData = document.querySelector( '#import-data' );
	const byteCount = document.querySelector( '#byte-count' );
	const saveStatus = document.querySelector( '#save-status' );
	const STORAGE_KEY = 'beepmicro-music-editor-project-v1';
	let drawing = null;

	/** All mutable project state stays in one small, serialisable object. */
	const state = {
		tracks: [ { name: 'Lead', base: 110, length: 2, wave: 'triangle', notes: new Set( [ '0,12', '2,15', '4,19', '7,22' ] ) } ],
		trackIndex: 0,
		columns: Number( columns.value ),
		rows: Number( rows.value ),
		step: Number( step.value ),
		volume: Number( volume.value ),
	};


	/** Return the track selected in the sidebar. */
	function track() {

		return state.tracks[ state.trackIndex ];

	}


	/** Convert editable sets into the compact `[base, length, wave, events]` format. */
	function musicTracks() {

		return state.tracks.map( item => {
			const events = [ ...item.notes ]
				.map( key => key.split( ',' ).map( Number ) )
				.sort( ( first, second ) => first[ 0 ] - second[ 0 ] || first[ 1 ] - second[ 1 ] )
				.map( ( [ column, pitch ] ) => [ pitch, column ] )
				.flat();

			return [ item.base, item.length, item.wave, events ];
		} );

	}


	/**
	 * Return the shortest complete phrase which still lets every note finish.
	 *
	 * Events record their start step, while a track records one shared note
	 * length. Using the latest end step removes the old fixed-length silence
	 * from loops without cutting off a sustained final note.
	 */
	function loopSteps() {

		let finalStep = 1;

		for ( const item of state.tracks ) {
			for ( const key of item.notes ) {
				const [ column ] = key.split( ',' ).map( Number );

				finalStep = Math.max( finalStep, column + item.length );
			}
		}

		return finalStep;

	}


	/** Return one random item from a non-empty list. */
	function choose( items ) {

		return items[ Math.floor( Math.random() * items.length ) ];

	}


	/** Add one note event to a track's editable piano-roll set. */
	function addNote( notes, column, pitch ) {

		notes.add( `${column},${pitch}` );

	}


	/** Replace every note beginning at one step with a deliberate set of pitches. */
	function setNotesAt( notes, column, pitches ) {

		for ( const key of notes ) {
			if ( Number( key.split( ',' )[ 0 ] ) === column ) notes.delete( key );
		}

		pitches.forEach( pitch => addNote( notes, column, pitch ) );

	}


	/**
	 * Create a short, playable starting song from simple musical rules.
	 *
	 * The generator deliberately makes only three familiar parts. It chooses a
	 * scale, chord progression, and a repeating song form, then derives bass,
	 * chord, and melody notes from them. Its output is ordinary editor state, so
	 * every generated note is immediately available for hand editing.
	 */
	function randomSong() {

		const scales = [
			{ name: 'major', notes: [ 0, 2, 4, 5, 7, 9, 11 ] },
			{ name: 'minor', notes: [ 0, 2, 3, 5, 7, 8, 10 ] },
			{ name: 'pentatonic', notes: [ 0, 3, 5, 7, 10 ] },
		];
		const progressions = [ [ 0, 3, 4, 3 ], [ 0, 4, 5, 3 ], [ 0, 5, 3, 4 ] ];
		const styles = [
			{ name: 'atmospheric', barSteps: 8, step: [ .25, .3 ], bassEvery: 4, bassLength: 4, chordEvery: 8, chordLength: 8, melodyEvery: 2, melodyLength: 2, melodyChance: .72, waves: [ 'sine', 'triangle' ] },
			{ name: 'arcade', barSteps: 8, step: [ .1, .15 ], bassEvery: 2, bassLength: 2, chordEvery: 4, chordLength: 4, melodyEvery: 1, melodyLength: 1, melodyChance: .68, waves: [ 'square', 'triangle' ] },
			{ name: 'racing', barSteps: 4, step: [ .1, .15 ], bassEvery: 1, bassLength: 1, chordEvery: 2, chordLength: 2, melodyEvery: 1, melodyLength: 1, melodyChance: .8, waves: [ 'square', 'sawtooth' ] },
			{ name: 'shoot-em-up', barSteps: 8, step: [ .1, .15 ], bassEvery: 2, bassLength: 2, chordEvery: 2, chordLength: 2, melodyEvery: 1, melodyLength: 1, melodyChance: .84, waves: [ 'square', 'sawtooth' ] },
		];
		const scale = choose( scales );
		const style = choose( styles );
		const root = choose( [ 0, 2, 4, 5, 7, 9, 11 ] );
		const progression = choose( progressions );
		const sectionSteps = choose( [ 8, 16 ] );
		const form = choose( [ [ 'A', 'A', 'B', 'A' ], [ 'A', 'B', 'A', 'B' ], [ 'A', 'B', 'C', 'B' ] ] );
		const barsPerSection = sectionSteps / style.barSteps;
		const sectionVariations = { A: 0, B: 1, C: 2 };
		const melodyVariations = {
			A: [ 0, 1, 2, 4 ],
			B: [ 1, 2, 3, 5 ],
			C: [ 0, 2, 4, 6 ],
		};
		const melodyMotifs = {};
		const bass = new Set();
		const chords = new Set();
		const melody = new Set();

		/** Return a scale degree as a non-negative semitone offset from the track base. */
		function pitchAt( degree ) {

			return root + scale.notes[ degree % scale.notes.length ] + Math.floor( degree / scale.notes.length ) * 12;

		}

		/** Create one rhythmic and melodic contour for every named song section. */
		for ( const section of new Set( form ) ) {
			melodyMotifs[ section ] = [];

			for ( let offset = 0; offset < sectionSteps; offset += style.melodyEvery ) {
				if ( Math.random() < style.melodyChance ) {
					melodyMotifs[ section ].push( [ offset, choose( melodyVariations[ section ] ) ] );
				}
			}
		}

		for ( let bar = 0; bar < form.length * barsPerSection; bar++ ) {
			const section = form[ Math.floor( bar / barsPerSection ) ];
			const sectionBar = bar % barsPerSection;
			// Reset the progression inside each section so repeated letters are true repeats.
			const degree = progression[ ( sectionBar + sectionVariations[ section ] ) % progression.length ];
			const start = bar * style.barSteps;
			const chord = [ degree, degree + 2, degree + 4 ];

			// Chords can be long pads or short pulses, depending on the chosen style.
			for ( let offset = 0; offset < style.barSteps; offset += style.chordEvery ) {
				chord.forEach( chordDegree => addNote( chords, start + offset, pitchAt( chordDegree ) ) );
			}

			// Bass alternates roots and fifths, with faster styles creating more pulse.
			for ( let offset = 0; offset < style.barSteps; offset += style.bassEvery ) {
				addNote( bass, start + offset, pitchAt( degree + ( offset / style.bassEvery % 2 ? 4 : 0 ) ) );
			}

			// Repeat the named section's motif while adapting it to each chord.
			for ( const [ offset, variation ] of melodyMotifs[ section ] ) {
				const localOffset = offset - sectionBar * style.barSteps;

				if ( localOffset >= 0 && localOffset < style.barSteps ) addNote( melody, start + localOffset, pitchAt( degree + variation ) );
			}
		}

		// Resolve every part to the opening tonic immediately before the loop restarts.
		const totalSteps = form.length * sectionSteps;
		setNotesAt( bass, totalSteps - style.bassLength, [ pitchAt( 0 ) ] );
		setNotesAt( chords, totalSteps - style.chordLength, [ pitchAt( 0 ), pitchAt( 2 ), pitchAt( 4 ) ] );
		setNotesAt( melody, totalSteps - style.melodyLength, [ pitchAt( 0 ) ] );

		state.tracks = [
			{ name: 'Bass', base: 55, length: style.bassLength, wave: 'triangle', notes: bass },
			{ name: 'Chords', base: 110, length: style.chordLength, wave: 'triangle', notes: chords },
			{ name: 'Melody', base: 220, length: style.melodyLength, wave: choose( style.waves ), notes: melody },
		];
		state.trackIndex = 0;
		state.columns = totalSteps;
		state.rows = 36;
		state.step = choose( style.step );
		columns.value = state.columns;
		rows.value = state.rows;
		step.value = state.step;
		draw();
		saveStatus.textContent = `Generated ${state.columns}-step ${style.name} ${scale.name} music in ${form.join( '–' )} form.`;

	}


	/** Return the full song settings without editor-only selection state. */
	function projectData() {

		return {
			tracks: musicTracks(),
			// Names belong only to the editor, not the compact runtime music format.
			trackNames: state.tracks.map( item => item.name ),
			columns: state.columns,
			rows: state.rows,
			step: state.step,
			loop: loopSteps(),
			volume: state.volume,
		};

	}


	/** Save the current project in this browser without interrupting composition. */
	function saveProject() {

		try {
			localStorage.setItem( STORAGE_KEY, JSON.stringify( projectData() ) );
			saveStatus.textContent = 'Saved automatically in this browser.';
		} catch ( error ) {
			saveStatus.textContent = 'Unable to save this project locally.';
		}

	}


	/** Restore validated exported music data into editable tracks. */
	function loadProject( project ) {

		if ( !project || !Array.isArray( project.tracks ) || !project.tracks.length ) {
			throw new Error( 'Expected a non-empty exported track array.' );
		}

		state.tracks = project.tracks.map( ( item, index ) => {
			if ( !Array.isArray( item ) || !Array.isArray( item[ 3 ] ) ) throw new Error( 'Each track needs compact note events.' );
			const notes = new Set();

			for ( let index = 0; index < item[ 3 ].length; index += 2 ) {
				notes.add( `${item[ 3 ][ index + 1 ]},${item[ 3 ][ index ]}` );
			}

			return {
				name: project.trackNames?.[ index ] || `Track ${index + 1}`,
				base: Number( item[ 0 ] ) || 110,
				length: Number( item[ 1 ] ) || 1,
				wave: item[ 2 ] || 'triangle',
				notes,
			};
		} );
		state.trackIndex = 0;
		state.columns = Number( project.columns ) || 32;
		state.rows = Number( project.rows ) || 24;
		state.step = Number( project.step ) || .25;
		state.volume = Number( project.volume ) || .15;
		columns.value = state.columns;
		rows.value = state.rows;
		step.value = state.step;
		volume.value = state.volume;

	}


	/** Draw the selected track as an integer piano roll with dark-note guides. */
	function drawRoll() {

		const cellWidth = roll.width / state.columns;
		const cellHeight = roll.height / state.rows;

		context.fillStyle = '#050816';
		context.fillRect( 0, 0, roll.width, roll.height );

		for ( let row = 0; row < state.rows; row++ ) {
			const pitch = state.rows - 1 - row;

			if ( [ 1, 3, 6, 8, 10 ].includes( pitch % 12 ) ) {
				context.fillStyle = '#111a31';
				context.fillRect( 0, row * cellHeight, roll.width, cellHeight );
			}
		}

		context.strokeStyle = '#293352';
		context.lineWidth = 1;

		for ( let column = 0; column <= state.columns; column++ ) {
			context.beginPath();
			context.moveTo( column * cellWidth, 0 );
			context.lineTo( column * cellWidth, roll.height );
			context.stroke();
		}

		for ( let row = 0; row <= state.rows; row++ ) {
			context.beginPath();
			context.moveTo( 0, row * cellHeight );
			context.lineTo( roll.width, row * cellHeight );
			context.stroke();
		}

		context.fillStyle = '#72e6ff';
		for ( const key of track().notes ) {
			const [ column, pitch ] = key.split( ',' ).map( Number );
			const row = state.rows - 1 - pitch;

			context.fillRect( column * cellWidth + 2, row * cellHeight + 2, cellWidth - 4, cellHeight - 4 );
		}

	}


	/** Show one compact button for each track and keep selected controls in sync. */
	function drawTracks() {

		trackList.replaceChildren();

		state.tracks.forEach( ( item, index ) => {
			const button = document.createElement( 'button' );

			button.type = 'button';
			button.textContent = `${item.name.toUpperCase()} · ${item.base} HZ`;
			button.classList.toggle( 'active', index === state.trackIndex );
			button.addEventListener( 'click', () => {
				state.trackIndex = index;
				draw();
			} );
			trackList.append( button );
		} );

		base.value = track().base;
		length.value = track().length;
		wave.value = track().wave;

	}


	/** Refresh canvas, export text, byte estimate, saved project, and controls together. */
	function draw() {

		const data = projectData();
		const settings = { step: data.step, loop: data.loop, volume: data.volume };

		drawRoll();
		drawTracks();
		exportData.value = `const MUSIC = ${JSON.stringify( data.tracks )};\n\nbm.Music.play( MUSIC, ${JSON.stringify( settings )} );`;
		byteCount.textContent = `${exportData.value.length} source bytes`;
		saveProject();

	}


	/** Convert a pointer position into one valid integer piano-roll column and pitch. */
	function noteAt( event ) {

		const bounds = roll.getBoundingClientRect();
		const x = ( event.clientX - bounds.left ) * roll.width / bounds.width;
		const y = ( event.clientY - bounds.top ) * roll.height / bounds.height;

		return {
			column: Math.floor( x / roll.width * state.columns ),
			pitch: state.rows - 1 - Math.floor( y / roll.height * state.rows ),
		};

	}


	/** Extract the compact track array from raw JSON or a copied JavaScript export. */
	function extractTracks( text ) {

		const start = text.indexOf( '[' );
		const end = text.indexOf( '];', start );
		const value = end < 0 ? text.slice( start ) : text.slice( start, end + 1 );

		return JSON.parse( value );

	}


	/** Add or remove the cell beneath a pointer, according to the active draw mode. */
	function drawNote( event ) {

		const note = noteAt( event );

		if ( note.column < 0 || note.column >= state.columns || note.pitch < 0 || note.pitch >= state.rows ) return;

		const key = `${note.column},${note.pitch}`;

		if ( drawing === 'add' ) track().notes.add( key );
		if ( drawing === 'remove' ) track().notes.delete( key );

		draw();

	}


	/** Begin a note stroke; starting on a note changes the stroke into an eraser. */
	roll.addEventListener( 'pointerdown', event => {
		const note = noteAt( event );

		if ( note.column < 0 || note.column >= state.columns || note.pitch < 0 || note.pitch >= state.rows ) return;

		drawing = track().notes.has( `${note.column},${note.pitch}` ) ? 'remove' : 'add';
		roll.setPointerCapture( event.pointerId );
		event.preventDefault();
		drawNote( event );
	} );


	/** Continue the active note stroke as the pointer crosses piano-roll cells. */
	roll.addEventListener( 'pointermove', event => {

		if ( drawing ) drawNote( event );

	} );


	/** Finish the active draw stroke after either a pointer release or cancellation. */
	function stopDrawing() {

		drawing = null;

	}


	roll.addEventListener( 'pointerup', stopDrawing );
	roll.addEventListener( 'pointercancel', stopDrawing );

	[ base, length, wave ].forEach( control => control.addEventListener( 'input', () => {
		track().base = Number( base.value ) || 110;
		track().length = Number( length.value ) || 1;
		track().wave = wave.value;
		draw();
	} ) );

	[ columns, rows, step, volume ].forEach( control => control.addEventListener( 'input', () => {
		state.columns = Number( columns.value ) || 32;
		state.rows = Number( rows.value ) || 24;
		state.step = Number( step.value ) || .25;
		state.volume = Number( volume.value ) || .15;
		draw();
	} ) );

	document.querySelector( '#play' ).addEventListener( 'click', () => bm.Music.play( musicTracks(), {
		step: state.step, loop: loopSteps(), volume: state.volume,
	} ) );
	document.querySelector( '#stop' ).addEventListener( 'click', () => bm.Music.play() );
	document.querySelector( '#randomize' ).addEventListener( 'click', () => {

		randomSong();
		bm.Music.play( musicTracks(), { step: state.step, loop: loopSteps(), volume: state.volume } );

	} );
	document.querySelector( '#clear-notes' ).addEventListener( 'click', () => {
		track().notes.clear();
		draw();
	} );
	document.querySelector( '#add-track' ).addEventListener( 'click', () => {
		state.tracks.push( { name: `Track ${state.tracks.length + 1}`, base: 55, length: 4, wave: 'triangle', notes: new Set() } );
		state.trackIndex = state.tracks.length - 1;
		draw();
	} );
	document.querySelector( '#delete-track' ).addEventListener( 'click', () => {
		if ( state.tracks.length === 1 ) return;
		state.tracks.splice( state.trackIndex, 1 );
		state.trackIndex = Math.min( state.trackIndex, state.tracks.length - 1 );
		draw();
	} );
	document.querySelector( '#rename-track' ).addEventListener( 'click', () => {
		const name = window.prompt( 'Track name', track().name );

		if ( name?.trim() ) {
			track().name = name.trim();
			draw();
		}
	} );
	document.querySelector( '#copy-export' ).addEventListener( 'click', () => navigator.clipboard.writeText( exportData.value ) );
	document.querySelector( '#load-import' ).addEventListener( 'click', () => {
		try {
			loadProject( { tracks: extractTracks( importData.value ) } );
			draw();
			saveStatus.textContent = 'Imported music data.';
		} catch ( error ) {
			saveStatus.textContent = 'Unable to read that music array.';
		}
	} );
	document.querySelector( '#clear-saved' ).addEventListener( 'click', () => {
		localStorage.removeItem( STORAGE_KEY );
		saveStatus.textContent = 'Saved project removed.';
	} );

	try {
		const saved = JSON.parse( localStorage.getItem( STORAGE_KEY ) || 'null' );
		if ( saved ) loadProject( saved );
	} catch ( error ) {
		// A malformed old save should not prevent a fresh editor session.
	}

	draw();
} )();
