/** Check bitmap reuse and safe fallbacks through recorded Canvas operations. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { browser, commands } from './helpers/browser.mjs';

test( 'cache reuses static appearances while position, angle and alpha remain live', async () => {
	const state = await browser( [ 'debug', 'asset-cache' ] );
	const { bm } = state;
	const asset = bm.asset( [ [ [ 0, 0 ], [ 10, 0 ], [ 0, 0 ] ] ] );
	bm.Draw.clear();
	bm.Draw.asset( asset, 10, 20, { cache: true, fill: 'blue' } );
	assert.equal( bm.Debug.cacheCount(), 1 );
	const count = state.canvases.length;
	bm.Draw.asset( asset, 30, 40, { cache: true, fill: 'blue', scale: 2, angle: 1, alpha: .5 } );
	assert.equal( state.canvases.length, count );
	assert.equal( bm.Debug.cacheCount(), 1 );
	const images = commands( state.canvases[ 1 ].context, 'drawImage' );
	assert.equal( images.at( -1 ).alpha, .5 );
	assert.equal( images[ 0 ].args[ 0 ], images[ 3 ].args[ 0 ] );
	bm.Draw.asset( asset, 10, 20, { cache: true, fill: 'red' } );
	bm.Draw.asset( asset, 10, 20, { cache: true, fill: 'red', width: 3 } );
	bm.Core.resolution = 1;
	bm.Draw.asset( asset, 10, 20, { cache: true, fill: 'red', width: 3 } );
	assert.equal( bm.Debug.cacheCount(), 4 );
} );

test( 'cache culls invisible assets and falls back for gradients, patterns and invalid widths', async () => {
	const state = await browser( [ 'debug', 'asset-cache' ] );
	const { bm } = state;
	const asset = bm.asset( [ [ [ 0, 0 ], [ 1, 1 ] ] ] );
	bm.Draw.clear();
	bm.Draw.asset( asset, 10000, 10000, { cache: true } );
	assert.equal( bm.Debug.cacheCount(), 0 );
	for ( const options of [ {}, { cache: true, style: 'dashed' }, { cache: true, colour: {} }, { cache: true, fill: {} }, { cache: true, width: NaN }, { cache: true, width: Infinity } ] ) {
		bm.Draw.asset( asset, 10, 10, options );
	}
	assert.equal( bm.Debug.cacheCount(), 0 );
	assert.ok( commands( state.canvases[ 1 ].context, 'stroke' ).length > 0 );
} );

test( 'cache handles empty paths, dots, curves, fill-only and forced open fills', async () => {
	const state = await browser( [ 'debug', 'asset-cache' ] );
	const { bm } = state;
	const asset = bm.asset( [ [], [ [ 1, 1 ] ], [ [ 0, 0 ], [ 2, 4, 4, 0 ] ] ], 1, 1 );
	bm.Draw.clear();
	bm.Draw.asset( asset, 10, 20, { cache: true, fill: 'blue', forceFill: true } );
	assert.equal( bm.Debug.cacheCount(), 1 );
	assert.equal( commands( state.canvases[ 2 ].context, 'fill' ).length, 1 );
	assert.equal( commands( state.canvases[ 3 ].context, 'arc' ).length, 1 );
	bm.Draw.asset( asset, 10, 20, { cache: true, fill: 'blue', stroke: false } );
	bm.Draw.asset( bm.asset( [] ), 10, 20, { cache: true } );
	assert.equal( bm.Debug.cacheCount(), 3 );
	for ( const canvas of state.canvases ) assert.equal( canvas.context.depth(), 0 );
} );
