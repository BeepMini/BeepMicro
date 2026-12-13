/** Verify browser-facing event and resource lifetimes using deterministic fakes. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { browser, commands } from './helpers/browser.mjs';

/** A cancellable player gesture for splash and screenshot handlers. */
function gesture( code ) {
	return { code, prevented: false, stopped: false,
		preventDefault() { this.prevented = true; },
		stopImmediatePropagation() { this.stopped = true; },
	};
}

test( 'screenshots download PNGs, revoke URLs and ignore unrelated or repeating keys', async () => {
	const state = await browser( [ 'screenshot' ] );
	const { bm, context } = state;
	context.window.dispatch( 'keydown', gesture( 'KeyA' ) );
	context.window.dispatch( 'keydown', { ...gesture( 'Digit0' ), repeat: true } );
	assert.equal( state.downloads.length, 0 );
	const event = gesture( 'Digit0' );
	context.window.dispatch( 'keydown', event );
	assert.equal( event.prevented, true );
	assert.match( state.downloads[ 0 ].download, /^beepmicro-.*\.png$/ );
	bm.screenshot( 'my-game.png' );
	assert.equal( state.downloads[ 1 ].download, 'my-game.png' );
	for ( const callback of state.timers.values() ) callback();
	assert.deepEqual( state.revoked, [ 'blob:test', 'blob:test' ] );
	bm.Core.canvas.toBlob = callback => callback( null );
	bm.screenshot();
	bm.Core.canvas = null;
	bm.screenshot();
	assert.equal( state.downloads.length, 2 );
} );

test( 'splash consumes its start gesture once, removes listeners and clears stale input', async () => {
	const state = await browser( [ 'splash' ] );
	const { bm, context } = state;
	const labels = [];
	let clears = 0;
	let starts = 0;
	bm.Draw.text = text => labels.push( text );
	bm.Input = { clear: () => clears++ };
	bm.Splash.show( () => starts++ );
	assert.deepEqual( labels, [ 'BEEPMICRO', 'CLICK TO START' ] );
	context.window.dispatch( 'keydown', gesture( 'KeyQ' ) );
	assert.equal( starts, 0 );
	const event = gesture();
	bm.Core.canvas.dispatch( 'pointerdown', event );
	assert.equal( starts, 1 );
	assert.equal( clears, 1 );
	assert.equal( event.prevented, true );
	assert.equal( event.stopped, true );
	assert.equal( bm.Core.canvas.listeners.get( 'pointerdown' ).size, 0 );
	assert.equal( context.window.listeners.get( 'keydown' ).size, 0 );
	state.refresh( 17 );
	assert.equal( starts, 1 );
} );

test( 'splash accepts keyboard and connected controller confirmation with hidden labels', async () => {
	for ( const source of [ 'Enter', 'Space', 'buttonA', 'start' ] ) {
		const state = await browser( [ 'splash' ] );
		const { bm, context } = state;
		bm.Draw.text = () => assert.fail( 'hidden labels should not draw' );
		let starts = 0;
		context.navigator.getGamepads = () => [ null, { connected: false, buttons: [] } ];
		bm.Splash.show( () => starts++, { title: false, message: false } );
		if ( source === 'Enter' || source === 'Space' ) {
			context.window.dispatch( 'keydown', gesture( source ) );
		} else {
			const buttons = [];
			buttons[ source === 'buttonA' ? 0 : 9 ] = { pressed: true };
			context.navigator.getGamepads = () => [ { connected: true, buttons } ];
			state.refresh( 17 );
		}
		assert.equal( starts, 1 );
	}
	const { bm } = await browser( [ 'splash' ] );
	bm.Core.canvas = null;
	assert.throws( () => bm.Splash.show(), /bm.init/ );
} );

test( 'vignette reuses its mask and clamps varied strength values', async () => {
	const state = await browser( [ 'vignette' ] );
	const { bm } = state;
	bm.Draw.clear();
	bm.Draw.present();
	assert.equal( state.canvases.length, 3 );
	const mask = state.canvases[ 2 ];
	assert.deepEqual( commands( mask.context, 'createLinearGradient' )[ 0 ].stops, [ [ 0, '#000' ], [ 1, 'transparent' ] ] );
	for ( const [ value, expected ] of [ [ '0.5', .5 ], [ 2, 1 ], [ -1, 0 ], [ NaN, 0 ], [ 'bad', 0 ], [ null, 0 ], [ false, 0 ] ] ) {
		bm.vignette( value );
		const before = commands( bm.Core.ctx, 'drawImage' ).length;
		bm.Draw.present();
		const images = commands( bm.Core.ctx, 'drawImage' ).slice( before );
		assert.equal( images.length, expected ? 5 : 1 );
		if ( expected ) assert.equal( images.at( -1 ).alpha, expected );
	}
	bm.vignette();
	assert.equal( state.canvases.length, 3 );
	assert.equal( bm.Core.ctx.depth(), 0 );
} );

test( 'profiler averages samples, defers overlays and resets pending measurements', async () => {
	const state = await browser( [ 'profile' ] );
	const { bm, context } = state;
	let now = 10;
	context.performance.now = () => now;
	assert.equal( bm.Profile.start(), 0 );
	bm.Profile.mark( 'disabled', 1 );
	bm.Profile.draw();
	assert.equal( bm.Profile.toggle(), true );
	bm.Profile.samples = 3;
	const start = bm.Profile.start();
	now = 14;
	bm.Profile.mark( 'UPDATE', start );
	now = 18;
	bm.Profile.mark( 'UPDATE', start );
	bm.Profile.mark( 'ignored', 0 );
	bm.Profile.draw();
	assert.equal( commands( bm.Core.ctx, 'fillText' ).length, 0 );
	bm.Draw.present();
	assert.deepEqual( commands( bm.Core.ctx, 'fillText' ).map( call => call.args[ 0 ] ), [ 'UPDATE', '6.00ms' ] );
	const count = commands( bm.Core.ctx, 'fillText' ).length;
	bm.Draw.present();
	assert.equal( commands( bm.Core.ctx, 'fillText' ).length, count );
	for ( const samples of [ 0, -5, 'bad', '2' ] ) {
		bm.Profile.samples = samples;
		bm.Profile.mark( 'UPDATE', start );
	}
	bm.Profile.draw();
	bm.Profile.reset();
	bm.Draw.present();
	assert.equal( commands( bm.Core.ctx, 'fillText' ).length, count );
	assert.equal( bm.Profile.toggle(), false );
	assert.equal( bm.Core.ctx.depth(), 0 );
} );
