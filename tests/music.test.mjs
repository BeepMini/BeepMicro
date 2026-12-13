import assert from 'node:assert/strict';
import vm from 'node:vm';
import test from 'node:test';
import { load } from './helpers/engine.mjs';

/** Load music with a controllable audio clock, resume promise and timer queue. */
async function createMusic() {
	const starts = [];
	const timers = new Map();
	let ready;
	let nextTimer = 0;
	const resumed = new Promise( resolve => { ready = resolve; } );
	const audio = {
		currentTime: 0,
		resume: () => resumed,
		createGain: () => ( { gain: {}, connect() {}, disconnect() {} } ),
		createOscillator: () => ( {
			frequency: {}, connect() {}, stop() {},
			start( when ) { starts.push( when ); },
		} ),
	};
	const context = vm.createContext( {
		bm: {}, AudioContext: function() { return audio; },
		setTimeout: callback => { timers.set( ++nextTimer, callback ); return nextTimer; },
		clearTimeout: id => timers.delete( id ),
	} );
	await load( context, 'internal/music' );
	return { music: context.bm.Music, audio, starts, timers, ready };
}

// Distinct event steps let us detect notes collapsing onto an overdue boundary.
const tracks = [ [ 220, 1, 'triangle', [ 0, 0, 7, 1 ] ] ];

test( 'music waits for resume and measures its start from the running audio clock', async () => {
	const { music, audio, starts, ready } = await createMusic();
	music.play( tracks );
	assert.equal( starts.length, 0 );
	audio.currentTime = 5;
	ready();
	await Promise.resolve();
	assert.deepEqual( starts, [ 5.05, 5.3 ] );
} );

test( 'stopping or replacing music invalidates a pending audio start', async () => {
	for ( const replace of [ false, true ] ) {
		const { music, starts, ready } = await createMusic();
		music.play( tracks );
		music.play( replace ? tracks : undefined );
		ready();
		await Promise.resolve();
		assert.equal( starts.length, replace ? 2 : 0 );
	}
} );

test( 'a delayed loop starts one fresh phrase without catching up missed loops', async () => {
	const { music, audio, starts, timers, ready } = await createMusic();
	music.play( tracks, { step: .25, loop: 4 } );
	ready();
	await Promise.resolve();
	audio.currentTime = 30;
	const [ id, callback ] = timers.entries().next().value;
	timers.delete( id );
	callback();
	assert.deepEqual( starts.slice( 2 ), [ 30.05, 30.3 ] );
	assert.equal( timers.size, 1 );
} );
