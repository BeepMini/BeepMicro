/**
 * Build BeepMicro library files and combined game bundles.
 *
 * Examples:
 *   npm run build
 *   npm run build -- collision
 *   npm run build -- renderer input collision particles audio
 *   npm run build -- --game examples/invaders.js --out build/game.min.js
 */
import { watchFile } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { transform } from 'esbuild';
import { minify as terserMinify } from 'terser';


/**
 * Every available module and its direct dependencies.
 *
 * Dependencies are named rather than imported because this builder combines
 * simple browser scripts into one file instead of using JavaScript modules.
 */
const MODULES = {
	config:     { file: 'src/config.js',                deps: [] },
	core:       { file: 'src/core.js',                  deps: [ 'config' ] },
	screenshot: { file: 'src/internal/screenshot.js',   deps: [ 'core' ] },
	utilities:  { file: 'src/internal/utilities.js',    deps: [ 'core' ] },
	// These small helpers use native Math only, keeping standalone movement and
	// geometry builds independent from the optional general-utility module.
	math:       { file: 'src/internal/math.js',         deps: [ 'core' ] },
	// Asset radius calculation uses native Math only; avoid bringing utilities
	// into asset, shape, font, and explosion builds unless another module needs it.
	assets:     { file: 'src/internal/assets.js',       deps: [ 'core' ] },
	shapes:     { file: 'src/internal/shapes.js',       deps: [ 'assets' ] },
	// Renderer consumes ready-made asset objects but never creates them. Keeping
	// assets separate saves bytes for games that draw only lines, curves, circles,
	// or Canvas text; game use of bm.asset() still includes it automatically.
	renderer:   { file: 'src/internal/renderer.js',     deps: [ 'core', 'utilities' ] },
	// Bitmap caching wraps only Draw.asset(), keeping all other primitives and
	// games without cache:true free from its off-screen canvas code.
	assetCache: { file: 'src/internal/asset-cache.js',   deps: [ 'renderer' ] },
	// Development helpers are never part of ordinary or jam builds.
	debug:      { file: 'src/internal/debug.js',         deps: [] , debug: true },
	// The profiler wraps final presentation so its overlay cannot affect timings.
	profile:    { file: 'src/internal/profile.js',       deps: [ 'renderer' ], debug: true },
	vignette:   { file: 'src/internal/vignette.js',     deps: [ 'renderer' ] },
	lineStyles: { file: 'src/internal/line-styles.js',  deps: [ 'renderer' ] },
	vectorText: { file: 'src/internal/vector-text.js',  deps: [ 'renderer', 'fontData' ] },
	canvasText: { file: 'src/internal/canvas-text.js',  deps: [ 'renderer' ] },
	text:       { file: 'src/internal/text.js',         deps: [ 'renderer' ] },
	// The start screen is deliberately separate so games that begin immediately
	// do not pay for its text, pointer, keyboard, or gamepad handling.
	splash:     { file: 'src/internal/splash.js',       deps: [ 'core', 'text' ] },
	scenes:     { file: 'src/internal/scenes.js',       deps: [ 'core' ] },
	menu:       { file: 'src/internal/menu.js',         deps: [ 'core', 'text', 'input' ] },
	highscores: { file: 'src/internal/highscores.js',   deps: [ 'core', 'text' ] },
	highscoresRemote: { file: 'src/internal/highscores-remote.js', deps: [ 'highscores' ] },
	font:       { file: 'src/internal/font.js',         deps: [ 'core', 'assets' ] },
	fontData:   { file: 'src/internal/font-data.js',    deps: [ 'font' ] },
	input:      { file: 'src/internal/input.js',        deps: [ 'core' ] },
	// Collision shares the utility clamp helper but does not need the unrelated
	// math module, avoiding duplicate helpers in typical renderer-based games.
	collision:  { file: 'src/internal/collision.js',    deps: [ 'core', 'utilities' ] },
	particles:  { file: 'src/internal/particles.js',    deps: [ 'core', 'renderer' ] },
	// Explosion fragments call bm.asset() directly, so retain the asset module
	// even when their parent particle module is used without shape assets.
	particlesExplode: { file: 'src/internal/particles-explode.js', deps: [ 'particles', 'assets' ] },
	audio:      { file: 'src/internal/audio.js',        deps: [ 'core' ] },
	// Music owns its small Web Audio context, keeping it optional for games that
	// need no soundtrack and independent from the short sound-effect helper.
	music:      { file: 'src/internal/music.js',        deps: [ 'core' ] },
};


