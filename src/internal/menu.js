( function( bm ) {

	/**
	 * Small reusable menus for scene-driven title and pause screens.
	 *
	 * A menu deliberately stores no global state: create one menu for each screen
	 * that needs it, then call its update() and render() methods from that scene.
	 */
	bm.Menu = {};


	/**
	 * Create a keyboard- and gamepad-friendly vertical menu.
	 *
	 * The default `up`, `down`, and `select` actions work immediately with arrow
	 * keys/WASD and D-pad/left stick/A; games may replace any action binding when
	 * needed.
	 *
	 * @param {(string|Object)[]} items Menu labels or item objects
	 * @param {string} [items[].label] Label shown for an item object
	 * @param {Function} [items[].select] Callback when the item is selected
	 * @param {Object} [options={}] Display and input options
	 * @param {number} [options.x=320] Horizontal menu centre
	 * @param {number} [options.y=240] Vertical position of the first item
	 * @param {number} [options.lineHeight=28] Space between menu items
	 * @param {number} [options.size=18] Label size in pixels
	 * @param {string} [options.colour='#77e8ff'] Unselected label colour
	 * @param {string} [options.selectedColour='#ffffff'] Selected label colour
	 * @param {string} [options.marker='>'] Selected-item marker, drawn beside its label
	 * @param {boolean} [options.touch=true] Whether visible rows can be tapped
	 * @param {number} [options.tapWidth=280] Width of each tappable row in pixels
	 * @param {boolean} [options.screen=true] Draw and receive taps in fixed UI space
	 * @param {string} [options.upAction='up'] Input action that moves upward
	 * @param {string} [options.downAction='down'] Input action that moves downward
	 * @param {string} [options.selectAction='select'] Input action that chooses an item
	 * @returns {Object} Independent menu controller
	 */
	bm.Menu.create = function( items, options = {} ) {

		const entries = items.map(
			item => typeof item === 'string' ? { label: item } : item
		);
		let selected = 0;
		let tappedIndex = null;
		let touchEnabled = options.touch !== false;

		const settings = {
			x: options.x ?? 320,
			y: options.y ?? 240,
			lineHeight: options.lineHeight ?? 28,
			size: options.size ?? 18,
			colour: options.colour || '#77e8ff',
			selectedColour: options.selectedColour || '#ffffff',
			marker: options.marker ?? '>',
			screen: options.screen ?? true,
			tapWidth: options.tapWidth ?? 280,
			upAction: options.upAction || 'up',
			downAction: options.downAction || 'down',
			selectAction: options.selectAction || 'select',
		};


		/**
		 * Move the selection by one item, wrapping at either end.
		 *
		 * @param {number} direction Selection direction: -1 or 1
		 * @returns {void}
		 * @private
		 */
		function move( direction ) {

			if ( !entries.length ) return;

			selected = ( selected + direction + entries.length ) % entries.length;

		}


		/**
		 * Store a tapped item for the next update, keeping callbacks frame-safe.
		 *
		 * @param {PointerEvent} event Browser pointer event
		 * @returns {void}
		 * @private
		 */
		function handlePointer( event ) {

			if ( !touchEnabled ) return;

			const point = bm.pointerPosition( event, settings.screen );
			const itemIndex = Math.floor(
				( point.y - settings.y + settings.lineHeight / 2 ) / settings.lineHeight
			);
			const isInMenu = Math.abs( point.x - settings.x ) <= settings.tapWidth / 2;

			if ( !isInMenu || itemIndex < 0 || itemIndex >= entries.length ) return;

			// A tap both shows the new selection and chooses it on the next game frame.
			selected = itemIndex;
			tappedIndex = itemIndex;
			event.preventDefault();

		}


		// One canvas listener is enough: inactive menus discard queued taps.
		bm.Core.canvas?.addEventListener( 'pointerdown', handlePointer, { passive: false } );


		return {

			/**
			 * Move selection and run the selected item's callback when chosen.
			 *
			 * @returns {void}
			 */
			update() {

				if ( bm.Input.pressed( settings.upAction ) ) move( -1 );
				if ( bm.Input.pressed( settings.downAction ) ) move( 1 );

				if ( tappedIndex !== null ) {
					const index = tappedIndex;

					tappedIndex = null;
					entries[ index ]?.select?.( entries[ index ], index );
				} else if ( bm.Input.pressed( settings.selectAction ) ) {
					entries[ selected ]?.select?.( entries[ selected ], selected );
				}

			},


			/**
			 * Draw centred labels and place the active marker beside, not inside, them.
		 *
		 * @returns {void}
			 */
			render() {

				entries.forEach(
					( item, index ) => {

						const isSelected = index === selected;

						const textOptions = {
							align: 'center',
							size: settings.size,
							colour: isSelected ? settings.selectedColour : settings.colour,
							screen: settings.screen,
						};
						const y = settings.y + index * settings.lineHeight;

						bm.Draw.text(
							item.label,
							settings.x,
							y,
							textOptions
						);

						if ( isSelected && settings.marker ) {
							const labelLeft = settings.x - bm.Draw.textWidth( item.label, textOptions ) / 2;

							bm.Draw.text(
								settings.marker,
								labelLeft - settings.size * .35,
								y,
								{
									align: 'right',
									size: settings.size,
									colour: settings.selectedColour,
									screen: settings.screen,
								}
							);
						}

					}
				);

			},


			/**
			 * Return the zero-based index of the active item.
			 *
			 * @returns {number} Zero-based active item index
			 */
			selected() {

				return selected;

			},


			/**
			 * Choose an item by index, wrapping safely around the menu.
			 *
			 * @param {number} index Item index to select
			 * @returns {void}
			 */
			setSelected( index ) {

				if ( entries.length ) selected = ( index % entries.length + entries.length ) % entries.length;

			},


			/**
			 * Allow this menu to receive taps, useful when its scene becomes active.
			 *
			 * @returns {void}
			 */
			enableTouch() {

				touchEnabled = true;

			},


			/**
			 * Ignore taps while another scene is active and discard any queued tap.
			 *
			 * @returns {void}
			 */
			disableTouch() {

				touchEnabled = false;
				tappedIndex = null;

			},

		};

	};

} )( bm );
