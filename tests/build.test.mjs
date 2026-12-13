/** Exercise the real builder CLI in temporary projects, without changing generated bundles. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, copyFile, cp, symlink, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import vm from 'node:vm';

const execute = promisify( execFile );

/** Copy only editable source and use installed build dependencies; cleanup even on failure. */
async function project( callback ) {
	const root = await mkdtemp( join( tmpdir(), 'beepmicro-build-test-' ) );
	try {
		await copyFile( new URL( '../build.mjs', import.meta.url ), join( root, 'build.mjs' ) );
		await cp( new URL( '../src', import.meta.url ), join( root, 'src' ), { recursive: true } );
		await symlink( fileURLToPath( new URL( '../node_modules', import.meta.url ) ), join( root, 'node_modules' ) );
		await callback( root, args => execute( process.execPath, [ 'build.mjs', ...args ], { cwd: root, timeout: 15000 } ) );
	} finally {
		await rm( root, { recursive: true, force: true } );
	}
}

test( 'custom builds resolve required dependencies and remain executable', async () => {
	await project( async ( root, build ) => {
		await build( [ 'collision', '--out', 'custom.js' ] );
		const context = vm.createContext( { window: {} } );
		vm.runInContext( await readFile( join( root, 'custom.js' ), 'utf8' ), context );
		assert.equal( typeof context.window.bm.Collision.lineCircle, 'function' );
		assert.equal( typeof context.window.bm.Util.clamp, 'function' );
		assert.equal( context.window.bm.Music, undefined );
		await assert.rejects( readFile( join( root, 'dist/beepmicro.js' ) ), { code: 'ENOENT' } );
	} );
} );

test( 'game detection includes used APIs and produces an executable jam bundle', async () => {
	await project( async ( root, build ) => {
		await writeFile( join( root, 'game.js' ), '/** Minimal game fixture checks module detection. */\nwindow.result = bm.Math.distance(0, 0, 3, 4);' );
		await build( [ '--game', 'game.js', '--out', 'game.min.js', '--jam' ] );
		const context = vm.createContext( { window: {} } );
		vm.runInContext( await readFile( join( root, 'game.min.js' ), 'utf8' ), context );
		assert.equal( context.window.result, 5 );
	} );
} );

test( 'builder rejects invalid arguments with useful errors', async () => {
	await project( async ( root, build ) => {
		await writeFile( join( root, 'game.js' ), '/** Empty game fixture. */' );
		for ( const [ args, message ] of [
			[ [ '--out' ], /followed by a file path/ ],
			[ [ '--game' ], /followed by a file path/ ],
			[ [ 'unknown', '--out', 'out.js' ], /Unknown module/ ],
			[ [ 'math' ], /require --out/ ],
			[ [ '--out', 'out.js' ], /requires one or more module names/ ],
			[ [ '--game', 'game.js' ], /require --out/ ],
			[ [ 'math', '--game', 'game.js', '--out', 'out.js' ], /either module names or --game/ ],
			[ [ '--debug', '--jam' ], /cannot be used with --jam/ ],
			[ [ '--jam' ], /only available with --game/ ],
		] ) await assert.rejects( build( args ), error => message.test( error.stderr ) );
	} );
} );
