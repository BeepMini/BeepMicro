/** Check sound effects and music against a controllable, strict Web Audio interface. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { browser } from './helpers/browser.mjs';
import { audioContext } from './helpers/audio.mjs';

/** Finish the resume promise and its error handler without real timers. */
async function settled() { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }

/** Install one lazily created audio context and expose the creation count. */
async function sound( module ) {
	const state = await browser( [ module ] );
	const audio = audioContext();
	let creations = 0;
	state.context.AudioContext = function() { creations++; return audio; };
	return { ...state, audio, creations: () => creations };
}

test( 'beeps use defaults, connect output and reuse their audio context', async () => {
	const { bm, audio, creations } = await sound( 'audio' );
	bm.Audio.beep();
	assert.equal( audio.oscillators[ 0 ].frequency.value, 440 );
	assert.equal( audio.oscillators[ 0 ].type, 'square' );
	assert.equal( audio.oscillators[ 0 ].stopTime, 5.08 );
	assert.equal( audio.gains[ 0 ].gain.value, .5 );
	assert.equal( audio.gains[ 0 ].destination, audio.destination );
	bm.Audio.beep( 220, .5, 'sine', 0 );
	assert.equal( audio.oscillators[ 1 ].stopTime, 5.5 );
	assert.equal( audio.gains[ 1 ].gain.value, 0 );
	assert.equal( creations(), 1 );
} );

test( 'music schedules pitch, duration, volume and exact loop boundaries', async () => {
	const { bm, audio, timers } = await sound( 'music' );
	bm.Music.play( [ [ 100, 2, '', [ 0, 0, 12, 2 ] ] ], { step: .5, loop: 4, volume: 0 } );
	await settled();
	assert.equal( audio.oscillators[ 0 ].type, 'triangle' );
	assert.equal( audio.oscillators[ 0 ].startTime, 5.05 );
	assert.equal( audio.oscillators[ 0 ].stopTime, 6.05 );
	assert.equal( audio.oscillators[ 1 ].frequency.value, 100 * 1.06 ** 12 );
	assert.equal( audio.gains[ 0 ].gain.value, 0 );
	assert.equal( timers.size, 1 );
	const [ id, callback ] = timers.entries().next().value;
	timers.delete( id );
	audio.currentTime = 6.9;
	callback();
	assert.equal( audio.oscillators[ 2 ].startTime, 7.05 );
	bm.Music.play();
	assert.equal( timers.size, 0 );
	assert.equal( audio.gains.at( -1 ).gain.value, 0 );
	assert.equal( audio.gains.at( -1 ).disconnected, true );
} );

test( 'music edits apply at the next phrase boundary, and latest edit wins', async () => {
	const { bm, audio, timers } = await sound( 'music' );
	bm.Music.update( [ [ 50, 1, 'square', [ 0, 0 ] ] ] );
	bm.Music.play( [ [ 100, 1, 'triangle', [ 0, 0 ] ] ], { loop: 4 } );
	await settled();
	bm.Music.update( [ [ 200, 1, 'sine', [ 0, 0 ] ] ] );
	bm.Music.update( [ [ 300, 1, 'square', [ 0, 0 ] ] ], { volume: .2 } );
	assert.equal( audio.oscillators.length, 1 );
	const [ id, callback ] = timers.entries().next().value;
	timers.delete( id );
	callback();
	assert.equal( audio.oscillators[ 1 ].frequency.value, 300 );
	assert.equal( audio.oscillators[ 1 ].type, 'square' );
	assert.equal( audio.gains[ 1 ].gain.value, .2 );
	assert.equal( timers.size, 0 );
} );

test( 'denied audio resume schedules no notes and can be retried', async () => {
	const { bm, audio } = await sound( 'music' );
	audio.resume = () => Promise.reject( new Error( 'permission denied' ) );
	bm.Music.play( [ [ 100, 1, 'triangle', [ 0, 0 ] ] ] );
	await settled();
	assert.equal( audio.oscillators.length, 0 );
	audio.resume = () => Promise.resolve();
	bm.Music.play( [] );
	await settled();
	assert.equal( audio.gains.length, 1 );
} );

test( 'malformed songs fail synchronously without replacing a playing loop', async () => {
	const { bm, audio, timers } = await sound( 'music' );
	const tracks = [ [ 100, 1, 'triangle', [ 0, 0 ] ] ];
	bm.Music.play( tracks, { loop: 4 } );
	await settled();
	const output = audio.gains[ 0 ];
	for ( const data of [ false, 0, 'song', {}, [ null ], [ [] ], [ [ 100, 1, 'sine', null ] ], [ [ 100, 1, 'sine', [ 0 ] ] ], [ [ 100, 1, 'noise', [] ] ], [ [ Infinity, 1, 'sine', [] ] ], [ [ '100', 1, 'sine', [] ] ], [ [ 100, -1, 'sine', [] ] ], [ [ 100, 1, 'sine', [ NaN, 0 ] ] ], [ [ 100, 1, 'sine', [ 0, -1 ] ] ], [ [ 100, 1, 'sine', [ 1e9, 0 ] ] ] ] ) {
		assert.throws( () => bm.Music.play( data ), /BeepMicro Music/ );
		assert.throws( () => bm.Music.update( data ), /BeepMicro Music/ );
		assert.equal( output.disconnected, false );
		assert.equal( timers.size, 1 );
	}
	for ( const options of [ null, false, [], 'options', { step: 0 }, { step: -1 }, { step: '1' }, { loop: Infinity }, { volume: NaN }, { volume: 2 } ] ) {
		assert.throws( () => bm.Music.play( tracks, options ), /BeepMicro Music/ );
	}
	bm.Music.update( null );
	bm.Music.play( null );
	assert.equal( output.disconnected, true );
	assert.equal( timers.size, 0 );
} );
