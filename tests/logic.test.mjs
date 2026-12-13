/** Exercise deterministic game logic and module compatibility using original source files. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { engine, allModules, plain } from './helpers/engine.mjs';

// This also ensures newly added modules cannot silently disappear from coverage.
test( 'all source modules initialise together', async () => {
	const { bm } = await allModules();
	assert.equal( typeof bm.Input.held, 'function' );
	assert.equal( typeof bm.Draw.asset, 'function' );
} );

test( 'math handles negative wrapping, extrapolation and time-scaled movement', async () => {
	const { bm } = await engine( [ 'math', 'utilities' ] );
	assert.equal( bm.Math.distance( -1, -2, 2, 2 ), 5 );
	assert.equal( bm.Math.distance( 1, 1, 1, 1 ), 0 );
	for ( const [ value, expected ] of [ [ -21, 9 ], [ -10, 0 ], [ 0, 0 ], [ 23, 3 ] ] ) {
		assert.equal( bm.Math.wrap( value, 10 ), expected );
	}
	assert.equal( bm.Math.lerp( 10, 20, .5 ), 15 );
	assert.equal( bm.Math.lerp( 10, 20, 2 ), 30 );
	const body = { x: 1, y: 2, vx: -4, vy: 8 };
	bm.Math.move( body, .5 );
	assert.deepEqual( body, { x: -1, y: 6, vx: -4, vy: 8 } );
	for ( const [ value, expected ] of [ [ -2, 0 ], [ 2, 2 ], [ 12, 10 ] ] ) {
		assert.equal( bm.Util.clamp( value, 0, 10 ), expected );
	}
} );

test( 'collision includes touching boundaries and rejects distant shapes', async () => {
	const { bm } = await engine( [ 'utilities', 'collision' ] );
	const circle = { x: 0, y: 0, radius: 1 };
	for ( const [ x, expected ] of [ [ 0, true ], [ 2, true ], [ 2.001, false ] ] ) {
		assert.equal( bm.Collision.circleCircle( circle, { ...circle, x } ), expected );
	}
	for ( const [ points, expected ] of [
		[ [ -3, 0, 3, 0 ], true ], [ [ -3, 1, 3, 1 ], true ],
		[ [ -3, 2, 3, 2 ], false ], [ [ 2, 0, 3, 0 ], false ],
		[ [ 0, 0, 0, 0 ], true ], [ [ 2, 2, 2, 2 ], false ],
	] ) assert.equal( bm.Collision.lineCircle( ...points, circle ), expected );
	const box = { x: 0, y: 0, width: 4, height: 2 };
	assert.equal( bm.Collision.circleBox( circle, box ), true );
	assert.equal( bm.Collision.circleBox( { ...circle, x: 3 }, box ), true );
	assert.equal( bm.Collision.circleBox( { ...circle, x: 3, y: 2 }, box ), false );
} );

test( 'assets include curve controls and endpoints in their rotation-safe radius', async () => {
	const { bm } = await engine( [ 'assets' ] );
	assert.equal( bm.asset( [] ).radius, 0 );
	assert.equal( bm.asset( [ [ [ 2, 3 ], [ 5, 7, 8, 11 ] ] ], 2, 3 ).radius, 10 );
	assert.equal( bm.asset( [ [ [ 0, 0 ], [ 6, 8, 1, 1 ] ] ] ).radius, 10 );
} );

test( 'shapes are centred, closed exactly and enforce a minimum polygon size', async () => {
	const { bm } = await engine( [ 'assets', 'shapes' ] );
	assert.equal( bm.Shapes.dot.radius, 0 );
	assert.deepEqual( plain( bm.Shapes.line( 8 ).paths ), [ [ [ -4, 0 ], [ 4, 0 ] ] ] );
	assert.equal( bm.Shapes.line().radius, .5 );
	assert.equal( bm.Shapes.cross( 6 ).paths.length, 2 );
	assert.equal( bm.Shapes.cross().radius, .5 );
	for ( const shape of [ bm.Shapes.square(), bm.Shapes.square( 6 ), bm.Shapes.polygon(), bm.Shapes.polygon( 1 ), bm.Shapes.polygon( 5.9, 4, 0 ) ] ) {
		const path = shape.paths[ 0 ];
		assert.deepEqual( plain( path[ 0 ] ), plain( path.at( -1 ) ) );
	}
	assert.equal( bm.Shapes.polygon( 1 ).paths[ 0 ].length, 4 );
	assert.equal( bm.Shapes.polygon( 5.9, 4 ).paths[ 0 ].length, 6 );
} );

test( 'font metrics measure curves, preserve explicit advances and handle empty glyphs', async () => {
	const { bm } = await engine( [ 'assets', 'font' ] );
	const font = bm.Font.create( [
		{ name: 'A', paths: [ [ [ 0, 0 ], [ 8, 10, 3, 4 ] ] ], origin: { x: 1, y: 2 } },
		{ name: ' ', paths: [], advance: 5 },
	], 7, 14, true );
	assert.equal( font.glyphs.A.width, 8 );
	assert.equal( font.glyphs.A.advance, 9 );
	assert.equal( font.glyphs.A.originX, 1 );
	assert.equal( font.glyphs[' '].advance, 5 );
	assert.equal( font.height, 10 );
	assert.equal( font.uppercase, true );
	const glyph = bm.asset( [ [ [ 0, 0 ], [ 2, 3 ] ] ] );
	glyph.advance = 20;
	assert.equal( bm.Font.create( { A: glyph } ).glyphs.A.advance, 20 );
	assert.equal( bm.Font.create( {} ).height, 1 );
} );

test( 'scenes transition in order, ignore reselection and retain state on unknown names', async () => {
	const { bm } = await engine( [ 'scenes' ] );
	const calls = [];
	assert.equal( bm.Scenes.current(), null );
	bm.Scenes.update( .1 );
	bm.Scenes.render();
	bm.Scenes.add( 'one', { enter: previous => calls.push( previous ), exit: next => calls.push( next ) } );
	bm.Scenes.add( 'two', { update: dt => calls.push( dt ), render: () => calls.push( 'render' ) } );
	bm.Scenes.set( 'one' );
	bm.Scenes.set( 'one' );
	assert.throws( () => bm.Scenes.set( 'missing' ), /unknown scene/ );
	assert.equal( bm.Scenes.current(), 'one' );
	bm.Scenes.set( 'two' );
	bm.Scenes.update( .25 );
	bm.Scenes.render();
	assert.deepEqual( calls, [ null, 'two', .25, 'render' ] );
	let handlers;
	bm.frame = ( ...args ) => { handlers = args; };
	bm.Scenes.start( 'one' );
	assert.deepEqual( handlers, [ bm.Scenes.update, bm.Scenes.render ] );
} );

test( 'particles integrate motion, fade, filter groups and remove every expired particle', async () => {
	const { bm } = await engine( [ 'particles' ] );
	const draws = [];
	bm.Draw = { asset: ( ...args ) => draws.push( args ) };
	const original = { x: 10, y: 20, vx: 4, vy: -8, life: 1, scale: 2, spin: 4, group: 'sparks' };
	bm.Particles.add( original );
	bm.Particles.add( { x: 0, y: 0, group: undefined } );
	bm.Particles.update( .25 );
	bm.Particles.draw( 1, 2, 'sparks' );
	assert.equal( draws.length, 1 );
	assert.deepEqual( draws[ 0 ].slice( 1, 3 ), [ 10, 16 ] );
	assert.equal( draws[ 0 ][ 3 ].scale, 1.5 );
	assert.equal( draws[ 0 ][ 3 ].alpha, .75 );
	assert.equal( draws[ 0 ][ 3 ].angle, 1 );
	assert.equal( original.x, 10 );
	bm.Particles.draw( 0, 0, null );
	assert.equal( draws.length, 2 );
	bm.Particles.draw();
	assert.equal( draws.length, 4 );
	bm.Particles.update( 1 );
	assert.equal( bm.Particles.count, 0 );
	bm.Particles.add( {} );
	bm.Particles.clear();
	assert.equal( bm.Particles.count, 0 );
} );

test( 'explosions centre straight and curved fragments and respect effect settings', async () => {
	const { bm, context } = await engine( [ 'assets', 'utilities', 'particles', 'particles-explode' ] );
	// Fix randomness so velocity and spin failures are reproducible.
	const { default: vm } = await import( 'node:vm' );
	vm.runInContext( 'Math.random = () => .5;', context );
	assert.equal( bm.Util.random( 10, 20 ), 15 );
	const source = bm.asset( [ [ [ 0, 0 ], [ 4, 0 ], [ 6, 4, 8, 0 ], [ 10, 0 ] ], [ [ 1, 1 ] ] ], 2, 0 );
	bm.Particles.explode( source, 100, 200, { speed: 20, spin: 4, life: 2, group: 'debris' } );
	assert.equal( bm.Particles.count, 3 );
	const draws = [];
	bm.Draw = { asset: ( ...args ) => draws.push( args ) };
	bm.Particles.draw();
	assert.deepEqual( draws.map( args => args.slice( 1, 3 ) ), [ [ 100, 200 ], [ 104, 200 ], [ 107, 200 ] ] );
	assert.deepEqual( plain( draws[ 1 ][ 0 ].paths ), [ [ [ -2, 0 ], [ 0, 4, 2, 0 ] ] ] );
	assert.equal( draws[ 0 ][ 3 ].vx, -14.5 );
	assert.equal( draws[ 0 ][ 3 ].spin, 0 );
	assert.equal( draws[ 0 ][ 3 ].group, 'debris' );
	bm.Particles.update( 2 );
	assert.equal( bm.Particles.count, 0 );
	bm.Particles.explode( bm.asset( [] ), 0, 0 );
	assert.equal( bm.Particles.count, 0 );
} );
