/** Exercise canvas sizing, pointer conversion and fixed-step timing without drawing pixels. */
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { engine, plain } from './helpers/engine.mjs';

/** A minimal supplied canvas exposes sizing and coordinate conversion without rendering. */
function canvas() {
	return {
		width: 320, height: 180, style: {}, parentNode: {},
		addEventListener() {}, getContext: () => ( {} ),
		getBoundingClientRect: () => ( { left: 10, top: 20, width: 160, height: 90 } ),
	};
}

test( 'initialisation keeps logical dimensions independent of physical resolution', async () => {
	const { bm } = await engine();
	const supplied = canvas();
	assert.equal( bm.init( { canvas: supplied, resolution: 3 } ), supplied );
	assert.equal( supplied.width, 960 );
	assert.equal( supplied.height, 540 );
	assert.equal( bm.getWidth(), 320 );
	assert.equal( bm.getHeight(), 180 );
	assert.equal( supplied.style.touchAction, 'manipulation' );
	assert.deepEqual( plain( bm.pointerPosition( { clientX: 50, clientY: 42.5 } ) ), { x: 80, y: 45 } );
} );

test( 'pointer conversion reverses camera zoom and supports fixed screen coordinates', async () => {
	const { bm, context } = await engine();
	bm.init( { canvas: canvas() } );
	vm.runInContext( 'bm.CONFIG[CONFIG_ZOOM] = 2;', context );
	const pointer = { clientX: 50, clientY: 42.5 };
	assert.deepEqual( plain( bm.pointerPosition( pointer ) ), { x: 120, y: 67.5 } );
	assert.deepEqual( plain( bm.pointerPosition( pointer, true ) ), { x: 80, y: 45 } );
	bm.init( { canvas: canvas(), width: 100, height: 50, resolution: 'invalid' } );
	assert.equal( bm.Core.resolution, 1 );
	assert.equal( bm.getWidth(), 100 );
} );

test( 'new canvases use configured defaults and attach to the requested parent', async () => {
	const { bm, context } = await engine();
	const created = canvas();
	created.parentNode = null;
	let appended;
	const container = { appendChild: child => { appended = child; } };
	context.document = { createElement: () => created, body: container };
	bm.init();
	assert.equal( appended, created );
	assert.equal( bm.getWidth(), 640 );
	assert.equal( bm.getHeight(), 360 );
	assert.equal( created.width, 1280 );
} );

test( 'fixed updates accumulate short frames, cap catch-up and render once per refresh', async () => {
	const { bm, context, refresh } = await engine();
	const updates = [];
	let renders = 0;
	let presents = 0;
	bm.Draw = { present: () => presents++ };
	vm.runInContext( 'bm.CONFIG[CONFIG_UPDATE_RATE] = 100; bm.CONFIG[CONFIG_MAX_UPDATES_PER_FRAME] = 3;', context );
	bm.frame( dt => updates.push( dt ), () => renders++ );
	refresh( 5 );
	assert.equal( updates.length, 0 );
	assert.equal( bm.Core.interpolation, .5 );
	refresh( 15 );
	assert.deepEqual( updates, [ .01 ] );
	refresh( 10000 );
	assert.equal( updates.length, 4 );
	assert.equal( bm.Core.renderDeltaTime, .1 );
	assert.ok( bm.Core.interpolation >= 0 && bm.Core.interpolation < 1 );
	assert.equal( renders, 3 );
	assert.equal( presents, 3 );
	bm.stop();
	refresh( 10010 );
	assert.equal( renders, 3 );
} );

test( 'double-tap fallback prevents only rapid follow-up taps', async () => {
	const { bm, context } = await engine();
	const supplied = canvas();
	let touch;
	let now = 1000;
	context.Date = { now: () => now };
	supplied.addEventListener = ( type, callback ) => { touch = callback; };
	bm.init( { canvas: supplied } );
	let prevented = 0;
	const event = { preventDefault: () => prevented++ };
	touch( event );
	now += 200;
	touch( event );
	now += 301;
	touch( event );
	assert.equal( prevented, 1 );
} );
