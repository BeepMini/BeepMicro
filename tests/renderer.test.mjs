/** Verify drawing commands, culling and animation state without visual snapshots. */
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { browser, commands } from './helpers/browser.mjs';
import { plain } from './helpers/engine.mjs';

/** Return the lazily allocated vector-layer context. */
function layer( state ) { return state.canvases[ 1 ].context; }

test( 'renderer skips presentation before drawing and reuses/resizes the vector layer', async () => {
	const state = await browser();
	state.bm.Draw.present();
	assert.equal( commands( state.bm.Core.ctx, 'drawImage' ).length, 0 );
	state.bm.Draw.clear( '#123' );
	const context = layer( state );
	state.bm.Draw.clear();
	assert.equal( state.canvases.length, 2 );
	state.bm.Core.canvas.width = 800;
	state.bm.Core.resolution = 1;
	state.bm.Draw.line( 0, 0, 20, 20 );
	assert.equal( state.canvases[ 1 ].width, 800 );
	assert.equal( context.depth(), 0 );
} );

test( 'primitives submit correct paths and honour disabled outlines', async () => {
	const state = await browser();
	const { bm } = state;
	bm.Draw.line( 1, 2, 3, 4, { glow: false, color: 'red', width: 4 } );
	const context = layer( state );
	assert.deepEqual( commands( context, 'moveTo' )[ 0 ].args, [ 1, 2 ] );
	assert.deepEqual( commands( context, 'lineTo' )[ 0 ].args, [ 3, 4 ] );
	assert.equal( commands( context, 'stroke' )[ 0 ].colour, 'red' );
	assert.equal( commands( context, 'stroke' )[ 0 ].width, 4 );
	bm.Draw.curve( 1, 2, 3, 4, 5, 6, { stroke: false } );
	assert.deepEqual( commands( context, 'quadraticCurveTo' )[ 0 ].args, [ 3, 4, 5, 6 ] );
	bm.Draw.circle( 10, 20, 3, { fill: 'blue', stroke: false } );
	assert.equal( commands( context, 'fill' ).length, 1 );
	assert.equal( commands( context, 'stroke' ).length, 1 );
	assert.equal( context.depth(), 0 );
} );

test( 'culling rejects distant primitives but keeps crossing lines and thick edge strokes', async () => {
	const state = await browser();
	const { bm } = state;
	bm.Draw.clear();
	const context = layer( state );
	bm.Draw.line( -1000, -1000, -900, -900 );
	bm.Draw.curve( 1000, 1000, 1100, 1200, 1200, 1000 );
	bm.Draw.circle( 1000, 1000, 10 );
	bm.Draw.asset( bm.asset( [ [ [ 0, 0 ] ] ] ), 1000, 1000 );
	assert.equal( commands( context, 'beginPath' ).length, 0 );
	bm.Draw.line( -1000, 100, 1000, 100, { glow: false } );
	bm.Draw.line( -40, 10, -40, 20, { width: 20, glow: false } );
	assert.equal( commands( context, 'stroke' ).length, 2 );
	// Hand-authored assets without a radius deliberately bypass asset culling.
	bm.Draw.asset( { paths: [], originX: 0, originY: 0 }, 1000, 1000 );
	assert.equal( context.depth(), 0 );
} );

test( 'asset paths support dots, empty paths, curves and closed or forced fills', async () => {
	const state = await browser();
	const { bm } = state;
	const asset = bm.asset( [ [], [ [ 0, 0 ] ], [ [ 0, 0 ], [ 2, 4, 4, 0 ] ], [ [ 0, 0 ], [ 1, 2 ], [ 0, 0 ] ] ] );
	bm.Draw.asset( asset, 10, 20, { scale: -2, angle: .5, width: 4, fill: 'blue', colour: 'red', glow: false } );
	const context = layer( state );
	assert.equal( commands( context, 'fill' ).length, 2 );
	assert.equal( commands( context, 'fill' )[ 0 ].fill, 'red' );
	assert.equal( commands( context, 'stroke' )[ 0 ].width, 2 );
	assert.deepEqual( commands( context, 'scale' )[ 0 ].args, [ -2, -2 ] );
	const before = commands( context, 'stroke' ).length;
	bm.Draw.asset( asset, 10, 20, { stroke: false, fill: 'green', forceFill: true } );
	assert.equal( commands( context, 'stroke' ).length, before );
	assert.equal( commands( context, 'fill' ).length, 4 );
} );

test( 'camera zoom affects geometry while UI and screen-pixel stroke width stay independent', async () => {
	const state = await browser();
	vm.runInContext( 'bm.CONFIG[CONFIG_ZOOM] = 2;', state.context );
	state.bm.Draw.clear();
	state.bm.Draw.line( 300, 170, 320, 180, { width: 4, glow: false } );
	state.bm.Draw.line( 300, 170, 320, 180, { width: 4, glow: false, screen: true } );
	const strokes = commands( layer( state ), 'stroke' );
	assert.deepEqual( strokes.map( call => call.width ), [ 2, 4 ] );
	assert.deepEqual( commands( layer( state ), 'setTransform' ).at( -1 ).args, [ 2, 0, 0, 2, 0, 0 ] );
} );

