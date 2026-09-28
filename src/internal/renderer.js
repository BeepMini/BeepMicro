( function( bm ) {

	/**
	 * Vector drawing and final-frame presentation.
	 *
	 * Artwork is drawn once to a private line canvas. Each stroke creates its own
	 * normal Canvas shadow glow before its crisp line is added on top. This keeps
	 * the final presentation pass tiny while leaving solid fills clean and sharp.
	 */
	bm.Draw = {};

	let lineCanvas;
	let lineContext;
	let lineResolution = 0;
	let background = bm.CONFIG[ CONFIG_BACKGROUND ];
	let shakeAmount = 0;
	let shakeRemaining = 0;
	let glowStrength = bm.CONFIG[ CONFIG_GLOW_STRENGTH ];
	let glowTransition = null;
	let glowPulse = null;
	let drawAlpha = 1;
	let alphaTransition = null;
	let worldCullBounds;
	let screenCullBounds;


	/**
	 * Shake the final rendered frame for a short time.
	 *
	 * @param {number} [amount=6] Maximum displacement in screen pixels
	 * @param {number} [duration=0.18] Shake duration in seconds
	 * @returns {void}
	 */
	bm.shake = function( amount = 6, duration = 0.18 ) {

		// Retain the stronger of overlapping shakes instead of weakening it.
		shakeAmount = Math.max( shakeAmount, amount );
		shakeRemaining = Math.max( shakeRemaining, duration );

	};


	/**
	 * Smoothly change the global glow intensity.
	 *
	 * Strength 1 uses the configured blur and opacity values; values above 1 make
	 * glow brighter and wider, while 0 removes the bloom without hiding lines.
	 *
	 * @param {number} strength Desired glow multiplier
	 * @param {number} [duration=0] Transition time in seconds
	 * @returns {void}
	 */
	bm.setGlow = function( strength, duration = 0 ) {

		const target = normaliseGlowStrength( strength );

		glowPulse = null;

		if ( duration <= 0 ) {
			glowStrength = target;
			glowTransition = null;
			return;
		}

		glowTransition = {
			from: glowStrength,
			to: target,
			duration,
			elapsed: 0,
		};

	};


	/**
	 * Set the opacity used by all subsequently drawn vectors.
	 *
	 * Individual draw options still work: their `alpha` is multiplied by this
	 * value. This makes whole-scene fades possible without changing each asset.
	 *
	 * @param {number} alpha Global opacity from 0 to 1
	 * @param {number} [duration=0] Transition time in seconds
	 * @returns {void}
	 */
	bm.setAlpha = function( alpha, duration = 0 ) {

		const target = bm.Util.clamp( Number( alpha ) || 0, 0, 1 );

		if ( duration <= 0 ) {
			drawAlpha = target;
			alphaTransition = null;
			return;
		}

		alphaTransition = {
			from: drawAlpha,
			to: target,
			duration,
			elapsed: 0,
		};

	};


	/**
	 * Create one complete glow pulse, returning to the configured default amount.
	 *
	 * The duration covers the whole effect: the first half rises from the current
	 * strength to the peak, and the second half eases back to GLOW_STRENGTH.
	 *
	 * @param {number} strength Peak glow multiplier
	 * @param {number} [duration=1] Total pulse time in seconds
	 * @returns {void}
	 */
	bm.pulseGlow = function( strength, duration = 1 ) {

		glowTransition = null;

		if ( duration <= 0 ) {
			glowStrength = normaliseGlowStrength( strength );
			glowPulse = null;
			return;
		}

		glowPulse = {
			from: glowStrength,
			peak: normaliseGlowStrength( strength ),
			duration,
			elapsed: 0,
		};

	};


	/**
	 * Return a safe non-negative glow multiplier.
	 *
	 * @param {number} strength Requested glow strength
	 * @returns {number} Safe glow strength
	 * @private
	 */
	function normaliseGlowStrength( strength ) {

		return Math.max( 0, Number( strength ) || 0 );

	}

	/**
	 * Interpolate an animation amount without a sharp start or end.
	 *
	 * @param {number} amount Linear animation progress
	 * @returns {number} Smooth progress constrained from 0 to 1
	 * @private
	 */
	function easeGlow( amount ) {

		const value = bm.Util.clamp( amount, 0, 1 );

		return value * value * ( 3 - 2 * value );

	}


	/**
	 * Interpolate two glow values without requiring the optional math module.
	 *
	 * @param {number} from Starting value
	 * @param {number} to Ending value
	 * @param {number} amount Interpolation progress
	 * @returns {number} Interpolated value
	 * @private
	 */
	function lerpGlow( from, to, amount ) {

		return from + ( to - from ) * amount;

	}


	/**
	 * Advance a requested glow transition using real display-frame time.
	 *
	 * @param {number} deltaTime Elapsed display-frame time in seconds
	 * @returns {void}
	 * @private
	 */
	function updateGlow( deltaTime ) {

		if ( glowTransition ) {
			glowTransition.elapsed += deltaTime;
			const amount = easeGlow( glowTransition.elapsed / glowTransition.duration );

			glowStrength = lerpGlow( glowTransition.from, glowTransition.to, amount );

			if ( amount === 1 ) glowTransition = null;
		}

		if ( glowPulse ) {
			glowPulse.elapsed += deltaTime;
			const halfDuration = glowPulse.duration / 2;
			const isRising = glowPulse.elapsed <= halfDuration;
			const phaseAmount = isRising
				? easeGlow( glowPulse.elapsed / halfDuration )
				: easeGlow( ( glowPulse.elapsed - halfDuration ) / halfDuration );

			glowStrength = isRising
				? lerpGlow( glowPulse.from, glowPulse.peak, phaseAmount )
				: lerpGlow( glowPulse.peak, bm.CONFIG[ CONFIG_GLOW_STRENGTH ], phaseAmount );

			if ( glowPulse.elapsed >= glowPulse.duration ) {
				glowStrength = bm.CONFIG[ CONFIG_GLOW_STRENGTH ];
				glowPulse = null;
			}
		}

	}


	/**
	 * Advance a requested global-opacity transition using display-frame time.
	 *
	 * @param {number} deltaTime Elapsed display-frame time in seconds
	 * @returns {void}
	 * @private
	 */
	function updateAlpha( deltaTime ) {

		if ( !alphaTransition ) return;

		alphaTransition.elapsed += deltaTime;
		const amount = easeGlow( alphaTransition.elapsed / alphaTransition.duration );

		drawAlpha = lerpGlow( alphaTransition.from, alphaTransition.to, amount );

		if ( amount === 1 ) alphaTransition = null;

	}


	/**
	 * Return the active camera zoom for world or fixed-screen artwork.
	 *
	 * A single helper keeps drawing, culling, and stroke thickness in agreement
	 * while allowing the minifier to share their otherwise repeated validation.
	 *
	 * @param {boolean} [screen=false] Whether the caller draws fixed UI space
	 * @returns {number} Safe positive world-camera zoom
	 * @private
	 */
	function cameraZoom( screen = false ) {

		return screen ? 1 : Math.max( .01, Number( bm.CONFIG[ CONFIG_ZOOM ] ) || 1 );

	}


	/**
	 * Create or resize the off-screen vector layer to match the game canvas.
	 *
	 * @returns {CanvasRenderingContext2D} Context used for vector commands
	 * @private
	 */
	function ensureLineLayer( screen = false ) {

		const canvas = bm.Core.canvas;
		const resolution = bm.Core.resolution || 1;
		const zoom = cameraZoom( screen );

		if ( !lineCanvas ) {
			lineCanvas = document.createElement( 'canvas' );
		}

		if ( lineCanvas.width !== canvas.width || lineCanvas.height !== canvas.height || lineResolution !== resolution ) {

			lineCanvas.width = canvas.width;
			lineCanvas.height = canvas.height;
			lineContext = lineCanvas.getContext( '2d' );
			lineContext.lineCap = 'round';
			lineContext.lineJoin = 'round';
			lineResolution = resolution;

		}

		// Screen-space drawing skips the world-camera transform for fixed UI.
		lineContext.setTransform(
			resolution * zoom,
			0,
			0,
			resolution * zoom,
			canvas.width * ( 1 - zoom ) / 2,
			canvas.height * ( 1 - zoom ) / 2
		);

		return lineContext;

	}


	/**
	 * Clear the private vector layer and set the next frame's background colour.
	 *
	 * @param {string} [colour=bm.CONFIG[CONFIG_BACKGROUND]] CSS background colour
	 * @returns {void}
	 */
	bm.Draw.clear = function( colour = bm.CONFIG[ CONFIG_BACKGROUND ] ) {

		const context = ensureLineLayer();

		background = colour;
		// The logical viewport is unchanged for every primitive in this render.
		// Cache both coordinate spaces here so culling needs only comparisons.
		cacheCullBounds();
		cacheCullBounds( true );
		context.save();
		context.setTransform( 1, 0, 0, 1, 0, 0 );
		context.clearRect( 0, 0, lineCanvas.width, lineCanvas.height );
		context.restore();

	};


	/**
	 * Save and configure a context for drawing one vector primitive.
	 *
	 * Keeping the common stroke state here makes assets, lines and circles behave
	 * consistently. The caller must restore the context once its drawing is done.
	 *
	 * @param {CanvasRenderingContext2D} context Target line-layer context
	 * @param {Object} options Vector draw options
	 * @param {string} [options.colour='#ffffff'] Preferred stroke colour
	 * @param {string} [options.color] American spelling alias for colour
	 * @param {string|false} [options.stroke] Stroke-colour alias; false hides the outline
	 * @param {number} [options.width=bm.CONFIG[CONFIG_LINE_WIDTH]] Stroke width in pixels
	 * @param {number} [options.alpha=1] Opacity from 0 to 1
	 * @returns {void}
	 * @private
	 */
	function prepareLineContext( context, options ) {

		const zoom = cameraZoom( options.screen );

		context.save();
		context.strokeStyle = ( options.colour ?? options.color ?? options.stroke ?? '#ffffff' ) || 'transparent';
		// Camera zoom changes world geometry, but vector strokes retain their
		// configured screen-pixel thickness just as they do for asset scaling.
		context.lineWidth = ( options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ] ) / zoom;
		context.globalAlpha = ( options.alpha ?? 1 ) * drawAlpha;
		// Fills must remain normal. The glow and final sharp-stroke passes choose
		// their individual blend modes after any fill has been painted.
		context.globalCompositeOperation = 'source-over';

	}


	/**
	 * Paint one Canvas drawing operation's shadow glow and then its crisp version.
	 *
	 * Canvas shadows are generated as the stroke is drawn, eliminating the old
	 * full-canvas blur passes. It is shared by paths, dots, and browser text so
	 * their glow state cannot drift apart. Both passes use ordinary transparency,
	 * which is substantially faster than blend modes on slower hardware.
	 *
	 * @param {CanvasRenderingContext2D} context Configured vector-layer context
	 * @param {Object} options Original vector draw options
	 * @param {string|CanvasGradient|CanvasPattern} colour Default glow colour
	 * @param {Function} draw Canvas operation to perform for each pass
	 * @returns {void}
	 * @private
	 */
	function drawWithGlow( context, options, colour, draw ) {

		const alpha = context.globalAlpha;
		const glowAmount = alpha * bm.CONFIG[ CONFIG_GLOW_ALPHA ] * glowStrength;
		// Omitted glow follows the line colour; a CSS colour overrides only the
		// shadow, while false is useful for quiet HUD and background artwork.
		if ( options.glow !== false && glowAmount > 0 ) {
			context.globalCompositeOperation = 'source-over';
			context.shadowColor = options.glow || colour;
			context.shadowBlur = bm.CONFIG[ CONFIG_GLOW_BLUR ] * Math.max( .2, Math.sqrt( glowStrength ) );

			// Canvas clamps alpha at one. Repeating only the glow pass lets strengths
			// above one become brighter as well as wider without affecting crisp art.
			for ( let amount = glowAmount; amount > 0; amount-- ) {
				context.globalAlpha = Math.min( 1, amount );
				draw();
			}
		}

		context.shadowBlur = 0;
		context.shadowColor = 'transparent';
		context.globalAlpha = alpha;
		context.globalCompositeOperation = 'source-over';
		draw();

	}


	/**
	 * Cache a logical culling rectangle for the current render.
	 *
	 * Render code normally begins with Draw.clear(), making this a once-per-frame
	 * calculation rather than repeated work for every submitted primitive.
	 *
	 * @param {boolean} [screen=false] Whether to cache fixed screen-space bounds
	 * @returns {void}
	 * @private
	 */
	function cacheCullBounds( screen = false ) {

		const zoom = cameraZoom( screen );
		const buffer = bm.CONFIG[ CONFIG_CULL_BUFFER ];
		const centreX = bm.Core.width / 2;
		const centreY = bm.Core.height / 2;
		const bounds = [
			centreX - centreX / zoom - buffer,
			centreY - centreY / zoom - buffer,
			centreX + centreX / zoom + buffer,
			centreY + centreY / zoom + buffer,
		];

		if ( screen ) screenCullBounds = bounds;
		else worldCullBounds = bounds;

	}


	/**
	 * Return whether a logical rectangular area overlaps the cached visible canvas.
	 *
	 * A small configurable margin avoids popping when fast objects approach an
	 * edge, while making off-screen draw calls nearly free.
	 *
	 * @param {number} left Left edge in logical coordinates
	 * @param {number} top Top edge in logical coordinates
	 * @param {number} right Right edge in logical coordinates
	 * @param {number} bottom Bottom edge in logical coordinates
	 * @returns {boolean} True when the area should be drawn
	 * @private
	 */
	function isVisible( left, top, right, bottom, screen = false ) {

		let bounds = screen ? screenCullBounds : worldCullBounds;

		// Keep direct one-off drawing usable even when the caller has not cleared.
		if ( !bounds ) {
			cacheCullBounds( screen );
			bounds = screen ? screenCullBounds : worldCullBounds;
		}

		return right >= bounds[ 0 ] && bottom >= bounds[ 1 ]
			&& left <= bounds[ 2 ] && top <= bounds[ 3 ];

	}


	/**
	 * Return the logical half-width occupied by a fixed-screen-pixel stroke.
	 *
	 * World-camera zoom changes geometry space while line widths stay fixed on
	 * screen, so culling needs the inverse zoom just as drawing does.
	 *
	 * @param {Object} [options={}] Vector draw options
	 * The extra logical pixel protects edge cases from fractional transforms and
	 * Canvas rasterisation, even when a game uses a small global cull buffer.
	 *
	 * @returns {number} Stroke extent beyond the path in logical coordinates
	 * @private
	 */
	function cullPadding( options = {} ) {

		return Math.abs( options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ] ) / cameraZoom( options.screen ) / 2 + 1;

	}


	/**
	 * Provide optional renderer modules with the private crisp-line context.
	 *
	 * The leading underscore marks these helpers as internal build-module glue,
	 * rather than stable game-facing APIs.
	 *
	 * @returns {CanvasRenderingContext2D} Active line-layer context
	 * @private
	 */
	bm.Draw._getLineContext = function( options = {} ) {

		return ensureLineLayer( options.screen );

	};


	/**
	 * Apply the standard vector colour, alpha and blend settings to a context.
	 *
	 * @param {CanvasRenderingContext2D} context Target line-layer context
	 * @param {Object} options Standard draw options
	 * @returns {void}
	 * @private
	 */
	bm.Draw._prepareLineContext = prepareLineContext;
	bm.Draw._drawWithGlow = drawWithGlow;


	/**
	 * Check an asset against the same conservative bounds used by normal drawing.
	 *
	 * Optional renderer extensions reuse this instead of duplicating camera-aware
	 * culling logic, keeping cached and uncached assets visually identical.
	 *
	 * @param {Object} asset Native vector asset
	 * @param {number} x World horizontal position
	 * @param {number} y World vertical position
	 * @param {Object} [options={}] Asset draw options
	 * @returns {boolean} True when the asset should be drawn
	 * @private
	 */
	function assetVisible( asset, x, y, options = {} ) {

		const scale = options.scale || 1;
		// Hand-authored asset objects without the cached radius stay drawable.
		const radius = ( asset.radius ?? Infinity ) * Math.abs( scale ) + cullPadding( options );

		return isVisible( x - radius, y - radius, x + radius, y + radius, options.screen );

	}


	/** Internal extension hook for camera-aware native-asset culling. */
	bm.Draw._assetVisible = assetVisible;


	/**
	 * Draw a native vector asset.
	 *
	 * @param {Object} asset Asset created by bm.asset()
	 * @param {number} x World horizontal position
	 * @param {number} y World vertical position
	 * @param {Object} [options={}] Draw options
	 * @param {number} [options.scale=1] Asset scale
	 * @param {number} [options.angle=0] Rotation in radians
	 * @param {string} [options.colour='#ffffff'] Preferred stroke colour
	 * @param {string} [options.color] American spelling alias for colour
	 * @param {string|false} [options.stroke] Stroke-colour alias; false draws only the fill
	 * @param {number} [options.width=bm.CONFIG[CONFIG_LINE_WIDTH]] Screen-pixel stroke width
	 * @param {number} [options.alpha=1] Opacity from 0 to 1
	 * @param {string} [options.fill] Fill colour for closed paths
	 * @param {boolean} [options.forceFill=false] Fill open paths by closing them visually
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @param {boolean} [options.cache=false] Use the optional natural-scale bitmap cache
	 * @returns {void}
	 */
	bm.Draw.asset = function( asset, x, y, options = {} ) {

		const scale = options.scale || 1;

		if ( !assetVisible( asset, x, y, options ) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.translate( x, y );
		context.rotate( options.angle || 0 );
		context.scale( scale, scale );
		context.translate( -asset.originX, -asset.originY );

		// Canvas scales line width with coordinates. Divide to keep pixel width fixed.
		context.lineWidth /= Math.abs( scale );

		strokePaths( context, asset.paths, options.fill, options.forceFill, options );

		context.restore();

	};


	/**
	 * Draw all valid paths using the supplied current canvas state.
	 *
	 * @param {CanvasRenderingContext2D} context Target context
	 * @param {number[][][]} paths Vector paths with straight or quadratic segments
	 * @param {string} [fill] Optional fill colour for closed paths
	 * @param {boolean} [forceFill=false] Fill open paths by closing them visually
	 * @param {Object} options Original vector draw options
	 * @returns {void}
	 * @private
	 */
	function strokePaths( context, paths, fill, forceFill = false, options = {} ) {

		for ( const path of paths ) {

			// Empty paths intentionally draw nothing, which is useful for space glyphs.
			if ( path.length === 0 ) continue;

			if ( path.length === 1 ) {
				if ( options.stroke === false ) continue;

				// Canvas does not reliably display a zero-length stroke. Draw a filled
				// round dot instead, with a diameter 1.5× the active line width. This
				// keeps punctuation clear at small font sizes and dots easy to see.
				const dotWidth = context.lineWidth * 1.5;

				context.beginPath();
				context.arc( path[ 0 ][ 0 ], path[ 0 ][ 1 ], dotWidth / 2, 0, Math.PI * 2 );
				// A dot represents a zero-length stroke, so it must retain the stroke
				// colour even when its containing asset uses a separate fill colour.
				// This also keeps dots visible on force-filled assets.
				context.fillStyle = context.strokeStyle;
				drawWithGlow( context, options, context.fillStyle, () => context.fill() );
				continue;
			}

			context.beginPath();
			context.moveTo( path[ 0 ][ 0 ], path[ 0 ][ 1 ] );

			for ( let index = 1; index < path.length; index++ ) {
				const segment = path[ index ];

				if ( segment.length === 4 ) {
					context.quadraticCurveTo( segment[ 0 ], segment[ 1 ], segment[ 2 ], segment[ 3 ] );
				} else {
					context.lineTo( segment[ 0 ], segment[ 1 ] );
				}
			}

			const firstPoint = path[ 0 ];
			const lastPoint = path[ path.length - 1 ];
			const lastX = lastPoint.length === 4 ? lastPoint[ 2 ] : lastPoint[ 0 ];
			const lastY = lastPoint.length === 4 ? lastPoint[ 3 ] : lastPoint[ 1 ];
			const isClosed = Math.abs( firstPoint[ 0 ] - lastX ) < .0001
				&& Math.abs( firstPoint[ 1 ] - lastY ) < .0001;

			// Open artwork normally stays open. forceFill deliberately closes only the
			// filled area, leaving the original stroke path unchanged.
			if ( fill && ( isClosed || forceFill ) ) {
				// A preceding stroke must never affect this path's normal fill.
				context.globalCompositeOperation = 'source-over';
				context.fillStyle = fill;
				context.fill();
			}

			if ( options.stroke !== false ) drawWithGlow( context, options, context.strokeStyle, () => context.stroke() );

		}

	}


	/**
	 * Draw a line primitive into the glowing vector layer.
	 *
	 * @param {number} x1 Line start horizontal position
	 * @param {number} y1 Line start vertical position
	 * @param {number} x2 Line end horizontal position
	 * @param {number} y2 Line end vertical position
	 * @param {Object} [options={}] Stroke options; colour, color, and stroke are accepted
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @returns {void}
	 */
	bm.Draw.line = function( x1, y1, x2, y2, options = {} ) {

		const padding = cullPadding( options );

		if ( !isVisible( Math.min( x1, x2 ) - padding, Math.min( y1, y2 ) - padding, Math.max( x1, x2 ) + padding, Math.max( y1, y2 ) + padding, options.screen ) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.beginPath();
		context.moveTo( x1, y1 );
		context.lineTo( x2, y2 );
		if ( options.stroke !== false ) drawWithGlow( context, options, context.strokeStyle, () => context.stroke() );
		context.restore();

	};


	/**
	 * Draw a quadratic Bezier curve into the glowing vector layer.
	 *
	 * The control point pulls the otherwise straight line towards itself. Curves
	 * share line options, zoom, culling, screen-space UI drawing, and glow with
	 * `bm.Draw.line()`. The whole curve remains within the three supplied points,
	 * so their bounding box is a safe and compact culling bound.
	 *
	 * @param {number} x1 Curve start horizontal position
	 * @param {number} y1 Curve start vertical position
	 * @param {number} controlX Horizontal control-point position
	 * @param {number} controlY Vertical control-point position
	 * @param {number} x2 Curve end horizontal position
	 * @param {number} y2 Curve end vertical position
	 * @param {Object} [options={}] Stroke options accepted by bm.Draw.line()
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @returns {void}
	 */
	bm.Draw.curve = function( x1, y1, controlX, controlY, x2, y2, options = {} ) {

		const padding = cullPadding( options );

		if ( !isVisible(
			Math.min( x1, controlX, x2 ) - padding,
			Math.min( y1, controlY, y2 ) - padding,
			Math.max( x1, controlX, x2 ) + padding,
			Math.max( y1, controlY, y2 ) + padding,
			options.screen
		) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.beginPath();
		context.moveTo( x1, y1 );
		context.quadraticCurveTo( controlX, controlY, x2, y2 );
		if ( options.stroke !== false ) drawWithGlow( context, options, context.strokeStyle, () => context.stroke() );
		context.restore();

	};


	/**
	 * Draw a circle primitive into the glowing vector layer.
	 *
	 * @param {number} x Circle centre horizontal position
	 * @param {number} y Circle centre vertical position
	 * @param {number} radius Circle radius
	 * @param {Object} [options={}] Stroke options; colour, color, and stroke are accepted
	 * @param {string} [options.fill] Interior fill colour
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @returns {void}
	 */
	bm.Draw.circle = function( x, y, radius, options = {} ) {

		const paddedRadius = radius + cullPadding( options );

		if ( !isVisible( x - paddedRadius, y - paddedRadius, x + paddedRadius, y + paddedRadius, options.screen ) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.beginPath();
		context.arc( x, y, radius, 0, Math.PI * 2 );

		if ( options.fill ) {
			context.fillStyle = options.fill;
			context.fill();
		}

		if ( options.stroke !== false ) drawWithGlow( context, options, context.strokeStyle, () => context.stroke() );
		context.restore();

	};


	/**
	 * Present the completed vector layer and its solid background to the canvas.
	 *
	 * @returns {void}
	 */
	bm.Draw.present = function() {

		if ( !lineCanvas ) return;

		const context = bm.Core.ctx;
		const resolution = bm.Core.resolution || 1;

		updateGlow( bm.Core.renderDeltaTime || 0 );
		updateAlpha( bm.Core.renderDeltaTime || 0 );

		const isShaking = shakeRemaining > 0;
		const offsetX = isShaking ? bm.Util.random( -shakeAmount, shakeAmount ) * resolution : 0;
		const offsetY = isShaking ? bm.Util.random( -shakeAmount, shakeAmount ) * resolution : 0;

		context.save();

		context.globalCompositeOperation = 'source-over';
		context.globalAlpha = 1;
		context.filter = 'none';

		context.clearRect( 0, 0, bm.Core.canvas.width, bm.Core.canvas.height );

		context.translate( offsetX, offsetY );

		// Draw beyond the visible edge so a shaken background does not reveal gaps.
		context.fillStyle = background;

		context.fillRect(
			-shakeAmount,
			-shakeAmount,
			bm.Core.canvas.width + shakeAmount * 2,
			bm.Core.canvas.height + shakeAmount * 2
		);

		// Glow has already been created while each vector was stroked, so presenting
		// a frame is now one direct copy rather than several full-canvas blur passes.
		context.filter = 'none';
		context.globalCompositeOperation = 'source-over';
		context.globalAlpha = 1;

		context.drawImage( lineCanvas, 0, 0 );

		context.restore();

		// Shake is a visual effect, so it follows real render time rather than the
		// fixed game-update clock. This keeps it the same duration on 60Hz and 120Hz displays.
		shakeRemaining = Math.max( 0, shakeRemaining - ( bm.Core.renderDeltaTime || 0 ) );

		if ( !shakeRemaining ) {
			shakeAmount = 0;
		}

	};

} )( bm );
