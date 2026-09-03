( function( bm ) {

	/**
	 * Vector drawing and final-frame presentation.
	 *
	 * Artwork is first drawn to a private line canvas. The visible canvas then
	 * receives several blurred screen-blended copies followed by the sharp lines.
	 * This makes glow automatic and keeps every asset visually consistent.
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

		const target = normaliseAlpha( alpha );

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
	 * Return a safe opacity value without allowing invisible negative drawing.
	 *
	 * @param {number} alpha Requested opacity
	 * @returns {number} Opacity constrained from 0 to 1
	 * @private
	 */
	function normaliseAlpha( alpha ) {

		return bm.Util.clamp( Number( alpha ) || 0, 0, 1 );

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
	 * Create or resize the off-screen line layer to match the game canvas.
	 *
	 * @returns {CanvasRenderingContext2D} Context used for vector commands
	 * @private
	 */
	function ensureLineLayer( screen = false ) {

		const canvas = bm.Core.canvas;
		const resolution = bm.Core.resolution || 1;
		const zoom = screen ? 1 : Math.max( .01, Number( bm.CONFIG[ CONFIG_ZOOM ] ) || 1 );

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
		context.save();
		context.setTransform( 1, 0, 0, 1, 0, 0 );
		context.clearRect( 0, 0, lineCanvas.width, lineCanvas.height );
		context.restore();

	};


	/**
	 * Save and configure a context for drawing one crisp vector primitive.
	 *
	 * Keeping the common stroke state here makes assets, lines and circles behave
	 * consistently. The caller must restore the context once its drawing is done.
	 *
	 * @param {CanvasRenderingContext2D} context Target line-layer context
	 * @param {Object} options Vector draw options
	 * @param {string} [options.colour='#ffffff'] Stroke colour
	 * @param {number} [options.width=bm.CONFIG[CONFIG_LINE_WIDTH]] Stroke width in pixels
	 * @param {number} [options.alpha=1] Opacity from 0 to 1
	 * @param {boolean} [options.additive=false] Use lighter blend mode
	 * @returns {void}
	 * @private
	 */
	function prepareLineContext( context, options ) {

		const zoom = options.screen ? 1 : Math.max( .01, Number( bm.CONFIG[ CONFIG_ZOOM ] ) || 1 );

		context.save();
		context.strokeStyle = options.colour || '#ffffff';
		// Camera zoom changes world geometry, but vector strokes retain their
		// configured screen-pixel thickness just as they do for asset scaling.
		context.lineWidth = ( options.width ?? bm.CONFIG[ CONFIG_LINE_WIDTH ] ) / zoom;
		context.globalAlpha = ( options.alpha ?? 1 ) * drawAlpha;
		context.globalCompositeOperation = options.additive ? 'lighter' : 'source-over';

	}


	/**
	 * Return whether a logical rectangular area overlaps the visible canvas.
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

		const buffer = bm.CONFIG[ CONFIG_CULL_BUFFER ];
		const zoom = screen ? 1 : Math.max( .01, Number( bm.CONFIG[ CONFIG_ZOOM ] ) || 1 );
		const halfWidth = bm.Core.width / zoom / 2;
		const halfHeight = bm.Core.height / zoom / 2;
		const centreX = bm.Core.width / 2;
		const centreY = bm.Core.height / 2;

		return right >= centreX - halfWidth - buffer && bottom >= centreY - halfHeight - buffer
			&& left <= centreX + halfWidth + buffer && top <= centreY + halfHeight + buffer;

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


	/**
	 * Draw a native vector asset.
	 *
	 * @param {Object} asset Asset created by bm.asset()
	 * @param {number} x World horizontal position
	 * @param {number} y World vertical position
	 * @param {Object} [options={}] Draw options
	 * @param {number} [options.scale=1] Asset scale
	 * @param {number} [options.angle=0] Rotation in radians
	 * @param {string} [options.colour='#ffffff'] Stroke colour
	 * @param {number} [options.width=bm.CONFIG[CONFIG_LINE_WIDTH]] Screen-pixel stroke width
	 * @param {number} [options.alpha=1] Opacity from 0 to 1
	 * @param {string} [options.fill] Fill colour for closed paths
	 * @param {boolean} [options.forceFill=false] Fill open paths by closing them visually
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @param {boolean} [options.additive=false] Use lighter blend mode on the line layer
	 * @returns {void}
	 */
	bm.Draw.asset = function( asset, x, y, options = {} ) {

		const scale = options.scale || 1;
		// Hand-authored asset objects without the cached radius stay drawable.
		const radius = ( asset.radius ?? Infinity ) * Math.abs( scale );

		if ( !isVisible( x - radius, y - radius, x + radius, y + radius, options.screen ) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.translate( x, y );
		context.rotate( options.angle || 0 );
		context.scale( scale, scale );
		context.translate( -asset.originX, -asset.originY );

		// Canvas scales line width with coordinates. Divide to keep pixel width fixed.
		context.lineWidth /= Math.abs( scale );

		strokePaths( context, asset.paths, options.fill, options.forceFill );

		context.restore();

	};


	/**
	 * Draw all valid paths using the supplied current canvas state.
	 *
	 * @param {CanvasRenderingContext2D} context Target context
	 * @param {number[][][]} paths Vector paths with straight or quadratic segments
	 * @param {string} [fill] Optional fill colour for closed paths
	 * @param {boolean} [forceFill=false] Fill open paths by closing them visually
	 * @returns {void}
	 * @private
	 */
	function strokePaths( context, paths, fill, forceFill = false ) {

		for ( const path of paths ) {

			// Empty paths intentionally draw nothing, which is useful for space glyphs.
			if ( path.length === 0 ) continue;

			if ( path.length === 1 ) {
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
				context.fill();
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
				context.fillStyle = fill;
				context.fill();
			}

			context.stroke();

		}

	}


	/**
	 * Draw a line primitive into the glowing vector layer.
	 *
	 * @param {number} x1 Line start horizontal position
	 * @param {number} y1 Line start vertical position
	 * @param {number} x2 Line end horizontal position
	 * @param {number} y2 Line end vertical position
	 * @param {Object} [options={}] Stroke options
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @returns {void}
	 */
	bm.Draw.line = function( x1, y1, x2, y2, options = {} ) {

		if ( !isVisible( Math.min( x1, x2 ), Math.min( y1, y2 ), Math.max( x1, x2 ), Math.max( y1, y2 ), options.screen ) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.beginPath();
		context.moveTo( x1, y1 );
		context.lineTo( x2, y2 );
		context.stroke();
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

		if ( !isVisible(
			Math.min( x1, controlX, x2 ),
			Math.min( y1, controlY, y2 ),
			Math.max( x1, controlX, x2 ),
			Math.max( y1, controlY, y2 ),
			options.screen
		) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.beginPath();
		context.moveTo( x1, y1 );
		context.quadraticCurveTo( controlX, controlY, x2, y2 );
		context.stroke();
		context.restore();

	};


	/**
	 * Draw a circle primitive into the glowing vector layer.
	 *
	 * @param {number} x Circle centre horizontal position
	 * @param {number} y Circle centre vertical position
	 * @param {number} radius Circle radius
	 * @param {Object} [options={}] Stroke options
	 * @param {string} [options.fill] Interior fill colour
	 * @param {boolean} [options.screen=false] Ignore world-camera zoom for UI drawing
	 * @returns {void}
	 */
	bm.Draw.circle = function( x, y, radius, options = {} ) {

		if ( !isVisible( x - radius, y - radius, x + radius, y + radius, options.screen ) ) return;

		const context = ensureLineLayer( options.screen );

		prepareLineContext( context, options );
		context.beginPath();
		context.arc( x, y, radius, 0, Math.PI * 2 );

		if ( options.fill ) {
			context.fillStyle = options.fill;
			context.fill();
		}

		context.stroke();
		context.restore();

	};


	/**
	 * Composite the blurry glow layers and crisp line layer to the visible canvas.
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

		// Several blur radii create a bright close halo and a wider soft bloom.
		context.globalCompositeOperation = 'screen';
		context.globalAlpha = Math.min( 1, bm.CONFIG[ CONFIG_GLOW_ALPHA ] * glowStrength );

		if ( context.globalAlpha > 0 ) {
			for ( const blur of bm.CONFIG[ CONFIG_GLOW_BLURS ] ) {
				// Wider glow uses a square-root curve so high strengths remain attractive
				// rather than becoming an impractically soft full-screen blur.
				context.filter = `blur(${blur * resolution * Math.max( .2, Math.sqrt( glowStrength ) )}px)`;

				context.drawImage( lineCanvas, 0, 0 );

			}

		}

		// Draw the original artwork sharply over the glow.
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
