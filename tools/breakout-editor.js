/**
 * A small painter for Breakout's compact eight-column level format.
 *
 * The exported object deliberately matches the hand-authored LEVELS entries in
 * the example game, so no conversion step or editor runtime is needed.
 */
( function() {
	'use strict';

	const COLUMNS = 8;
	const STORAGE_KEY = 'beepmicro-breakout-editor-v1';
	const grid = document.querySelector( '#grid' );
	const palette = document.querySelector( '#palette' );
	const rowCount = document.querySelector( '#row-count' );
	const exportData = document.querySelector( '#export-data' );
	const importData = document.querySelector( '#import-data' );
	const saveStatus = document.querySelector( '#save-status' );
	let painting = false;

	/** Palette metadata keeps the UI labels and tile colours in one small list. */
	const TILES = [
		{ value: '.', label: 'Empty', colour: '#17213d' },
		{ value: '1', label: 'Pink', colour: '#ff7696' },
		{ value: '2', label: 'Gold', colour: '#ffcf70' },
		{ value: '3', label: 'Green', colour: '#b8ff97' },
		{ value: '4', label: 'Blue', colour: '#77e8ff' },
		{ value: '5', label: 'Purple', colour: '#ba9cff' },
		{ value: '>', label: 'Arrow right', colour: '#ffcf70' },
		{ value: '<', label: 'Arrow left', colour: '#ffcf70' },
		{ value: '^', label: 'Arrow up', colour: '#ffcf70' },
		{ value: 'v', label: 'Arrow down', colour: '#ffcf70' },
	];

	/** All editable state is plain data so it is easy to save and export. */
	const state = {
		selectedTile: '1',
		rows: Number( rowCount.value ),
		cells: [],
	};


	/** Create an empty rectangular grid at the requested height. */
	function emptyCells( rows ) {

		return Array.from( { length: rows }, () => Array( COLUMNS ).fill( '.' ) );

	}


	/** Return palette metadata for a stored tile character. */
	function tileInfo( value ) {

		return TILES.find( tile => tile.value === value ) || TILES[ 0 ];

	}


	/** Translate editor cells into the exact level object consumed by Breakout. */
	function levelData() {

		return { layout: state.cells.map( row => row.join( '' ) ) };

	}


	/** Persist the current grid without making local storage a requirement. */
	function saveProject() {

		try {
			localStorage.setItem( STORAGE_KEY, JSON.stringify( { rows: state.rows, cells: state.cells } ) );
			saveStatus.textContent = 'Saved automatically in this browser.';
		} catch ( error ) {
			saveStatus.textContent = 'Unable to save this level locally.';
		}

	}


	/** Render a clickable palette, including the current active tool. */
	function renderPalette() {

		palette.replaceChildren();

		for ( const tile of TILES ) {
			const button = document.createElement( 'button' );

			button.type = 'button';
			button.textContent = tile.value === '.' ? tile.label : `${tile.value} ${tile.label}`;
			button.style.setProperty( '--tile-colour', tile.colour );
			button.classList.toggle( 'active', state.selectedTile === tile.value );
			button.addEventListener(
				'click',
				() => {
					state.selectedTile = tile.value;
					render();
				}
			);
			palette.append( button );
		}

	}


	/** Paint one grid cell using the selected tile. */
	function paintCell( row, column ) {

		if ( state.cells[ row ][ column ] === state.selectedTile ) return;

		state.cells[ row ][ column ] = state.selectedTile;
		render();

	}


	/** Render the level grid with coordinates that mirror the game layout. */
	function renderGrid() {

		grid.replaceChildren();
		grid.style.setProperty( '--row-count', state.rows );

		state.cells.forEach(
			( row, rowIndex ) => row.forEach(
				( value, columnIndex ) => {

					const tile = tileInfo( value );
					const button = document.createElement( 'button' );

					button.type = 'button';
					button.textContent = value === '.' ? '' : value;
					button.title = `${tile.label} — row ${rowIndex + 1}, column ${columnIndex + 1}`;
					button.style.setProperty( '--tile-colour', tile.colour );
					button.addEventListener(
						'pointerdown',
						event => {
							painting = true;
							button.setPointerCapture( event.pointerId );
							paintCell( rowIndex, columnIndex );
						}
					);
					button.addEventListener(
						'pointerenter',
						() => {
							if ( painting ) paintCell( rowIndex, columnIndex );
						}
					);
					button.addEventListener(
						'pointerup',
						() => {
							painting = false;
						}
					);
					grid.append( button );

				}
			)
		);

	}


	/** Update the copy-ready output and all interactive editor areas. */
	function render() {

		exportData.value = JSON.stringify( levelData(), null, '\t' );
		rowCount.value = state.rows;
		renderPalette();
		renderGrid();
		saveProject();

	}


	/** Load a previously exported level object back into editable cells. */
	function loadLevel( level ) {

		if ( !Array.isArray( level?.layout ) || !level.layout.length ) {
			throw new Error( 'Expected a level object with a layout array.' );
		}

		state.rows = Math.max( 5, Math.min( 14, level.layout.length ) );
		state.cells = emptyCells( state.rows );

		level.layout.slice( 0, state.rows ).forEach(
			( row, rowIndex ) => {

				if ( typeof row !== 'string' ) throw new Error( 'Every layout row must be text.' );

				for ( let columnIndex = 0; columnIndex < COLUMNS; columnIndex++ ) {
					const value = row[ columnIndex ] || '.';

					state.cells[ rowIndex ][ columnIndex ] = tileInfo( value ).value;
				}

			}
		);

	}


	/** Stop paint-dragging when a pointer is released outside the grid. */
	document.addEventListener(
		'pointerup',
		() => {
			painting = false;
		}
	);

	rowCount.addEventListener( 'change', () => {
		const nextRows = Math.max( 5, Math.min( 14, Number( rowCount.value ) || 5 ) );

		state.cells = state.cells.slice( 0, nextRows );
		while ( state.cells.length < nextRows ) state.cells.push( Array( COLUMNS ).fill( '.' ) );
		state.rows = nextRows;
		render();
	} );

	document.querySelector( '#new-level' ).addEventListener(
		'click',
		() => {
			state.cells = emptyCells( state.rows );
			render();
		}
	);
	document.querySelector( '#clear-level' ).addEventListener(
		'click',
		() => {
			state.cells = emptyCells( state.rows );
			render();
		}
	);
	document.querySelector( '#copy-export' ).addEventListener( 'click', async () => {
		try {
			await navigator.clipboard.writeText( exportData.value );
			saveStatus.textContent = 'Level copied to the clipboard.';
		} catch ( error ) {
			saveStatus.textContent = 'Could not copy automatically; select the export text instead.';
		}
	} );
	document.querySelector( '#load-import' ).addEventListener( 'click', () => {
		try {
			loadLevel( JSON.parse( importData.value ) );
			saveStatus.textContent = 'Level loaded and saved locally.';
			render();
		} catch ( error ) {
			saveStatus.textContent = `Could not load level: ${error.message}`;
		}
	} );

	try {
		const saved = JSON.parse( localStorage.getItem( STORAGE_KEY ) );

		if ( Array.isArray( saved?.cells ) ) {
			state.rows = Math.max( 5, Math.min( 14, Number( saved.rows ) || saved.cells.length ) );
			state.cells = emptyCells( state.rows );
			saved.cells.slice( 0, state.rows ).forEach(
				( row, index ) => {
					if ( Array.isArray( row ) ) {
						state.cells[ index ] = row
							.slice( 0, COLUMNS )
							.map( value => tileInfo( value ).value );
					}
				}
			);
		}
	} catch ( error ) {
		// A damaged old editor save is harmless: start with a fresh empty grid.
	}

	if ( !state.cells.length ) state.cells = emptyCells( state.rows );
	render();
} )();
