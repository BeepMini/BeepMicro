/** Fixed-seed varied-data checks exercise invariants across many independent examples. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { engine, plain } from './helpers/engine.mjs';

/** A reproducible generator avoids flaky failures while varying geometry and scores. */
function random() {
	let seed = 123456789;
	return () => { seed = ( Math.imul( seed, 1664525 ) + 1013904223 ) >>> 0; return seed / 2 ** 32; };
}

/** Compare floating-point results with a tolerance appropriate for accumulated arithmetic. */
function close( actual, expected ) { assert.ok( Math.abs( actual - expected ) < 1e-8, `${actual} differs from ${expected}` ); }

test( 'distance and collisions are symmetric and invariant under translation', async () => {
	const { bm } = await engine( [ 'math', 'utilities', 'collision' ] );
	const next = random();
	for ( let index = 0; index < 250; index++ ) {
		const a = { x: next() * 100 - 50, y: next() * 100 - 50, radius: next() * 20 };
		const b = { x: next() * 100 - 50, y: next() * 100 - 50, radius: next() * 20 };
		const circle = { x: next() * 100 - 50, y: next() * 100 - 50, radius: next() * 20 };
		const offset = next() * 1000;
		close( bm.Math.distance( a.x, a.y, b.x, b.y ), bm.Math.distance( b.x, b.y, a.x, a.y ) );
		assert.equal( bm.Collision.circleCircle( a, b ), bm.Collision.circleCircle( b, a ) );
		assert.equal( bm.Collision.circleCircle( a, b ), bm.Collision.circleCircle( { ...a, x: a.x + offset, y: a.y + offset }, { ...b, x: b.x + offset, y: b.y + offset } ) );
		assert.equal( bm.Collision.lineCircle( a.x, a.y, b.x, b.y, circle ), bm.Collision.lineCircle( b.x, b.y, a.x, a.y, circle ) );
		const size = 1 + next() * 100;
		const wrapped = bm.Math.wrap( a.x, size );
		assert.ok( wrapped >= 0 && wrapped < size );
		close( wrapped, bm.Math.wrap( a.x + size * 10, size ) );
	}
} );

test( 'score sorting is stable, idempotent and bounded for large mixed tables', async () => {
	const { bm } = await engine( [ 'highscores' ] );
	const next = random();
	const entries = Array.from( { length: 250 }, ( _, index ) => ( { name: `P${index}`, score: Math.floor( next() * 20 ) } ) );
	const original = structuredClone( entries );
	for ( const order of [ 'asc', 'desc' ] ) {
		const expected = [ ...entries ].sort( ( a, b ) => order === 'asc' ? a.score - b.score : b.score - a.score ).slice( 0, 40 );
		const scores = bm.Highscores.save( 'large', entries, 40, { order } );
		assert.deepEqual( plain( scores ), expected );
		assert.deepEqual( plain( bm.Highscores.save( 'large', scores, 40, { order } ) ), expected );
		assert.equal( bm.Highscores.load( 'large', { order } ).length, 10 );
	}
	assert.deepEqual( entries, original );
} );

test( 'particle movement and scaling agree when elapsed time is split across updates', async () => {
	const next = random();
	for ( let index = 0; index < 30; index++ ) {
		const initial = { x: next() * 50, y: next() * 50, vx: next() * 100 - 50, vy: next() * 100 - 50, scale: next() * 4, endScale: next(), spin: next() * 10, life: 10 };
		const states = [];
		for ( const steps of [ [ .5 ], [ .1, .15, .25 ] ] ) {
			const { bm } = await engine( [ 'particles' ] );
			bm.Draw = { asset: ( asset, x, y, options ) => states.push( { x, y, ...options } ) };
			bm.Particles.add( initial );
			steps.forEach( dt => bm.Particles.update( dt ) );
			bm.Particles.draw();
		}
		for ( const key of [ 'x', 'y', 'scale', 'angle', 'alpha' ] ) close( states[ 0 ][ key ], states[ 1 ][ key ] );
	}
} );
