/** Define supported conversions and failure behavior for varied and malformed input. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { engine, plain } from './helpers/engine.mjs';
import { browser, commands } from './helpers/browser.mjs';
import { audioContext } from './helpers/audio.mjs';

// Table entries are intentionally diverse: conversion must not execute user objects.
const invalidScores = [ null, undefined, true, false, '', ' ', 'abc', NaN, Infinity, -Infinity, [], [ 2 ], {}, Symbol( 'score' ), 2n, { valueOf() { throw new Error( 'unexpected coercion' ); } } ];

test( 'score imports ignore malformed values while retaining valid numbers and numeric strings', async () => {
	const { bm } = await engine( [ 'highscores' ] );
	const entries = invalidScores.map( score => ( { name: 'INVALID', score } ) );
	entries.push( null, undefined, {}, { name: 'ZERO', score: 0 }, { name: 'STRING', score: ' 12.9 ' } );
	assert.deepEqual( plain( bm.Highscores.save( 'mixed', entries ) ), [ { name: 'STRING', score: 12 }, { name: 'ZERO', score: 0 } ] );
	for ( const data of [ null, undefined, false, 12, 'scores', {}, new Set() ] ) {
		assert.deepEqual( plain( bm.Highscores.save( 'invalid', data ) ), [] );
	}
} );

// An omitted/undefined add() score uses its documented default of zero.
test( 'invalid score submissions preserve stored data and remembered names', async () => {
	const { bm, storage } = await engine( [ 'highscores' ] );
	bm.Highscores.add( 'scores', 'ACE', 10 );
	const before = [ ...storage ];
	for ( const value of invalidScores.filter( value => value !== undefined ) ) {
		assert.deepEqual( plain( bm.Highscores.add( 'scores', 'BAD', value ) ), [ { name: 'ACE', score: 10 } ] );
		assert.deepEqual( [ ...storage ], before );
	}
} );

test( 'name conversion sanitises strings, numbers and ordinary nonstring data', async () => {
	const { bm } = await engine( [ 'highscores' ] );
	for ( const [ name, expected ] of [ [ null, 'GUEST' ], [ undefined, 'GUEST' ], [ false, 'GUEST' ], [ 123, '123' ], [ [ 'a', 'b' ], 'AB' ], [ ' a-é!_9 ', 'A9' ], [ 'abcdefghijk', 'ABCDEFGHIJ' ] ] ) {
		assert.equal( bm.Highscores.save( 'names', [ { name, score: 1 } ] )[ 0 ].name, expected );
	}
} );

test( 'polygon counts handle nonfinite, fractional, string and empty values safely', { timeout: 1000 }, async () => {
	const { bm } = await engine( [ 'assets', 'shapes' ] );
	for ( const value of [ Infinity, -Infinity, NaN, 'bad', null, undefined, false, 0, -5, [], {} ] ) {
		assert.equal( bm.Shapes.polygon( value ).paths[ 0 ].length, 4 );
	}
	assert.equal( bm.Shapes.polygon( '5.9' ).paths[ 0 ].length, 6 );
} );

test( 'nonfinite glow strengths disable glow instead of starting an unbounded pass loop', { timeout: 1000 }, async () => {
	const state = await browser();
	state.bm.Draw.clear();
	const context = state.canvases[ 1 ].context;
	for ( const value of [ Infinity, -Infinity, NaN, 'Infinity', {}, [] ] ) {
		state.bm.setGlow( value );
		const before = commands( context, 'stroke' ).length;
		state.bm.Draw.line( 1, 1, 2, 2 );
		assert.equal( commands( context, 'stroke' ).length - before, 1 );
	}
} );

test( 'beeps convert numeric strings and reject invalid settings before allocating audio', async () => {
	const { bm, context } = await engine( [ 'audio' ] );
	const audio = audioContext();
	let allocations = 0;
	context.AudioContext = function() { allocations++; return audio; };
	for ( const args of [ [ NaN ], [ Infinity ], [ -1 ], [ 0 ], [ 'bad' ], [ 100, Infinity ], [ 100, -1 ], [ 100, .1, 'square', 2 ], [ 100, .1, 'square', NaN ], [ 100, .1, 'invalid' ] ] ) {
		assert.throws( () => bm.Audio.beep( ...args ), /BeepMicro Audio/ );
	}
	assert.equal( allocations, 0 );
	bm.Audio.beep( '220', '0.5', 'sine', '0.25' );
	assert.equal( audio.oscillators[ 0 ].frequency.value, 220 );
	assert.equal( audio.oscillators[ 0 ].stopTime, 5.5 );
	assert.equal( audio.gains[ 0 ].gain.value, .25 );
} );

test( 'geometry accepts numeric coordinates and preserves mathematical edge-case results', async () => {
	const { bm } = await engine( [ 'math', 'utilities', 'collision' ] );
	assert.equal( bm.Math.distance( '0', '0', '3', '4' ), 5 );
	assert.ok( Number.isNaN( bm.Math.distance( undefined, 0, 1, 1 ) ) );
	assert.ok( Number.isNaN( bm.Math.wrap( 1, 0 ) ) );
	assert.ok( Number.isNaN( bm.Math.wrap( NaN, 10 ) ) );
	assert.equal( bm.Util.clamp( '12', 0, 10 ), 10 );
	assert.equal( bm.Util.clamp( Infinity, 0, 10 ), 10 );
	assert.ok( Number.isNaN( bm.Util.clamp( 'bad', 0, 10 ) ) );
	assert.equal( bm.Collision.circleCircle( { x: NaN, y: 0, radius: 1 }, { x: 0, y: 0, radius: 1 } ), false );
} );

test( 'invalid structural arguments fail explicitly rather than creating usable assets or menus', async () => {
	const { bm } = await engine( [ 'assets', 'font', 'menu', 'scenes' ] );
	for ( const value of [ null, undefined, 42, {} ] ) {
		// These typed APIs require collections; they do not promise scalar coercion.
		assert.throws( () => bm.asset( value ), { name: 'TypeError' } );
		assert.throws( () => bm.Menu.create( value ), { name: 'TypeError' } );
	}
	assert.throws( () => bm.Font.create( null ), { name: 'TypeError' } );
	for ( const value of [ null, undefined, 42, {}, [] ] ) assert.throws( () => bm.Scenes.set( value ), /unknown scene/ );
} );