test( 'alpha and glow normalise varied values and combine global and per-call alpha', async () => {
	const state = await browser();
	const { bm } = state;
	bm.Draw.clear();
	for ( const [ value, expected ] of [ [ '0.5', .5 ], [ -1, 0 ], [ 2, 1 ], [ null, 0 ], [ false, 0 ], [ undefined, 0 ], [ 'bad', 0 ], [ NaN, 0 ] ] ) {
		bm.setAlpha( value );
		bm.Draw.line( 0, 0, 1, 1, { glow: false, alpha: .5 } );
		assert.equal( commands( layer( state ), 'stroke' ).at( -1 ).alpha, expected * .5 );
	}
	bm.setAlpha( 1 );
	for ( const value of [ 'bad', null, false, -2, NaN ] ) {
		bm.setGlow( value );
		const count = commands( layer( state ), 'stroke' ).length;
		bm.Draw.line( 0, 0, 1, 1 );
		assert.equal( commands( layer( state ), 'stroke' ).length - count, 1 );
	}
	bm.setGlow( 2 );
	bm.Draw.line( 0, 0, 1, 1, { glow: 'pink' } );
	assert.equal( commands( layer( state ), 'stroke' ).at( -2 ).shadow, 'pink' );
} );

test( 'transitions and pulses reach their endpoints using display time', async () => {
	const state = await browser();
	const { bm } = state;
	bm.Draw.clear();
	bm.setAlpha( 0 );
	bm.setAlpha( 1, 1 );
	bm.setGlow( 0 );
	bm.setGlow( 2, 1 );
	bm.Core.renderDeltaTime = .5;
	bm.Draw.present();
	bm.Draw.line( 0, 0, 1, 1 );
	assert.equal( commands( layer( state ), 'stroke' ).at( -1 ).alpha, .5 );
	bm.Draw.present();
	bm.Draw.line( 0, 0, 1, 1 );
	assert.equal( commands( layer( state ), 'stroke' ).at( -1 ).alpha, 1 );
	bm.pulseGlow( 4, 1 );
	bm.Draw.present();
	let count = commands( layer( state ), 'stroke' ).length;
	bm.Draw.line( 0, 0, 1, 1 );
	assert.equal( commands( layer( state ), 'stroke' ).length - count, 5 );
	bm.Draw.present();
	count = commands( layer( state ), 'stroke' ).length;
	bm.Draw.line( 0, 0, 1, 1 );
	assert.equal( commands( layer( state ), 'stroke' ).length - count, 2 );
	bm.pulseGlow( 0, 0 );
	bm.shake();
	bm.shake( 2, .1 );
	bm.Draw.present();
	bm.Draw.present();
	assert.deepEqual( commands( bm.Core.ctx, 'translate' ).at( -1 ).args, [ 0, 0 ] );
	assert.equal( bm.Core.ctx.depth(), 0 );
} );

test( 'line presets scale dash lengths and restore state after drawing', async () => {
	const state = await browser( [ 'line-styles' ] );
	const { bm } = state;
	bm.Draw.line( 0, 0, 10, 10, { style: 'dashed', width: 3 } );
	const context = layer( state );
	assert.deepEqual( plain( commands( context, 'setLineDash' )[ 0 ].args ), [ [ 16, 11 ] ] );
	bm.Draw.asset( bm.asset( [ [ [ 0, 0 ], [ 2, 2 ] ] ] ), 10, 10, { scale: 2, style: 'dotted' } );
	assert.deepEqual( plain( commands( context, 'setLineDash' )[ 1 ].args ), [ [ .005, 2.25 ] ] );
	bm.Draw.circle( 1, 1, 1, { style: 'unknown' } );
	bm.Draw.curve( 1, 1, 2, 2, 3, 3 );
	assert.equal( commands( context, 'setLineDash' ).length, 2 );
	assert.equal( context.depth(), 0 );
} );

test( 'dash presets account for camera zoom, fixed UI, negative scale and narrow widths', async () => {
	const state = await browser( [ 'line-styles' ] );
	const { bm } = state;
	vm.runInContext( 'bm.CONFIG[CONFIG_ZOOM] = 2;', state.context );
	bm.Draw.clear();
	bm.Draw.line( 300, 170, 320, 180, { style: 'dashed' } );
	bm.Draw.line( 10, 10, 20, 20, { style: 'dashed', screen: true } );
	bm.Draw.asset( bm.asset( [ [ [ 0, 0 ], [ 2, 2 ] ] ] ), 320, 180, { style: 'dashed', scale: -2 } );
	bm.Draw.circle( 320, 180, 1, { style: 'dotted', width: 0 } );
	const patterns = commands( layer( state ), 'setLineDash' ).map( call => plain( call.args[ 0 ] ) );
	assert.deepEqual( patterns[ 0 ], [ 4, 2.75 ] );
	assert.deepEqual( patterns[ 1 ], [ 8, 5.5 ] );
	assert.deepEqual( patterns[ 2 ], [ 2, 1.375 ] );
	assert.ok( patterns[ 3 ].every( value => Number.isFinite( value ) && value > 0 ) );
	assert.equal( layer( state ).depth(), 0 );
} );