/**
 * Public `bm` API roots and the module which provides each one.
 *
 * The game scanner uses this to turn `bm.Draw` and similar references into
 * module names. Core is always included separately because it creates `bm`.
 */
const API_MODULES = {
	Audio:      'audio',
	Collision:  'collision',
	Debug:      'debug',
	Draw:       'renderer',
	Font:       'font',
	Highscores: 'highscores',
	Input:      'input',
	Math:       'math',
	Music:      'music',
	Menu:       'menu',
	Particles:  'particles',
	Profile:    'profile',
	Scenes:     'scenes',
	Shapes:     'shapes',
	Splash:     'splash',
	Util:       'utilities',
	asset:      'assets',
	pulseGlow:  'renderer',
	setAlpha:  'renderer',
	setGlow:    'renderer',
	shake:      'renderer',
	screenshot: 'screenshot',
	vignette:   'vignette',
};


/**
 * Public APIs supplied by the always-included core module.
 *
 * These names are recognised during game scanning but do not add a module.
 */
const CORE_APIS = [
	'CONFIG',
	'Core',
	'frame',
	'getHeight',
	'getWidth',
	'init',
	'pointerPosition',
	'stop',
];


/**
 * Find modules needed by statically written `bm.name` references.
 *
 * Dynamic expressions such as `bm[ name ]` cannot be determined reliably,
 * so callers should use the printed unknown-API warning as a prompt to check
 * their game before submitting it.
 *
 * @param {string} source Game JavaScript source
 * @returns {{modules: string[], names: string[], unknown: string[]}}
 */
