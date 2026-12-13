import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, copyFile, symlink, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import vm from 'node:vm';
import test from 'node:test';
import { load } from './helpers/engine.mjs';

/** Create a browser-like engine with a manually controlled animation queue. */
async function createEngine() {
	const callbacks = new Map();
	let nextId = 0;
	const context = vm.createContext( {
		window: {}, performance: { now: () => 0 },
		requestAnimationFrame: callback => { callbacks.set( ++nextId, callback ); return nextId; },
		cancelAnimationFrame: id => callbacks.delete( id ),
	} );
	await load( context, 'core' );
	vm.runInContext( 'var CONFIG_UPDATE_RATE = 0; var CONFIG_MAX_UPDATES_PER_FRAME = 1;', context );
	context.window.bm.CONFIG = [ 60, 5 ];
	return { bm: context.window.bm, context, callbacks };
}

/** Deliver the callbacks waiting for one display refresh. */
function refresh( callbacks, now ) {
	const pending = [ ...callbacks.values() ];
	callbacks.clear();
	pending.forEach( callback => callback( now ) );
}

test( 'repeated starts and stop/start retain one animation loop', async () => {
	const { bm, callbacks } = await createEngine();
	bm.frame();
	bm.frame();
	assert.equal( callbacks.size, 1 );
	bm.stop();
	assert.equal( callbacks.size, 0 );
	bm.frame();
	refresh( callbacks, 17 );
	assert.equal( callbacks.size, 1 );
} );

test( 'restarting or stopping inside an update ends the old callback', async () => {
	const { bm, callbacks } = await createEngine();
	let oldRenders = 0;
	bm.frame( () => bm.frame(), () => oldRenders++ );
	refresh( callbacks, 50 );
	assert.equal( oldRenders, 0 );
	assert.equal( callbacks.size, 1 );
	bm.frame( () => bm.stop(), () => oldRenders++ );
	refresh( callbacks, 50 );
	assert.equal( oldRenders, 0 );
	assert.equal( callbacks.size, 0 );
} );

test( 'loading returns ten scores while storage and larger additions retain all entries', async () => {
	const { bm, context } = await createEngine();
	const storage = new Map();
	context.localStorage = {
		getItem: key => storage.get( key ) ?? null,
		setItem: ( key, value ) => storage.set( key, value ),
	};
	await load( context, 'internal/highscores' );
	for ( const options of [ {}, { time: true, order: 'asc' } ] ) {
		const entries = Array.from( { length: 15 }, ( _, index ) => ( { name: `P${index}`, score: index + .25 } ) );
		bm.Highscores.save( 'large', entries, 20, options );
		const saved = storage.get( 'beepmicro-highscores:large' );
		assert.equal( bm.Highscores.load( 'large', options ).length, 10 );
		// Reading the top ten must leave every stored row intact.
		assert.equal( storage.get( 'beepmicro-highscores:large' ), saved );
		assert.equal( bm.Highscores.add( 'large', 'NEW', 99, 20, options ).length, 16 );
		assert.equal( bm.Highscores.load( 'large', options ).length, 10 );
		assert.equal( JSON.parse( storage.get( 'beepmicro-highscores:large' ) ).length, 16 );
	}
} );

test( 'custom watch rebuilds preserve --out and leave dist untouched', async () => {
	// Run a copied builder in a temporary project so verification cannot alter dist.
	const root = await mkdtemp( join( tmpdir(), 'beepmicro-watch-' ) );
	let child;
	try {
		await mkdir( join( root, 'src' ) );
		await copyFile( new URL( '../build.mjs', import.meta.url ), join( root, 'build.mjs' ) );
		await symlink( new URL( '../node_modules', import.meta.url ).pathname, join( root, 'node_modules' ) );
		for ( const name of [ 'config', 'core' ] ) {
			await copyFile( new URL( `../src/${name}.js`, import.meta.url ), join( root, 'src', `${name}.js` ) );
		}
		child = spawn( process.execPath, [ 'build.mjs', 'core', '--out', 'custom.js', '--watch' ], { cwd: root } );
		let output = '';
		child.stdout.on( 'data', data => { output += data; } );
		/** Wait for a build milestone, failing promptly if the watcher exits. */
		async function waitFor( predicate ) {
			const deadline = Date.now() + 10000;
			while ( !predicate() ) {
				assert.equal( child.exitCode, null, output );
				assert.ok( Date.now() < deadline, output );
				await new Promise( resolve => setTimeout( resolve, 50 ) );
			}
		}
		await waitFor( () => output.includes( 'Watching' ) );
		const config = join( root, 'src/config.js' );
		await writeFile( config, `${await readFile( config, 'utf8' )}\nwindow.watchRegression = true;\n` );
		await waitFor( () => output.split( 'Built custom library bundle' ).length === 3 );
		assert.match( await readFile( join( root, 'custom.js' ), 'utf8' ), /watchRegression/ );
		await assert.rejects( readFile( join( root, 'dist/beepmicro.js' ) ), { code: 'ENOENT' } );
	} finally {
		if ( child && child.exitCode === null ) {
			child.kill();
			await once( child, 'exit' );
		}
		await rm( root, { recursive: true, force: true } );
	}
} );
