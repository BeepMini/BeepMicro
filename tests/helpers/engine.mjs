import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

/** Load original browser scripts with filenames so Node attributes coverage correctly. */
export async function load( context, relative ) {
	const url = new URL( `../../src/${relative}.js`, import.meta.url );
	vm.runInContext( await readFile( url, 'utf8' ), context, { filename: fileURLToPath( url ) } );
}

/** Create an isolated engine with controllable events, storage, clock and frames. */
export async function engine( modules = [] ) {
	const listeners = new Map();
	const frames = new Map();
	const storage = new Map();
	let nextFrame = 0;
	const context = vm.createContext( {
		window: { addEventListener( type, callback ) {
			if ( !listeners.has( type ) ) listeners.set( type, [] );
			listeners.get( type ).push( callback );
		} },
		navigator: {}, performance: { now: () => 0 },
		requestAnimationFrame: callback => { frames.set( ++nextFrame, callback ); return nextFrame; },
		cancelAnimationFrame: id => frames.delete( id ),
		localStorage: {
			getItem: key => storage.get( key ) ?? null,
			setItem: ( key, value ) => storage.set( key, value ),
			removeItem: key => storage.delete( key ),
		},
	} );
	await load( context, 'config' );
	await load( context, 'core' );
	for ( const name of modules ) await load( context, `internal/${name}` );
	return {
		bm: context.window.bm, context, storage,
		/** Dispatch a synthetic browser event without requiring a DOM. */
		emit( type, event = {} ) {
			for ( const callback of listeners.get( type ) || [] ) callback( event );
		},
		/** Deliver exactly one display refresh at the supplied timestamp. */
		refresh( now ) {
			const pending = [ ...frames.values() ];
			frames.clear();
			pending.forEach( callback => callback( now ) );
		},
	};
}

/** Initialise every source module, keeping unexercised modules in the coverage denominator. */
export async function allModules() {
	const state = await engine( [ 'utilities', 'assets', 'font', 'font-data', 'renderer', 'particles', 'highscores' ] );
	const loaded = new Set( [ 'utilities', 'assets', 'font', 'font-data', 'renderer', 'particles', 'highscores' ] );
	for ( const file of await readdir( new URL( '../../src/internal/', import.meta.url ) ) ) {
		const name = file.replace( /\.js$/, '' );
		if ( !loaded.has( name ) ) await load( state.context, `internal/${name}` );
	}
	return state;
}

/** Convert VM objects to ordinary data for strict comparisons across realms. */
export function plain( value ) {
	return JSON.parse( JSON.stringify( value ) );
}
