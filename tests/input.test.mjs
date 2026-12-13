/** Exercise real input handlers using synthetic keyboard events and controllable gamepads. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { engine } from './helpers/engine.mjs';

/** Build a keyboard event that records whether scrolling was prevented. */
function key( code ) {
	return { code, prevented: false, preventDefault() { this.prevented = true; } };
}

test( 'keyboard presses last one frame while holds survive repeat events', async () => {
	const { bm, emit } = await engine( [ 'input' ] );
	const event = key( 'ArrowLeft' );
	emit( 'keydown', event );
	assert.equal( event.prevented, true );
	assert.equal( bm.Input.held( 'left' ), true );
	assert.equal( bm.Input.pressed( 'left' ), true );
	bm.Input.endFrame();
	emit( 'keydown', event );
	assert.equal( bm.Input.pressed( 'left' ), false );
	assert.equal( bm.Input.held( 'left' ), true );
	emit( 'keyup', event );
	assert.equal( bm.Input.held( 'left' ), false );
	emit( 'keydown', event );
	assert.equal( bm.Input.pressed( 'left' ), true );
	emit( 'blur' );
	assert.equal( bm.Input.held( 'left' ), false );
	assert.equal( bm.Input.pressed( 'left' ), false );
	assert.equal( bm.Input.pressed( 'unknown' ), false );
	const unbound = key( 'KeyQ' );
	emit( 'keydown', unbound );
	assert.equal( unbound.prevented, false );
} );

test( 'rebinding keyboard actions replaces defaults and supports multiple keys', async () => {
	const { bm, emit } = await engine( [ 'input' ] );
	bm.Input.bind( 'left', 'KeyQ' );
	emit( 'keydown', key( 'ArrowLeft' ) );
	assert.equal( bm.Input.held( 'left' ), false );
	emit( 'keydown', key( 'KeyQ' ) );
	assert.equal( bm.Input.held( 'left' ), true );
	bm.Input.bind( 'custom', [ 'KeyZ', 'KeyY' ] );
	emit( 'keydown', key( 'KeyY' ) );
	assert.equal( bm.Input.pressed( 'custom' ), true );
	bm.Input.clear();
	assert.equal( bm.Input.held( 'custom' ), false );
} );

test( 'gamepads respect dead zones, edge presses, disconnection and keyboard rebinding', async () => {
	const { bm, context } = await engine( [ 'input' ] );
	const pad = { connected: true, buttons: [], axes: [ -.44, 0 ] };
	context.navigator.getGamepads = () => [ null, { connected: false }, pad ];
	assert.equal( bm.Input.held( 'left' ), false );
	pad.axes[ 0 ] = -.45;
	assert.equal( bm.Input.pressed( 'left' ), true );
	bm.Input.endFrame();
	assert.equal( bm.Input.pressed( 'left' ), false );
	assert.equal( bm.Input.held( 'left' ), true );
	pad.axes[ 0 ] = 0;
	bm.Input.endFrame();
	pad.axes[ 0 ] = .45;
	assert.equal( bm.Input.pressed( 'right' ), true );
	bm.Input.bind( 'fire', 'KeyF' );
	pad.buttons[ 0 ] = { pressed: true };
	assert.equal( bm.Input.held( 'fire' ), true );
	bm.Input.bindGamepad( 'special', { buttons: [ 3 ] } );
	pad.buttons[ 3 ] = { pressed: true };
	assert.equal( bm.Input.held( 'special' ), true );
	bm.Input.bindGamepad( 'tilt', { axis: { index: 3, direction: 1 } } );
	assert.equal( bm.Input.held( 'tilt' ), false );
	pad.axes[ 3 ] = 1;
	assert.equal( bm.Input.held( 'tilt' ), true );
	pad.connected = false;
	assert.equal( bm.Input.held( 'fire' ), false );
} );
