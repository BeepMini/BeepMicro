/** Exercise menu selection and pointer hit testing without a browser or visual assertions. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { engine } from './helpers/engine.mjs';

/** Supply controllable input and one pointer listener for a nonvisual menu test. */
async function menuEngine() {
	const state = await engine( [ 'menu' ] );
	const actions = new Set();
	let pointer;
	state.bm.Input = { pressed: action => actions.has( action ) };
	state.bm.Core.canvas = { addEventListener: ( type, callback ) => { pointer = callback; } };
	state.bm.pointerPosition = event => event;
	return { ...state, actions, tap: event => pointer( { preventDefault() {}, ...event } ) };
}

test( 'menus wrap selection, run chosen callbacks and keep independent state', async () => {
	const { bm, actions } = await menuEngine();
	const calls = [];
	const menu = bm.Menu.create( [ 'TITLE', { label: 'PLAY', select: ( item, index ) => calls.push( [ item.label, index ] ) } ] );
	const other = bm.Menu.create( [ 'OTHER' ], { touch: false } );
	actions.add( 'up' );
	menu.update();
	assert.equal( menu.selected(), 1 );
	actions.clear();
	actions.add( 'select' );
	menu.update();
	assert.deepEqual( calls, [ [ 'PLAY', 1 ] ] );
	menu.setSelected( -2 );
	assert.equal( menu.selected(), 0 );
	actions.clear();
	actions.add( 'down' );
	menu.update();
	assert.equal( menu.selected(), 1 );
	assert.equal( other.selected(), 0 );
	const empty = bm.Menu.create( [] );
	empty.setSelected( 3 );
	empty.update();
	assert.equal( empty.selected(), 0 );
} );

test( 'menu taps are bounded, deferred until update, and discarded when disabled', async () => {
	const { bm, tap } = await menuEngine();
	let chosen = 0;
	const menu = bm.Menu.create( [ 'TITLE', { label: 'PLAY', select: () => chosen++ } ] );
	for ( const event of [ { x: 0, y: 268 }, { x: 320, y: 200 }, { x: 320, y: 400 } ] ) tap( event );
	menu.update();
	assert.equal( chosen, 0 );
	tap( { x: 320, y: 268 } );
	assert.equal( chosen, 0 );
	assert.equal( menu.selected(), 1 );
	menu.update();
	menu.update();
	assert.equal( chosen, 1 );
	tap( { x: 320, y: 268 } );
	menu.disableTouch();
	menu.update();
	tap( { x: 320, y: 268 } );
	menu.update();
	assert.equal( chosen, 1 );
	menu.enableTouch();
	tap( { x: 320, y: 268 } );
	menu.update();
	assert.equal( chosen, 2 );
} );

test( 'menu rendering places markers beside measured labels and supports hidden markers', async () => {
	const { bm } = await menuEngine();
	const draws = [];
	bm.Draw = { text: ( ...args ) => draws.push( args ), textWidth: text => text.length * 8 };
	const menu = bm.Menu.create( [ 'PLAY', 'EXIT' ], { x: 100, y: 50, size: 20, lineHeight: 30 } );
	menu.render();
	assert.deepEqual( draws.map( args => args.slice( 0, 3 ) ), [ [ 'PLAY', 100, 50 ], [ '>', 77, 50 ], [ 'EXIT', 100, 80 ] ] );
	assert.equal( draws[ 0 ][ 3 ].colour, '#ffffff' );
	assert.equal( draws[ 2 ][ 3 ].colour, '#77e8ff' );
	draws.length = 0;
	bm.Menu.create( [ 'PLAY' ], { marker: '', screen: false } ).render();
	assert.equal( draws.length, 1 );
	assert.equal( draws[ 0 ][ 3 ].screen, false );
} );
