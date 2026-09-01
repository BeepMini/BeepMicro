( function( bm ) {

	/**
	 * Optional vector-asset shattering for the base particle module.
	 *
	 * Keeping this effect separate lets games with ordinary spark particles omit
	 * the segment extraction and asset-creation code from their jam bundle.
	 */
	/**
	 * Break every line segment in an asset into its own spinning particle.
	 *
	 * @param {Object} asset Native vector asset to shatter
	 * @param {number} x World horizontal position
	 * @param {number} y World vertical position
	 * @param {Object} [options={}] Particle settings overriding the defaults
	 * @returns {void}
	 */
	bm.Particles.explode = function( asset, x, y, options = {} ) {

		const settings = {
			life: 0.7,
			speed: 110,
			spin: 8,
			scale: 1,
			endScale: 0.15,
			...options,
		};

		for ( const path of asset.paths ) {

			for ( let index = 1; index < path.length; index++ ) {

				const previous = path[ index - 1 ];
				const segment = path[ index ];
				const start = previous.length === 4 ? [ previous[ 2 ], previous[ 3 ] ] : previous;
				const end = segment.length === 4 ? [ segment[ 2 ], segment[ 3 ] ] : segment;
				const middleX = ( start[ 0 ] + end[ 0 ] ) / 2 - asset.originX;
				const middleY = ( start[ 1 ] + end[ 1 ] ) / 2 - asset.originY;

				// Centre each line segment on itself so it spins naturally in flight.
				const particleSegment = segment.length === 4
					? [
						segment[ 0 ] - asset.originX - middleX,
						segment[ 1 ] - asset.originY - middleY,
						end[ 0 ] - asset.originX - middleX,
						end[ 1 ] - asset.originY - middleY,
					]
					: [ end[ 0 ] - asset.originX - middleX, end[ 1 ] - asset.originY - middleY ];
				const particle = bm.asset(
					[ [
						[ start[ 0 ] - asset.originX - middleX, start[ 1 ] - asset.originY - middleY ],
						particleSegment,
					] ]
				);

				const direction = bm.Util.random( 0, Math.PI * 2 );
				const speed = bm.Util.random( settings.speed * 0.45, settings.speed );

				bm.Particles.add(
					{
						...settings,
						asset: particle,
						x: x + middleX,
						y: y + middleY,
						vx: Math.cos( direction ) * speed,
						vy: Math.sin( direction ) * speed,
						spin: bm.Util.random( -settings.spin, settings.spin ),
					}
				);

			}

		}

	};

} )( bm );