function detectGameModules( source ) {

	const names = new Set();
	const referencePattern = /\bbm\.([A-Za-z_$][\w$]*)/g;
	let match;

	// Collect each distinct top-level API root used by the game.
	while ( ( match = referencePattern.exec( source ) ) ) {
		names.add( match[ 1 ] );
	}

	const modules = new Set( [ 'core' ] );
	const unknown = [];

	for ( const name of names ) {

		if ( API_MODULES[ name ] ) {
			modules.add( API_MODULES[ name ] );
		} else if ( !CORE_APIS.includes( name ) ) {
			unknown.push( name );
		}

	}

	// Remote score methods live in a separate module so offline games omit their
	// async hooks, while game source using one is still detected automatically.
	if ( /\bbm\.Highscores\.(?:setRemoteHandlers|loadRemote|saveRemote)\b/.test( source ) ) {
		modules.add( 'highscoresRemote' );
	}

	// Asset shattering is optional within the particle feature and is detected
	// separately so games using only ordinary sparks stay smaller.
	if ( /\bbm\.Particles\.explode\b/.test( source ) ) {
		modules.add( 'particlesExplode' );
	}

	// Text backends extend bm.Draw. Generic text follows the static config choice,
	// letting a size-focused game select browser text without shipping glyph data.
	const usesGenericText = /\bbm\.(?:Draw\.(?:text|textWidth)|Menu|Highscores|Splash)\b/.test( source );
	const usesCanvasBackend = /\b(?:TEXT_RENDERER|CONFIG_TEXT_RENDERER)\s*\]?\s*(?::|=)\s*['"]canvas['"]/.test( source );

	if ( usesGenericText ) {
		modules.add( 'text' );
		modules.add( usesCanvasBackend ? 'canvasText' : 'vectorText' );
	}

	if ( /\bbm\.Draw\.(?:vectorText|vectorTextWidth)\b/.test( source ) ) {
		modules.add( 'vectorText' );
	}

	if ( /\bbm\.Draw\.(?:canvasText|canvasTextWidth)\b/.test( source ) ) {
		modules.add( 'canvasText' );
	}

	// Line styles are option-based, so recognise the fixed preset names used in
	// ordinary object literals and include the small extension automatically.
	if ( /\bstyle\s*:\s*['"](?:dashed|dotted)['"]/.test( source ) ) {
		modules.add( 'lineStyles' );
	}

	// Asset caching is also option-based. Literal cache:true use stays automatic,
	// while dynamic options may include assetCache explicitly in a custom build.
	if ( /\bcache\s*:\s*true\b/.test( source ) ) {
		modules.add( 'assetCache' );
	}

	return { modules: [ ...modules ], names: [ ...names ].sort(), unknown };

}


/**
 * Resolve requested modules into a dependency-first order.
 *
 * @param {string[]} names Requested module names
 * @returns {string[]} Module names with every dependency included once
 */
function resolveModules( names ) {

	const resolved = [];
	const visiting = new Set();
	const added = new Set();

	/** Add one module, visiting its dependencies before the module itself. */
	function add( name ) {

		if ( added.has( name ) ) return;
		if ( visiting.has( name ) ) throw new Error( `Circular module dependency: ${name}` );

		const module = MODULES[ name ];
		if ( !module ) {
			throw new Error( `Unknown module "${name}". Choices: ${Object.keys( MODULES ).join( ', ' )}` );
		}

		visiting.add( name );
		module.deps.forEach( add );
		visiting.delete( name );
		added.add( name );
		resolved.push( name );

	}

	names.forEach( add );

	return resolved;

}


/**
 * Minify selected library modules, optionally appending a game script.
 *
 * @param {string[]} requested Requested module names
 * @param {string|null} [outputFile=null] Game bundle destination, if any
 * @param {string} [gameSource=''] Game script to minify with the library
 * @param {boolean} [jamMode=false] Apply aggressive standalone jam minification
 * @returns {Promise<void>}
 */
async function build( requested, outputFile = null, gameSource = '', jamMode = false ) {

	const names = resolveModules( requested );
	const sources = await Promise.all(
		names.map( name => readFile( MODULES[ name ].file, 'utf8' ) )
	);

	// The game follows the library so its `bm` calls run after the API exists.
	if ( gameSource ) sources.push( gameSource );

	const source = sources.join( '\n\n' );
	const minified = await transform(
		source,
		{
			// Preserve browser compatibility while removing comments and shortening names.
			minify: true,
			legalComments: 'none',
			target: 'es2020',
			format: 'iife',
		}
	);

	let outputCode = minified.code;

	if ( jamMode ) {

		// This is safe only for a closed bundle: it rewrites every static custom
		// property access in the library and game together. Browser built-ins and
		// quoted properties keep their original names.
		const jammed = await terserMinify(
			outputCode,
			{
				compress: {
					passes: 3,
					toplevel: true,
				},
				mangle: {
					toplevel: true,
					properties: {
						builtins: false,
						keep_quoted: true,
						regex: /.*/,
					},
				},
				format: { comments: false },
			}
		);

		if ( !jammed.code ) throw new Error( 'Terser did not return jam-build code.' );

		outputCode = jammed.code;

	}

	if ( outputFile ) {

		// Explicit output builds need only one ready-to-ship minified script.
		await mkdir( dirname( outputFile ), { recursive: true } );
		await writeFile( outputFile, outputCode );

		const bundleType = jamMode ? 'jam bundle' : gameSource ? 'combined game bundle' : 'custom library bundle';
		console.log( `Built ${bundleType} ${outputFile}: ${names.join( ' → ' )}` );

		return;

	}

	// Standard library builds retain both readable and minified copies in dist.
	await mkdir( 'dist', { recursive: true } );
	await writeFile( 'dist/beepmicro.js', source );
	await writeFile( 'dist/beepmicro.min.js', outputCode );
	console.log( `Built beepmicro: ${names.join( ' → ' )}` );

}


/**
 * Read the value following one named command-line option.
 *
 * @param {string[]} args Command-line arguments
 * @param {string} option Option to find, such as `--game`
 * @returns {string|null} The option value or null when the option is absent
 */
function optionValue( args, option ) {

	const index = args.indexOf( option );
	if ( index < 0 ) return null;

	const value = args[ index + 1 ];
	if ( !value || value.startsWith( '--' ) ) {
		throw new Error( `Use ${option} followed by a file path.` );
	}

	return value;

}


/**
 * Decide whether an argument is an option or option value rather than a
 * requested module name.
 *
 * @param {number} index Current argument index
 * @param {number} gameOptionIndex Index of --game, or -1
 * @param {number} outputOptionIndex Index of --out, or -1
 * @returns {boolean} True when this argument is reserved by an option
 */
function isOptionArgument( index, gameOptionIndex, outputOptionIndex ) {

	return ( gameOptionIndex >= 0 && ( index === gameOptionIndex || index === gameOptionIndex + 1 ) ) ||
		( outputOptionIndex >= 0 && ( index === outputOptionIndex || index === outputOptionIndex + 1 ) );

}


const args = process.argv.slice( 2 );
const watchMode = args.includes( '--watch' );
const jamMode = args.includes( '--jam' );
const debugMode = args.includes( '--debug' );
const gameOptionIndex = args.indexOf( '--game' );
const outputOptionIndex = args.indexOf( '--out' );
const gameFile = optionValue( args, '--game' );
const outputFile = optionValue( args, '--out' );

// The old experimental flag is now the standard behaviour of --jam.
if ( args.includes( '--jam-all' ) ) throw new Error( '--jam-all is no longer needed; use --jam.' );
if ( jamMode && debugMode ) throw new Error( '--debug is for profiling and cannot be used with --jam.' );

const requested = args.filter(
	( argument, index ) => ![ '--jam', '--watch', '--debug' ].includes( argument ) && !isOptionArgument( index, gameOptionIndex, outputOptionIndex )
);


if ( gameFile ) {

	if ( !outputFile ) {
		throw new Error( 'Game builds require --out so generated bundles do not collect in dist.' );
	}

	if ( requested.length ) {
		throw new Error( 'Use either module names or --game, not both.' );
	}

	const gameSource = await readFile( gameFile, 'utf8' );
	const detected = detectGameModules( gameSource );
	if ( jamMode && detected.modules.some( name => MODULES[ name ]?.debug ) ) {
		throw new Error( 'Development helpers are unavailable in --jam builds; remove profiling calls before packaging.' );
	}
	if ( !debugMode && detected.modules.includes( 'profile' ) ) {
		throw new Error( 'bm.Profile is development-only; use --debug or remove profiling calls.' );
	}
	if ( debugMode ) detected.modules.push( 'debug' );

	console.log( `Detected bm APIs: ${detected.names.join( ', ' ) || 'none'}` );

	if ( detected.unknown.length ) {
		console.warn( `Unrecognised bm APIs (not bundled automatically): ${detected.unknown.join( ', ' )}` );
	}

	await build( detected.modules, outputFile, gameSource, jamMode );

} else {

	if ( jamMode ) throw new Error( '--jam is only available with --game.' );

	if ( requested.length && !outputFile ) {
		throw new Error( 'Custom module builds require --out so generated files do not collect in dist.' );
	}

	if ( outputFile && !requested.length ) {
		throw new Error( '--out without --game requires one or more module names.' );
	}

	await build( requested.length ? requested : Object.keys( MODULES ).filter( name => debugMode || !MODULES[ name ].debug ), outputFile );

}


if ( watchMode ) {

	let rebuilding = false;
	let rebuildQueued = false;

	/**
	 * Build again after a watched source file changes.
	 *
	 * Edits can arrive in quick succession, so one additional rebuild is queued
	 * when a change occurs while the current minification is still running.
	 *
	 * @returns {Promise<void>}
	 */
	async function rebuild() {

		if ( rebuilding ) {
			rebuildQueued = true;
			return;
		}

		rebuilding = true;

		try {

			if ( gameFile ) {

				const gameSource = await readFile( gameFile, 'utf8' );
				const detected = detectGameModules( gameSource );
				if ( jamMode && detected.modules.some( name => MODULES[ name ]?.debug ) ) {
					throw new Error( 'Development helpers are unavailable in --jam builds; remove profiling calls before packaging.' );
				}
				if ( !debugMode && detected.modules.includes( 'profile' ) ) {
					throw new Error( 'bm.Profile is development-only; use --debug or remove profiling calls.' );
				}
				if ( debugMode ) detected.modules.push( 'debug' );

				await build( detected.modules, outputFile, gameSource, jamMode );

			} else {

				await build( requested.length ? requested : Object.keys( MODULES ).filter( name => debugMode || !MODULES[ name ].debug ) );

			}

		} finally {

			rebuilding = false;

			if ( rebuildQueued ) {
				rebuildQueued = false;
				await rebuild();
			}

		}

	}

	// Polling avoids macOS recursive-watch file limits and works for game files.
	const watchedFiles = [ ...Object.values( MODULES ).map( module => module.file ) ];
	if ( gameFile ) watchedFiles.push( gameFile );

	for ( const file of watchedFiles ) {

		watchFile(
			file,
			{ interval: 250 },
			( current, previous ) => {

				if ( current.mtimeMs !== previous.mtimeMs ) rebuild();

			}
		);

	}

	console.log( `Watching ${watchedFiles.length} source file${watchedFiles.length === 1 ? '' : 's'} for changes.` );


}
