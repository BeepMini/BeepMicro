/** Exercise local and remote score handling, including damaged storage and service failures. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { engine, plain } from './helpers/engine.mjs';

test( 'scores sanitise names, reject invalid values, sort and limit without mutating input', async () => {
	const { bm } = await engine( [ 'highscores' ] );
	const entries = [ { name: 'a!b c123456789', score: '12.9' }, { name: '', score: 30 }, null, { score: 'bad' } ];
	const saved = bm.Highscores.save( 'scores', entries, 2 );
	assert.deepEqual( plain( saved ), [ { name: 'GUEST', score: 30 }, { name: 'ABC1234567', score: 12 } ] );
	assert.equal( entries[ 0 ].score, '12.9' );
	assert.deepEqual( plain( bm.Highscores.save( 'scores', {} ) ), [] );
	assert.deepEqual( plain( bm.Highscores.save() ), [] );
} );

test( 'time scores preserve centiseconds, clamp negatives and sort fastest first', async () => {
	const { bm } = await engine( [ 'highscores' ] );
	const options = { time: true, order: 'asc' };
	bm.Highscores.add( 'race', 'A', 61.236, 10, options );
	bm.Highscores.add( 'race', 'B', -1, 10, options );
	assert.deepEqual( plain( bm.Highscores.load( 'race', options ) ), [ { name: 'B', score: 0 }, { name: 'A', score: 61.24 } ] );
} );

test( 'defaults return after clearing, are copied and stay isolated by storage prefix', async () => {
	const { bm } = await engine( [ 'highscores' ] );
	bm.Highscores.setTarget( 'scores', 100 );
	const initial = bm.Highscores.load( 'scores' );
	initial[ 0 ].score = 999;
	assert.equal( bm.Highscores.load( 'scores' )[ 0 ].score, 100 );
	bm.Highscores.add( 'scores', 'PLAYER', 200 );
	assert.equal( bm.Highscores.load( 'scores' ).length, 2 );
	bm.Highscores.clear( 'scores' );
	assert.equal( bm.Highscores.load( 'scores' ).length, 1 );
	bm.Highscores.setStoragePrefix( 'other-game' );
	assert.deepEqual( plain( bm.Highscores.load( 'scores' ) ), [] );
	bm.Highscores.setDefaults();
	bm.Highscores.setTarget();
	assert.equal( bm.Highscores.load()[ 0 ].score, 0 );
} );

test( 'damaged or unavailable storage never interrupts score operations', async () => {
	const { bm, context, storage } = await engine( [ 'highscores' ] );
	storage.set( 'beepmicro-highscores:default', '{broken' );
	assert.deepEqual( plain( bm.Highscores.load() ), [] );
	storage.set( 'beepmicro-highscores:default', '{}' );
	assert.deepEqual( plain( bm.Highscores.load() ), [] );
	/** Model browsers where every storage operation throws. */
	const unavailable = () => { throw new Error( 'storage disabled' ); };
	context.localStorage = { getItem: unavailable, setItem: unavailable, removeItem: unavailable };
	assert.deepEqual( plain( bm.Highscores.load() ), [] );
	assert.equal( bm.Highscores.add( undefined, 'A', 5 )[ 0 ].score, 5 );
	assert.equal( bm.Highscores.promptName(), 'GUEST' );
	assert.doesNotThrow( () => bm.Highscores.clear() );
} );

test( 'prompts distinguish cancellation, empty input, remembered names and overrides', async () => {
	const { bm, context } = await engine( [ 'highscores' ] );
	context.window.prompt = () => null;
	assert.equal( bm.Highscores.addPrompted(), null );
	assert.equal( bm.Highscores.load().length, 0 );
	context.window.prompt = () => '';
	assert.equal( bm.Highscores.addPrompted( 'scores', 10 )[ 0 ].name, 'GUEST' );
	context.window.prompt = () => 'a!ce';
	bm.Highscores.addPrompted( 'scores', 20 );
	let offered;
	context.window.prompt = ( message, fallback ) => { offered = fallback; return ''; };
	assert.equal( bm.Highscores.promptName(), 'ACE' );
	assert.equal( offered, 'ACE' );
	assert.equal( bm.Highscores.promptName( 'bee' ), 'BEE' );
	assert.equal( offered, 'BEE' );
} );

test( 'score display supplies formatted numbers, clocks and empty-state text', async () => {
	const { bm } = await engine( [ 'highscores' ] );
	const calls = [];
	bm.Draw = { text: ( ...args ) => calls.push( args ), textWidth: text => text.length * 8 };
	bm.Highscores.draw();
	assert.equal( calls[ 0 ][ 0 ], 'NO SCORES YET' );
	calls.length = 0;
	bm.Highscores.draw( 'default', 0, 0, { emptyMessage: false } );
	assert.equal( calls.length, 0 );
	bm.Highscores.add( 'scores', 'A', 12345 );
	bm.Highscores.draw( 'scores', 100, 20, { center: true } );
	assert.equal( calls[ 2 ][ 0 ], '12,345' );
	assert.equal( calls[ 0 ][ 3 ].colour, '#b8ff97' );
	for ( const [ seconds, expected ] of [ [ 61.23, '1:01.23' ], [ 3661.23, '1:01:01.23' ] ] ) {
		calls.length = 0;
		bm.Highscores.save( 'times', [ { name: 'A', score: seconds } ], 10, { time: true } );
		bm.Highscores.draw( 'times', 0, 0, { time: true } );
		assert.equal( calls[ 2 ][ 0 ], expected );
	}
} );

test( 'remote hooks receive local scores, reset cleanly and propagate service failures', async () => {
	const { bm } = await engine( [ 'highscores', 'highscores-remote' ] );
	assert.equal( await bm.Highscores.loadRemote(), null );
	assert.equal( await bm.Highscores.saveRemote(), null );
	bm.Highscores.add( 'scores', 'ACE', 5 );
	bm.Highscores.setRemoteHandlers( {
		load: async name => name,
		save: async ( name, scores ) => ( { name, scores } ),
	} );
	assert.equal( await bm.Highscores.loadRemote( 'scores' ), 'scores' );
	assert.deepEqual( plain( await bm.Highscores.saveRemote( 'scores' ) ), { name: 'scores', scores: [ { name: 'ACE', score: 5 } ] } );
	bm.Highscores.setRemoteHandlers( { load: async () => { throw new Error( 'offline' ); } } );
	await assert.rejects( bm.Highscores.loadRemote(), /offline/ );
	bm.Highscores.setRemoteHandlers();
	assert.equal( await bm.Highscores.loadRemote(), null );
} );

test( 'submissions outside the table limit are not highlighted and ties retain insertion order', async () => {
	const { bm } = await engine( [ 'highscores' ] );
	const calls = [];
	bm.Draw = { text: ( ...args ) => calls.push( args ), textWidth: text => text.length * 8 };
	bm.Highscores.add( 'scores', 'ACE', 100, 1 );
	bm.Highscores.add( 'scores', 'LOW', 1, 1 );
	bm.Highscores.draw( 'scores' );
	assert.equal( calls[ 0 ][ 3 ].colour, undefined );
	bm.Highscores.clear( 'scores' );
	bm.Highscores.add( 'scores', 'ACE', 100 );
	bm.Highscores.add( 'scores', 'ACE', 100 );
	calls.length = 0;
	bm.Highscores.draw( 'scores' );
	assert.equal( calls[ 0 ][ 3 ].colour, undefined );
	assert.equal( calls[ 3 ][ 3 ].colour, '#b8ff97' );
} );
