( function( bm ) {

	/**
	 * Lightweight vector particles.
	 *
	 * Particles use ordinary vector assets and renderer options rather than a
	 * separate visual format. This keeps effects small and visually consistent.
	 */
	bm.Particles = {};

	const particles = [];


	/**
	 * Add one configurable vector particle.
	 *
	 * @param {Object} particle Particle properties
	 * @returns {void}
	 */
	bm.Particles.add = function( particle ) {

		const nextParticle = {
			life: 0.5,
			age: 0,
			vx: 0,
			vy: 0,
			angle: 0,
			spin: 0,
			scale: 1,
			endScale: 0,
			...particle,
		};

		// Remember the original scale so update() can interpolate towards endScale.
		nextParticle.startScale = nextParticle.scale;
		particles.push( nextParticle );

	};


	/**
	 * Advance all active particles and remove expired ones.
	 *
	 * @param {number} deltaTime Elapsed time in seconds
	 * @returns {void}
	 */
	bm.Particles.update = function( deltaTime ) {

		for ( let index = particles.length - 1; index >= 0; index-- ) {

			const particle = particles[ index ];

			particle.age += deltaTime;
			particle.x += particle.vx * deltaTime;
			particle.y += particle.vy * deltaTime;
			particle.angle += particle.spin * deltaTime;
			// Keep this tiny interpolation local so ordinary particles do not need
			// to pull the otherwise optional math module into a jam build.
			particle.scale = particle.startScale + ( particle.endScale - particle.startScale ) * particle.age / particle.life;

			if ( particle.age >= particle.life ) {
				particles.splice( index, 1 );
			}

		}

	};


	/**
	 * Draw every active particle through the normal vector renderer.
	 *
	 * Optional offsets let particles remain in world coordinates while a camera
	 * scrolls the view. Existing `bm.Particles.draw()` calls remain unchanged.
	 *
	 * @param {number} [offsetX=0] Horizontal camera offset to subtract
	 * @param {number} [offsetY=0] Vertical camera offset to subtract
	 * @returns {void}
	 */
	bm.Particles.draw = function( offsetX = 0, offsetY = 0 ) {

		for ( const particle of particles ) {

			bm.Draw.asset(
				particle.asset,
				particle.x - offsetX,
				particle.y - offsetY,
				{
					...particle,
					alpha: 1 - particle.age / particle.life,
				}
			);

		}

	};


	/**
	 * Remove every active particle.
	 *
	 * @returns {void}
	 */
	bm.Particles.clear = function() {

		particles.length = 0;

	};


	/**
	 * Number of active particles.
	 *
	 * @type {number}
	 */
	Object.defineProperty(
		bm.Particles,
		'count',
		{
			get() {

				return particles.length;

			},
		}
	);

} )( bm );
