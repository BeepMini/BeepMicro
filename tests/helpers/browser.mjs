import { engine, load } from './engine.mjs';

/** Record Canvas commands and saved state; deliberately do not simulate pixels. */
export function drawingContext() {
	const calls = [];
	const stack = [];
	const context = { calls, globalAlpha: 1, lineWidth: 1, shadowBlur: 0 };
	for ( const name of [ 'setTransform', 'clearRect', 'translate', 'rotate', 'scale', 'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'arc', 'fill', 'stroke', 'fillRect', 'drawImage', 'fillText', 'setLineDash' ] ) {
		/** Capture arguments and the state used by each submitted command. */
		context[ name ] = ( ...args ) => calls.push( { name, args, alpha: context.globalAlpha, width: context.lineWidth, colour: context.strokeStyle, fill: context.fillStyle, blur: context.shadowBlur, shadow: context.shadowColor } );
	}
	context.save = () => { stack.push( Object.fromEntries( Object.entries( context ).filter( ( [ , value ] ) => typeof value !== 'function' && !Array.isArray( value ) ) ) ); };
	context.restore = () => {
		if ( !stack.length ) throw new Error( 'Unbalanced canvas restore' );
		const state = stack.pop();
		for ( const key of Object.keys( context ) ) if ( typeof context[ key ] !== 'function' && !Array.isArray( context[ key ] ) ) delete context[ key ];
		Object.assign( context, state );
	};
	context.measureText = text => ( { width: String( text ).length * 8 } );
	context.createLinearGradient = ( ...args ) => {
		const stops = [];
		calls.push( { name: 'createLinearGradient', args, stops } );
		return { addColorStop: ( ...stop ) => stops.push( stop ) };
	};
	context.depth = () => stack.length;
	return context;
}

/** Provide removable event listeners for canvas and window lifecycle assertions. */
export function eventTarget() {
	const listeners = new Map();
	return {
		listeners,
		addEventListener( type, callback ) {
			if ( !listeners.has( type ) ) listeners.set( type, new Set() );
			listeners.get( type ).add( callback );
		},
		removeEventListener( type, callback ) { listeners.get( type )?.delete( callback ); },
		/** Snapshot listeners so removing one during dispatch is safe. */
		dispatch( type, event = {} ) {
			for ( const callback of [ ...listeners.get( type ) || [] ] ) callback( event );
		},
	};
}

/** Create a real renderer backed by recording canvases and deterministic browser services. */
export async function browser( modules = [] ) {
	const state = await engine( [ 'utilities', 'assets', 'renderer' ] );
	const canvases = [];
	const downloads = [];
	const revoked = [];
	const timers = new Map();
	let nextTimer = 0;
	Object.assign( state.context.window, eventTarget() );
	state.context.document = {
		body: { appendChild: child => { child.parentNode = true; } },
		createElement( tag ) {
			if ( tag === 'a' ) {
				const link = { click: () => downloads.push( { href: link.href, download: link.download } ) };
				return link;
			}
			const context = drawingContext();
			const canvas = { ...eventTarget(), width: 0, height: 0, style: {}, context,
				getContext: () => context,
				getBoundingClientRect: () => ( { left: 0, top: 0, width: 640, height: 360 } ),
				toBlob: callback => callback( { png: true } ),
			};
			canvases.push( canvas );
			return canvas;
		},
	};
	state.context.URL = { createObjectURL: () => 'blob:test', revokeObjectURL: url => revoked.push( url ) };
	state.context.setTimeout = callback => { timers.set( ++nextTimer, callback ); return nextTimer; };
	state.context.clearTimeout = id => timers.delete( id );
	state.bm.init();
	for ( const module of modules ) await load( state.context, `internal/${module}` );
	return { ...state, canvases, downloads, revoked, timers,
		/** Load an optional module after the fake browser services are installed. */
		async load( module ) { await load( state.context, `internal/${module}` ); },
	};
}

/** Select recorded commands by their Canvas API name. */
export function commands( context, name ) {
	return context.calls.filter( call => call.name === name );
}
