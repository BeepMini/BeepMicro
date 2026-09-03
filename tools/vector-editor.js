/**
 * A small, dependency-free editor for BeepMicro's native vector asset format.
 * Assets remain plain arrays of integer coordinate paths, making their export
 * both readable in source and compact when shipped in a minified game.
 */
( function() {
	'use strict';

	const editorCanvas = document.querySelector( '#editor-canvas' );
	const previewCanvas = document.querySelector( '#preview-canvas' );
	const editorContext = editorCanvas.getContext( '2d' );
	const previewContext = previewCanvas.getContext( '2d' );
	const pathList = document.querySelector( '#path-list' );
	const glyphList = document.querySelector( '#glyph-list' );
	const byteCount = document.querySelector( '#byte-count' );
	const gridZoom = document.querySelector( '#grid-zoom' );
	const previewScale = document.querySelector( '#preview-scale' );
	const previewGlow = document.querySelector( '#preview-glow' );
	const gridWidth = document.querySelector( '#grid-width' );
	const gridHeight = document.querySelector( '#grid-height' );
	const assetName = document.querySelector( '#asset-name' );
	const glyphAdvance = document.querySelector( '#glyph-advance' );
	const importData = document.querySelector( '#import-data' );
	const saveStatus = document.querySelector( '#save-status' );
	const curveSegmentButton = document.querySelector( '#curve-segment' );
	const copyGlyphArrayButton = document.querySelector( '#copy-glyph-array' );
	const STORAGE_KEY = 'beepmicro-vector-editor-project-v1';

	/** All mutable editor state lives in one clear data object. */
	const state = {
		glyphs: [ { name: 'A', paths: [ [] ], pathNames: [ '' ], pathIndex: 0, origin: { x: 0, y: 0 }, advance: 3 } ],
		glyphIndex: 0,
		mode: 'points',
		selectedPoint: null,
		dragging: false,
		gridZoom: Number( gridZoom.value ),
		gridWidth: Number( gridWidth.value ),
		gridHeight: Number( gridHeight.value ),
	};


	/**
	 * Return the glyph currently being edited.
	 *
	 * @returns {Object} Active editable glyph
	 */
	function glyph() {
		return state.glyphs[ state.glyphIndex ];
	}


	/**
	 * Return glyph data without editor-only state, ready for export or storage.
	 *
	 * @returns {Object[]} JSON-friendly glyph collection
	 */
	function projectData() {
		return state.glyphs.map( item => {
			const glyphData = { name: item.name, paths: item.paths };
			// Most font glyphs use the baseline at 0,0. Omitting that default saves
			// bytes in the game source while preserving custom origins when needed.
			if ( item.origin.x !== 0 || item.origin.y !== 0 ) glyphData.origin = item.origin;
			// The font-wide default is three units; special glyphs such as spaces
			// only need to store an explicit advance when they differ from it.
			if ( item.advance !== 3 ) glyphData.advance = item.advance;
			return glyphData;
		} );
	}


	/** Persist the current collection in the browser's local storage. */
	function saveProject() {
		try {
			localStorage.setItem(
				STORAGE_KEY,
				JSON.stringify( { glyphs: projectData(), pathNames: state.glyphs.map( item => item.pathNames ) } )
			);
			saveStatus.textContent = 'Saved automatically in this browser.';
		} catch ( error ) {
			saveStatus.textContent = 'Unable to save this project locally.';
		}
	}


	/**
	 * Validate imported JSON and turn it into editable glyph records.
	 *
	 * @param {Object[]} collection Imported editor-exported glyph data
	 * @param {string[][]} [pathNames=[]] Editor-only names restored from local storage
	 * @returns {void}
	 */
	function loadProject( collection, pathNames = [] ) {

		if ( !Array.isArray( collection ) || !collection.length ) {
			throw new Error( 'Expected a non-empty glyph array.' );
		}

		state.glyphs = collection.map( ( item, glyphIndex ) => {

			if ( typeof item.name !== 'string' || !Array.isArray( item.paths ) ) {
				throw new Error( 'Each glyph needs a name and paths.' );
			}

			return {
				name: item.name,
				paths: item.paths,
				pathNames: item.paths.map( ( path, pathIndex ) => String( pathNames[ glyphIndex ]?.[ pathIndex ] || '' ) ),
				pathIndex: 0,
				origin: { x: Number( item.origin?.x ) || 0, y: Number( item.origin?.y ) || 0 },
				advance: Number.isFinite( item.advance ) ? item.advance : 3,
			};
		} );
		state.glyphIndex = 0;
		state.selectedPoint = null;
	}


	/**
	 * Extract a JSON array from either raw JSON or the editor's JavaScript export.
	 *
	 * @param {string} text Pasted source text
	 * @returns {string} The complete JSON collection array
	 */
	function extractCollectionArray( text ) {
		const start = text.indexOf( '[' );
		if ( start < 0 ) throw new Error( 'No glyph array found.' );
		let depth = 0;
		let quoted = false;
		let escaped = false;
		for ( let index = start; index < text.length; index++ ) {
			const character = text[ index ];
			if ( quoted ) {
				if ( escaped ) escaped = false;
				else if ( character === '\\' ) escaped = true;
				else if ( character === '"' ) quoted = false;
				continue;
			}
			if ( character === '"' ) quoted = true;
			else if ( character === '[' ) depth++;
			else if ( character === ']' && --depth === 0 ) return text.slice( start, index + 1 );
		}
		throw new Error( 'The glyph array is incomplete.' );
	}


	/**
	 * Convert a browser event into the canvas's intrinsic pixels.
	 *
	 * @param {PointerEvent} event Browser pointer event
	 * @param {HTMLCanvasElement} canvas Canvas receiving the event
	 * @returns {{x:number, y:number}} Canvas-relative position
	 */
	function canvasPosition( event, canvas ) {
		const bounds = canvas.getBoundingClientRect();
		return {
			x: ( event.clientX - bounds.left ) * canvas.width / bounds.width,
			y: ( event.clientY - bounds.top ) * canvas.height / bounds.height,
		};
	}


	/**
	 * Convert grid coordinates to the centre-based editor canvas.
	 *
	 * @param {number[]} point Integer asset point
	 * @returns {{x:number, y:number}} Editor-canvas position
	 */
	function toScreen( point ) {
		return {
			x: editorCanvas.width / 2 + point[ 0 ] * state.gridZoom,
			y: editorCanvas.height / 2 + point[ 1 ] * state.gridZoom,
		};
	}


	/**
	 * Convert screen coordinates to rounded, integer asset coordinates.
	 *
	 * @param {{x:number, y:number}} point Editor-canvas position
	 * @returns {number[]} Rounded grid point
	 */
	function toGrid( point ) {
		const minX = -Math.floor( state.gridWidth / 2 );
		const minY = -Math.floor( state.gridHeight / 2 );
		const x = Math.round( ( point.x - editorCanvas.width / 2 ) / state.gridZoom );
		const y = Math.round( ( point.y - editorCanvas.height / 2 ) / state.gridZoom );

		return [
			Math.max( minX, Math.min( minX + state.gridWidth, x ) ),
			Math.max( minY, Math.min( minY + state.gridHeight, y ) ),
		];
	}


	/**
	 * Return whether a path entry is a quadratic Bezier curve segment.
	 *
	 * @param {number[]} segment Straight point or curve segment
	 * @returns {boolean} Whether the entry contains a control point and endpoint
	 */
	function isCurveSegment( segment ) {
		return segment.length === 4;
	}


	/**
	 * Return the visible endpoint for either supported path entry format.
	 *
	 * @param {number[]} segment Straight point or curve segment
	 * @returns {number[]} Segment endpoint
	 */
	function segmentEnd( segment ) {
		return isCurveSegment( segment ) ? [ segment[ 2 ], segment[ 3 ] ] : segment;
	}


	/**
	 * Find the nearest editable point under a screen-space cursor.
	 *
	 * @param {{x:number, y:number}} screenPoint Editor-canvas position
	 * @returns {{pathIndex:number, pointIndex:number}|null} Point location, if found
	 */
	function findPoint( screenPoint ) {
		for ( let pathIndex = glyph().paths.length - 1; pathIndex >= 0; pathIndex-- ) {
			const path = glyph().paths[ pathIndex ];
			for ( let pointIndex = path.length - 1; pointIndex >= 0; pointIndex-- ) {
				const screen = toScreen( segmentEnd( path[ pointIndex ] ) );
				if ( Math.hypot( screen.x - screenPoint.x, screen.y - screenPoint.y ) < 11 ) return { pathIndex, pointIndex };
			}
		}
		return null;
	}


	/**
	 * Find a quadratic curve's draggable control point under the cursor.
	 *
	 * @param {{x:number, y:number}} screenPoint Editor-canvas position
	 * @returns {{pathIndex:number, pointIndex:number, control:true}|null} Control location, if found
	 */
	function findControlPoint( screenPoint ) {
		for ( let pathIndex = glyph().paths.length - 1; pathIndex >= 0; pathIndex-- ) {
			const path = glyph().paths[ pathIndex ];
			for ( let pointIndex = path.length - 1; pointIndex > 0; pointIndex-- ) {
				const segment = path[ pointIndex ];

				if ( !isCurveSegment( segment ) ) continue;

				const screen = toScreen( [ segment[ 0 ], segment[ 1 ] ] );

				if ( Math.hypot( screen.x - screenPoint.x, screen.y - screenPoint.y ) < 11 ) {
					return { pathIndex, pointIndex, control: true };
				}
			}
		}
		return null;
	}


	/**
	 * Find the editable line segment closest to a cursor position.
	 *
	 * The returned position is the perpendicular projection onto the finite line
	 * segment, rather than merely the cursor location. This lets a slightly
	 * imprecise click still split the intended line before it is snapped to grid.
	 *
	 * @param {{x:number, y:number}} screenPoint Editor-canvas position
	 * @returns {{pathIndex:number, pointIndex:number, point:{x:number, y:number}}|null} Segment location, if found
	 */
	function findLineSegment( screenPoint ) {
		const hitDistance = 12;
		let closest = null;

		glyph().paths.forEach( ( path, pathIndex ) => {
			for ( let pointIndex = 0; pointIndex < path.length - 1; pointIndex++ ) {
				const segment = path[ pointIndex + 1 ];

				// Curves already have a control handle, so only straight lines support
				// the click-to-insert workflow for now.
				if ( isCurveSegment( segment ) ) continue;

				const start = toScreen( segmentEnd( path[ pointIndex ] ) );
				const end = toScreen( segment );
				const deltaX = end.x - start.x;
				const deltaY = end.y - start.y;
				const lengthSquared = deltaX * deltaX + deltaY * deltaY;

				if ( !lengthSquared ) continue;

				const progress = Math.max(
					0,
					Math.min( 1, ( ( screenPoint.x - start.x ) * deltaX + ( screenPoint.y - start.y ) * deltaY ) / lengthSquared )
				);
				const point = { x: start.x + deltaX * progress, y: start.y + deltaY * progress };
				const distance = Math.hypot( screenPoint.x - point.x, screenPoint.y - point.y );

				if ( distance <= hitDistance && ( !closest || distance < closest.distance ) ) {
					closest = { pathIndex, pointIndex, point, distance };
				}
			}
		} );

		return closest;
	}


	/**
	 * Insert a grid-snapped point between the endpoints of a line segment.
	 *
	 * @param {{pathIndex:number, pointIndex:number, point:{x:number, y:number}}} segment Segment selected for splitting
	 * @returns {boolean} Whether a new point was inserted
	 */
	function splitLineSegment( segment ) {
		const path = glyph().paths[ segment.pathIndex ];
		const splitPoint = toGrid( segment.point );
		const start = segmentEnd( path[ segment.pointIndex ] );
		const end = path[ segment.pointIndex + 1 ];

		// Do not create a duplicate point when the snapped location is an endpoint.
		if ( ( splitPoint[ 0 ] === start[ 0 ] && splitPoint[ 1 ] === start[ 1 ] ) ||
			( splitPoint[ 0 ] === end[ 0 ] && splitPoint[ 1 ] === end[ 1 ] ) ) return false;

		path.splice( segment.pointIndex + 1, 0, splitPoint );
		glyph().pathIndex = segment.pathIndex;
		state.selectedPoint = { pathIndex: segment.pathIndex, pointIndex: segment.pointIndex + 1 };
		return true;
	}


	/** Draw the editor grid, axes, paths, selected point, and registration point. */
	function renderEditor() {

		const ctx = editorContext;
		ctx.clearRect( 0, 0, editorCanvas.width, editorCanvas.height );
		ctx.fillStyle = '#050816';
		ctx.fillRect( 0, 0, editorCanvas.width, editorCanvas.height );
		const minX = -Math.floor( state.gridWidth / 2 );
		const minY = -Math.floor( state.gridHeight / 2 );
		const topLeft = toScreen( [ minX, minY ] );
		const bottomRight = toScreen( [ minX + state.gridWidth, minY + state.gridHeight ] );
		ctx.fillStyle = '#0b1020';
		ctx.fillRect( topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y );
		ctx.strokeStyle = '#17213d';
		ctx.lineWidth = 1;
		for ( let x = 0; x <= state.gridWidth; x++ ) {
			const screen = toScreen( [ minX + x, minY ] );

			ctx.beginPath();
			ctx.moveTo( screen.x, topLeft.y );
			ctx.lineTo( screen.x, bottomRight.y );
			ctx.stroke();
		}

		for ( let y = 0; y <= state.gridHeight; y++ ) {
			const screen = toScreen( [ minX, minY + y ] );

			ctx.beginPath();
			ctx.moveTo( topLeft.x, screen.y );
			ctx.lineTo( bottomRight.x, screen.y );
			ctx.stroke();
		}
		ctx.strokeStyle = '#35456b';
		ctx.strokeRect( topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y );
		ctx.strokeStyle = '#536795';
		ctx.beginPath();
		ctx.moveTo( editorCanvas.width / 2, 0 );
		ctx.lineTo( editorCanvas.width / 2, editorCanvas.height );
		ctx.moveTo( 0, editorCanvas.height / 2 );
		ctx.lineTo( editorCanvas.width, editorCanvas.height / 2 );
		ctx.stroke();
		// The first listed path is frontmost, so draw the list from back to front.
		for ( let index = glyph().paths.length - 1; index >= 0; index-- ) {
			drawPath( ctx, glyph().paths[ index ], index === glyph().pathIndex ? '#72e6ff' : '#687da9' );
		}
		const origin = toScreen( [ glyph().origin.x, glyph().origin.y ] );
		ctx.strokeStyle = '#ff7ac1';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo( origin.x - 8, origin.y );
		ctx.lineTo( origin.x + 8, origin.y );
		ctx.moveTo( origin.x, origin.y - 8 );
		ctx.lineTo( origin.x, origin.y + 8 );
		ctx.stroke();
		if ( state.selectedPoint ) {
			const segment = glyph().paths[ state.selectedPoint.pathIndex ]?.[ state.selectedPoint.pointIndex ];
			const point = segment && state.selectedPoint.control
				? [ segment[ 0 ], segment[ 1 ] ]
				: segment && segmentEnd( segment );

			if ( point ) {
				const screen = toScreen( point );

				ctx.strokeStyle = '#ffcf70';
				ctx.lineWidth = 3;
				ctx.beginPath();
				ctx.arc( screen.x, screen.y, 8, 0, Math.PI * 2 );
				ctx.stroke();
			}
		}
	}


	/** Draw one asset path with its draggable endpoints and curve handles. */
	function drawPath( ctx, path, colour ) {
		if ( !path.length ) return;
		ctx.strokeStyle = colour;
		ctx.lineWidth = 2;
		ctx.beginPath();
		const first = toScreen( path[ 0 ] );
		ctx.moveTo( first.x, first.y );
		for ( let index = 1; index < path.length; index++ ) {
			const segment = path[ index ];
			const end = toScreen( segmentEnd( segment ) );

			if ( isCurveSegment( segment ) ) {
				const control = toScreen( [ segment[ 0 ], segment[ 1 ] ] );
				ctx.quadraticCurveTo( control.x, control.y, end.x, end.y );
			} else {
				ctx.lineTo( end.x, end.y );
			}
		}
		ctx.stroke();

		for ( let index = 0; index < path.length; index++ ) {
			const segment = path[ index ];
			const screen = toScreen( segmentEnd( segment ) );

			ctx.fillStyle = '#eef6ff';
			ctx.fillRect( screen.x - 3, screen.y - 3, 6, 6 );

			if ( index && isCurveSegment( segment ) ) {
				const previous = toScreen( segmentEnd( path[ index - 1 ] ) );
				const control = toScreen( [ segment[ 0 ], segment[ 1 ] ] );

				ctx.save();
				ctx.setLineDash( [ 3, 3 ] );
				ctx.strokeStyle = '#ffcf70';
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.moveTo( previous.x, previous.y );
				ctx.lineTo( control.x, control.y );
				ctx.lineTo( screen.x, screen.y );
				ctx.stroke();
				ctx.restore();
				ctx.fillStyle = '#ffcf70';
				ctx.beginPath();
				ctx.arc( control.x, control.y, 4, 0, Math.PI * 2 );
				ctx.fill();
			}
		}
	}


	/** Draw a scaled, glowing rendition of the current asset without the editor UI. */
	function renderPreview() {

		const ctx = previewContext;
		const scale = Number( previewScale.value );
		ctx.clearRect( 0, 0, previewCanvas.width, previewCanvas.height );
		ctx.fillStyle = '#050816';
		ctx.fillRect( 0, 0, previewCanvas.width, previewCanvas.height );
		ctx.save();
		ctx.translate( previewCanvas.width / 2, previewCanvas.height / 2 );
		ctx.translate( -glyph().origin.x * scale, -glyph().origin.y * scale );
		ctx.strokeStyle = '#72e6ff';
		ctx.lineWidth = 1.5;
		if ( previewGlow.checked ) {
			ctx.shadowColor = '#72e6ff';
			ctx.shadowBlur = 14;
		}
		// Match the editor list and exported order: first path is drawn on top.
		for ( let pathIndex = glyph().paths.length - 1; pathIndex >= 0; pathIndex-- ) {
			const path = glyph().paths[ pathIndex ];

			if ( path.length < 2 ) continue;
			ctx.beginPath();
			ctx.moveTo( path[ 0 ][ 0 ] * scale, path[ 0 ][ 1 ] * scale );
			for ( let index = 1; index < path.length; index++ ) {
				const segment = path[ index ];

				if ( isCurveSegment( segment ) ) {
					ctx.quadraticCurveTo( segment[ 0 ] * scale, segment[ 1 ] * scale, segment[ 2 ] * scale, segment[ 3 ] * scale );
				} else {
					ctx.lineTo( segment[ 0 ] * scale, segment[ 1 ] * scale );
				}
			}
			ctx.stroke();
		}
		ctx.restore();
	}


	/**
	 * Return export-safe glyph data in the order Canvas should draw it.
	 *
	 * @returns {Object[]} Glyph collection without editor-only path names
	 */
	function exportedGlyphs() {
		// The editor shows paths in front-to-back order; Canvas draws later paths on
		// top, so reverse only the export to make the first listed path the frontmost.
		return projectData().map( item => ( { ...item, paths: [ ...item.paths ].reverse() } ) );
	}


	/** Return the complete font module copied by the full-font export button. */
	function fontModule() {
		const glyphs = JSON.stringify( exportedGlyphs(), null, '\t' );

		return [
			'/** Paste this complete module into src/internal/font-data.js, then rebuild. */',
			'( function( bm ) {',
			'',
			`\tconst glyphs = ${glyphs};`,
			'',
			'\tbm.Font.default = bm.Font.create( glyphs, 3, 6, true );',
			'',
			'} )( bm );',
		].join( '\n' );
	}


	/** Update the module byte estimate and the active glyph's export controls. */
	function updateExport() {

		byteCount.textContent = `${new TextEncoder().encode( fontModule() ).length} bytes`;
		assetName.value = glyph().name;
		glyphAdvance.value = glyph().advance;
	}


	/** Render every editor surface after a change. */
	function render() {
		renderEditor();
		renderPreview();
		updateExport();
		updateCurveSegmentButton();
		renderPathList();
		renderGlyphList();
		saveProject();
	}


	/** Update the curve action label to describe the selected segment's next action. */
	function updateCurveSegmentButton() {
		const selected = state.selectedPoint;
		const segment = selected && glyph().paths[ selected.pathIndex ]?.[ selected.pointIndex ];

		curveSegmentButton.textContent = segment && selected.pointIndex > 0 && isCurveSegment( segment )
			? 'Straighten selected segment'
			: 'Curve selected segment';
	}


	/** Keep the path list in sync with the active path. */
	function renderPathList() {
		pathList.replaceChildren();
		glyph().paths.forEach( ( path, index ) => {
			const button = document.createElement( 'button' );
			button.type = 'button';
			const name = glyph().pathNames[ index ];
			button.textContent = `${name || `Path ${index + 1}`} · ${path.length} points`;
			button.classList.toggle( 'active', index === glyph().pathIndex );
			button.addEventListener(
				'click',
				() => {
					glyph().pathIndex = index;
					state.selectedPoint = null;
					render();
				}
			);
			pathList.append( button );
		} );
	}


	/** Render the clickable glyph collection, including each glyph's name. */
	function renderGlyphList() {
		glyphList.replaceChildren();
		state.glyphs.forEach( ( item, index ) => {
			const button = document.createElement( 'button' );
			button.type = 'button';
			button.textContent = item.name || 'Unnamed glyph';
			button.classList.toggle( 'active', index === state.glyphIndex );
			button.addEventListener(
				'click',
				() => {
					state.glyphIndex = index;
					state.selectedPoint = null;
					render();
				}
			);
			glyphList.append( button );
		} );
	}

	/** Add or select an editor point when the user presses the editor canvas. */
	editorCanvas.addEventListener(
		'pointerdown',
		event => {
			const point = canvasPosition( event, editorCanvas );
			const gridPoint = toGrid( point );

			if ( state.mode === 'origin' ) {
				glyph().origin = { x: gridPoint[ 0 ], y: gridPoint[ 1 ] };
				render();
				return;
			}

			const found = findPoint( point ) || findControlPoint( point );

			if ( found ) {
				glyph().pathIndex = found.pathIndex;
				state.selectedPoint = found;
				state.dragging = true;
				editorCanvas.setPointerCapture( event.pointerId );
			} else {
				const segment = findLineSegment( point );

				if ( segment ) {
					// Treat the new vertex as a dragged point so it can be placed precisely.
					if ( splitLineSegment( segment ) ) {
						state.dragging = true;
						editorCanvas.setPointerCapture( event.pointerId );
					}
				} else {
					const path = glyph().paths[ glyph().pathIndex ];

					path.push( gridPoint );
					state.selectedPoint = { pathIndex: glyph().pathIndex, pointIndex: path.length - 1 };
				}
			}

			render();
		}
	);


	/** Move the selected point while it is being dragged across the editor canvas. */
	editorCanvas.addEventListener(
		'pointermove',
		event => {
			if ( !state.dragging || !state.selectedPoint ) return;

			const path = glyph().paths[ state.selectedPoint.pathIndex ];
			const segment = path[ state.selectedPoint.pointIndex ];
			const gridPoint = toGrid( canvasPosition( event, editorCanvas ) );

			if ( state.selectedPoint.control ) {
				segment[ 0 ] = gridPoint[ 0 ];
				segment[ 1 ] = gridPoint[ 1 ];
			} else if ( isCurveSegment( segment ) ) {
				segment[ 2 ] = gridPoint[ 0 ];
				segment[ 3 ] = gridPoint[ 1 ];
			} else {
				path[ state.selectedPoint.pointIndex ] = gridPoint;
			}
			render();
		}
	);


	/** End a point drag when the active pointer is released. */
	editorCanvas.addEventListener(
		'pointerup',
		() => {
			state.dragging = false;
		}
	);


	/** Remove a point from the current glyph with the editor's context action. */
	editorCanvas.addEventListener(
		'contextmenu',
		event => {
			event.preventDefault();

			const found = findPoint( canvasPosition( event, editorCanvas ) );

			if ( !found ) return;

			glyph().paths[ found.pathIndex ].splice( found.pointIndex, 1 );
			state.selectedPoint = null;
			render();
		}
	);

	/** Switch between point editing and origin placement modes. */
	document.querySelectorAll( '[data-mode]' ).forEach(
		button => button.addEventListener(
			'click',
			() => {
				state.mode = button.dataset.mode;
				document.querySelectorAll( '[data-mode]' ).forEach(
					item => item.classList.toggle( 'active', item === button )
				);
			}
		)
	);


	/** Remove the selected point, when one is active. */
	document.querySelector( '#delete-point' ).addEventListener(
		'click',
		() => {
			if ( !state.selectedPoint ) return;

			const path = glyph().paths[ state.selectedPoint.pathIndex ];
			const segment = path[ state.selectedPoint.pointIndex ];

			if ( state.selectedPoint.control && isCurveSegment( segment ) ) {
				// Removing a handle restores its segment to the compact straight form.
				path[ state.selectedPoint.pointIndex ] = [ segment[ 2 ], segment[ 3 ] ];
			} else {
				path.splice( state.selectedPoint.pointIndex, 1 );
			}
			state.selectedPoint = null;
			render();
		}
	);


	/** Convert the selected straight segment into a quadratic curve with a midpoint handle. */
	curveSegmentButton.addEventListener(
		'click',
		() => {
			if ( !state.selectedPoint || state.selectedPoint.pointIndex === 0 ) return;

			const path = glyph().paths[ state.selectedPoint.pathIndex ];
			const pointIndex = state.selectedPoint.pointIndex;
			const segment = path[ pointIndex ];

			if ( isCurveSegment( segment ) ) {
				path[ pointIndex ] = [ segment[ 2 ], segment[ 3 ] ];
				state.selectedPoint = { pathIndex: state.selectedPoint.pathIndex, pointIndex };
				render();
				return;
			}

			const start = segmentEnd( path[ pointIndex - 1 ] );
			const controlX = Math.round( ( start[ 0 ] + segment[ 0 ] ) / 2 );
			const controlY = Math.round( ( start[ 1 ] + segment[ 1 ] ) / 2 );

			path[ pointIndex ] = [ controlX, controlY, segment[ 0 ], segment[ 1 ] ];
			state.selectedPoint = { pathIndex: state.selectedPoint.pathIndex, pointIndex, control: true };
			render();
		}
	);


	/** Add an empty path to the active glyph. */
	document.querySelector( '#add-path' ).addEventListener(
		'click',
		() => {
			glyph().paths.push( [] );
			glyph().pathNames.push( '' );
			glyph().pathIndex = glyph().paths.length - 1;
			state.selectedPoint = null;
			render();
		}
	);


	/** Delete the active path when another path remains. */
	document.querySelector( '#delete-path' ).addEventListener(
		'click',
		() => {
			if ( glyph().paths.length <= 1 ) return;

			glyph().paths.splice( glyph().pathIndex, 1 );
			glyph().pathNames.splice( glyph().pathIndex, 1 );
			glyph().pathIndex = Math.max( 0, glyph().pathIndex - 1 );
			state.selectedPoint = null;
			render();
		}
	);


	/** Give the active path a short editor-only label that is excluded from exports. */
	document.querySelector( '#rename-path' ).addEventListener(
		'click',
		() => {
			const currentName = glyph().pathNames[ glyph().pathIndex ];
			const name = window.prompt( 'Path name (leave blank for the default):', currentName );

			if ( name === null ) return;

			glyph().pathNames[ glyph().pathIndex ] = name.trim();
			render();
		}
	);


	/** Move the selected path and its editor-only name together by one list position. */
	function moveSelectedPath( direction ) {
		const from = glyph().pathIndex;
		const to = from + direction;

		if ( to < 0 || to >= glyph().paths.length ) return;

		[ glyph().paths[ from ], glyph().paths[ to ] ] = [ glyph().paths[ to ], glyph().paths[ from ] ];
		[ glyph().pathNames[ from ], glyph().pathNames[ to ] ] = [ glyph().pathNames[ to ], glyph().pathNames[ from ] ];
		glyph().pathIndex = to;
		state.selectedPoint = null;
		render();
	}


	/** Move the active path earlier in the editor list. */
	document.querySelector( '#move-path-up' ).addEventListener( 'click', () => moveSelectedPath( -1 ) );


	/** Move the active path later in the editor list. */
	document.querySelector( '#move-path-down' ).addEventListener( 'click', () => moveSelectedPath( 1 ) );


	/** Mirror the active path horizontally and select the newly created copy. */
	document.querySelector( '#mirror-path' ).addEventListener(
		'click',
		() => {
			const path = glyph().paths[ glyph().pathIndex ];

			glyph().paths.push(
				path.map( segment => isCurveSegment( segment )
					? [ -segment[ 0 ], segment[ 1 ], -segment[ 2 ], segment[ 3 ] ]
					: [ -segment[ 0 ], segment[ 1 ] ]
				)
			);
			glyph().pathNames.push( '' );
			glyph().pathIndex = glyph().paths.length - 1;
			render();
		}
	);


	/** Set the active glyph's origin using one of the editor presets. */
	document.querySelectorAll( '[data-origin]' ).forEach(
		button => button.addEventListener(
			'click',
			() => {
				if ( button.dataset.origin === 'zero' ) {
					glyph().origin = { x: 0, y: 0 };
					render();
					return;
				}

				const points = glyph().paths.flatMap(
					path => path.flatMap( segment => isCurveSegment( segment )
						? [ [ segment[ 0 ], segment[ 1 ] ], [ segment[ 2 ], segment[ 3 ] ] ]
						: [ segment ]
					)
				);

				if ( !points.length ) return;

				const xs = points.map( point => point[ 0 ] );
				const ys = points.map( point => point[ 1 ] );

				glyph().origin.x = Math.round( ( Math.min( ...xs ) + Math.max( ...xs ) ) / 2 );
				glyph().origin.y = button.dataset.origin === 'top'
					? Math.min( ...ys )
					: button.dataset.origin === 'bottom'
						? Math.max( ...ys )
						: Math.round( ( Math.min( ...ys ) + Math.max( ...ys ) ) / 2 );
				render();
			}
		)
	);


	/** Copy the complete font-data module to the browser clipboard. */
	document.querySelector( '#copy-export' ).addEventListener(
		'click',
		async () => {
			await navigator.clipboard.writeText( fontModule() );
		}
	);


	/** Copy only the glyph array for projects that define their own font module. */
	copyGlyphArrayButton.addEventListener(
		'click',
		async () => {
			await navigator.clipboard.writeText( JSON.stringify( exportedGlyphs(), null, '\t' ) );
		}
	);


	/** Forget the locally stored editor project without touching the open one. */
	document.querySelector( '#clear-saved' ).addEventListener(
		'click',
		() => {
			localStorage.removeItem( STORAGE_KEY );
			saveStatus.textContent = 'Saved project cleared.';
		}
	);


	/** Import editable glyph data from the pasted source field. */
	document.querySelector( '#load-import' ).addEventListener(
		'click',
		() => {
			try {
				loadProject( JSON.parse( extractCollectionArray( importData.value ) ) );
				saveStatus.textContent = 'Glyph collection loaded and saved locally.';
				render();
			} catch ( error ) {
				saveStatus.textContent = `Could not load glyphs: ${error.message}`;
			}
		}
	);


	/** Add a named empty glyph to the switchable collection. */
	document.querySelector( '#add-glyph' ).addEventListener(
		'click',
		() => {
			const name = window.prompt( 'Glyph name or character:', 'B' );

			if ( name === null || !name.trim() ) return;

			state.glyphs.push( {
				name: name.trim(),
				paths: [ [] ],
				pathNames: [ '' ],
				pathIndex: 0,
				origin: { x: 0, y: 0 },
				advance: 3,
			} );
			state.glyphIndex = state.glyphs.length - 1;
			state.selectedPoint = null;
			render();
		}
	);


	/** Delete the active glyph while retaining one safe editable glyph. */
	document.querySelector( '#delete-glyph' ).addEventListener(
		'click',
		() => {
			if ( state.glyphs.length <= 1 ) return;

			state.glyphs.splice( state.glyphIndex, 1 );
			state.glyphIndex = Math.max( 0, state.glyphIndex - 1 );
			state.selectedPoint = null;
			render();
		}
	);


	/** Keep editor settings and glyph metadata in sync with their form controls. */
	gridZoom.addEventListener( 'input', () => {
		state.gridZoom = Number( gridZoom.value );
		render();
	} );
	gridWidth.addEventListener( 'input', () => {
		state.gridWidth = Number( gridWidth.value );
		render();
	} );
	gridHeight.addEventListener( 'input', () => {
		state.gridHeight = Number( gridHeight.value );
		render();
	} );
	assetName.addEventListener( 'input', () => {
		glyph().name = assetName.value;
		render();
	} );
	glyphAdvance.addEventListener( 'input', () => {
		glyph().advance = Number( glyphAdvance.value );
		render();
	} );
	previewScale.addEventListener( 'input', render );
	previewGlow.addEventListener( 'change', render );


	/** Apply the standard delete key to whichever point is currently selected. */
	document.addEventListener(
		'keydown',
		event => {
			const isDeleteKey = event.key === 'Delete' || event.key === 'Backspace';

			if ( !isDeleteKey || !state.selectedPoint ) return;

			event.preventDefault();
			document.querySelector( '#delete-point' ).click();
		}
	);

	try {
		const savedProject = JSON.parse( localStorage.getItem( STORAGE_KEY ) || 'null' );
		if ( Array.isArray( savedProject ) ) loadProject( savedProject );
		else if ( savedProject ) loadProject( savedProject.glyphs, savedProject.pathNames );
	} catch ( error ) {
		saveStatus.textContent = 'Saved project could not be loaded.';
	}
	render();
} )();
