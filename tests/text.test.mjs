/** Check text conversion, measurement and layout through both backends. */
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { browser, commands } from './helpers/browser.mjs';

/** A tiny proportional font makes layout expectations independent of built-in glyph data. */
function font( bm ) {
	return bm.Font.create( [
		{ name: 'A', paths: [ [ [ 0, 0 ], [ 2, 4 ] ] ], advance: 3 },
		{ name: 'I', paths: [ [ [ 0, 0 ], [ 0, 4 ] ] ], advance: 1 },
	], 2, 6, true );
}

test( 'vector text measures multiline strings, missing glyphs, tracking and empty lines', async () => {
	const { bm } = await browser( [ 'font', 'vector-text' ] );
	const face = font( bm );
	assert.equal( bm.Draw.vectorTextWidth( face, 'ai\nA', { scale: 2, width: 1 } ), 10 );
	assert.equal( bm.Draw.vectorTextWidth( face, '', { scale: 1 } ), 0 );
	assert.equal( bm.Draw.vectorTextWidth( face, '?', { scale: 1, width: 0 } ), 2 );
	assert.equal( bm.Draw.vectorTextWidth( face, 'A', { size: 8, width: 0 } ), 6 );
	const calls = [];
	bm.Draw.asset = ( ...args ) => calls.push( args );
	assert.equal( bm.Draw.vectorText( face, 'ai\nA', 20, 30, { scale: 2, width: 1, align: 'center' } ), 10 );
	assert.deepEqual( calls.map( args => args.slice( 1, 3 ) ), [ [ 15.5, 30 ], [ 22.5, 30 ], [ 17, 42 ] ] );
	calls.length = 0;
	bm.Draw.vectorText( face, '?A', 20, 30, { align: 'right', width: 0 } );
	assert.deepEqual( calls[ 0 ].slice( 1, 3 ), [ 17, 30 ] );
	assert.equal( bm.Draw.vectorText( face, '', 0, 0 ), 0 );
} );

test( 'canvas text measures widest line, returns widths and applies line height and colour aliases', async () => {
	const state = await browser( [ 'canvas-text' ] );
	const { bm } = state;
	assert.equal( bm.Draw.canvasTextWidth( '20px serif', 'A\nABC' ), 24 );
	assert.equal( bm.Draw.canvasTextWidth( 'serif', '' ), 0 );
	assert.equal( bm.Draw.canvasText( '20px serif', 'A\nB', 10, 20, { glow: false, color: 'red' } ), 8 );
	const context = state.canvases[ 1 ].context;
	assert.deepEqual( commands( context, 'fillText' ).map( call => call.args ), [ [ 'A', 10, 20 ], [ 'B', 10, 44 ] ] );
	assert.equal( commands( context, 'fillText' )[ 0 ].fill, 'red' );
	bm.Draw.canvasText( 'serif', 123, 0, 0, { stroke: false, glow: false } );
	bm.Draw.canvasText( 'serif', 'A\nB', 0, 0, { lineHeight: 7, stroke: 'green', glow: false } );
	assert.deepEqual( commands( context, 'fillText' ).at( -1 ).args, [ 'B', 0, 7 ] );
	assert.equal( context.depth(), 0 );
} );

test( 'generic text converts varied values consistently and selects configured or explicit fonts', async () => {
	const state = await browser( [ 'font', 'vector-text', 'canvas-text', 'text' ] );
	const { bm } = state;
	bm.Font.default = font( bm );
	for ( const backend of [ 'vector', 'canvas' ] ) {
		vm.runInContext( `bm.CONFIG[CONFIG_TEXT_RENDERER] = '${backend}';`, state.context );
		for ( const value of [ 123, 0, true, false, null, undefined, NaN, Infinity, [], [ 'A' ], {}, 'a\nI' ] ) {
			const options = { size: 8, glow: false };
			assert.equal( bm.Draw.textWidth( value, options ), bm.Draw.textWidth( String( value ), options ) );
			assert.equal( bm.Draw.text( value, 100, 100, options ), bm.Draw.textWidth( value, options ) );
		}
		const override = backend === 'canvas' ? '12px serif' : font( bm );
		assert.ok( Number.isFinite( bm.Draw.text( 'A', 10, 10, { font: override } ) ) );
	}
} );

test( 'custom vector fonts retain lowercase and use default scale and tracking', async () => {
	const { bm } = await browser( [ 'font', 'vector-text' ] );
	const face = bm.Font.create( { a: bm.asset( [ [ [ 0, 0 ], [ 2, 4 ] ] ] ) } );
	const calls = [];
	bm.Draw.asset = ( ...args ) => calls.push( args );
	assert.equal( bm.Draw.vectorTextWidth( face, 'a' ), 13.5 );
	assert.equal( bm.Draw.vectorText( face, 'aA', 0, 0 ), 14 );
	assert.equal( calls.length, 1 );
	assert.equal( calls[ 0 ][ 0 ], face.glyphs.a );
} );
