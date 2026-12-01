/**
 * @module ui/layerGlyph
 * @description The Material Symbol a layer, library entry or preset is drawn
 * with. Layer descriptors and library entries carry a legacy `icon` written as
 * an emoji or a Unicode shape; the interface never prints those (emoji render
 * in full colour and at a different weight on every platform). Every name
 * returned here must be in index.html's `icon_names` subset.
 */

/** Per-layer choices where one legacy glyph covers several meanings. */
const BY_LAYER = Object.freeze({
  satellites: 'satellite_alt',
  flights: 'flight',
  military: 'military_tech',
  'local-adsb': 'settings_input_antenna',
  'ais-live-vessels': 'directions_boat',
  traffic: 'traffic',
  'street-level': 'streetview',
  'alpr-cameras': 'photo_camera',
  'gnss-integrity': 'gps_off',
  radio: 'radio',
  'weather-cyclones': 'cyclone',
  'military-awareness': 'radar',
  'air-quality': 'foggy',
  'military-installations': 'fort',
  'osm-places': 'location_on',
  'local-datacenters': 'dns',
  'local-dams': 'water',
  'telegeography-submarine-cables': 'cable',
  'recent-imagery': 'satellite_alt',
  'drone-airspace': 'block',
  news: 'newspaper',
  directions: 'directions',
  'bhote-koshi-locator': 'my_location',
  's2-ghostmaps': 'map',
});

/** Legacy glyph → symbol, for everything without a per-layer choice. */
const BY_GLYPH = Object.freeze({
  '🛰': 'satellite_alt',
  '✈': 'flight',
  '🎖': 'military_tech',
  '📡': 'settings_input_antenna',
  '🚗': 'directions_car',
  '🚶': 'directions_walk',
  '🚲': 'pedal_bike',
  '🧭': 'directions',
  '👻': 'history',
  '🦉': 'raven',
  '📹': 'videocam',
  '📷': 'photo_camera',
  '🌬': 'air',
  '🚌': 'directions_bus',
  '🚆': 'train',
  '🚀': 'rocket_launch',
  '🔥': 'local_fire_department',
  '🌋': 'earthquake',
  '🚫': 'block',
  '⚓': 'anchor',
  '⛷': 'downhill_skiing',
  '🌊': 'waves',
  '🌙': 'dark_mode',
  '🌡': 'thermostat',
  '📍': 'location_on',
  '✦': 'flare',
  '◉': 'radio_button_checked',
  '◎': 'radar',
  '◭': 'directions_boat',
  '◍': 'foggy',
  '◆': 'newspaper',
  '⌖': 'my_location',
  '≋': 'cable',
  '≈': 'waves',
  '▣': 'layers',
  '▰': 'water',
  '▦': 'grid_on',
  '▲': 'change_history',
  '◯': 'circle',
  '◐': 'contrast',
  '◒': 'contrast',
  '◌': 'radio_button_unchecked',
  '⛰': 'landscape',
  '☾': 'dark_mode',
  '☁': 'cloud',
  '☣': 'science',
  '☢': 'emergency_home',
  '❦': 'eco',
  '⚑': 'flag',
  '⚠': 'warning',
  '⌗': 'grid_on',
  ϟ: 'bolt',
  '⧗': 'hourglass_empty',
  '⌒': 'show_chart',
  '⌂': 'home',
});

const FALLBACK = 'layers';
const SYMBOL_NAME = /^[a-z0-9_]+$/;
// Variation selectors and joiners that ride on emoji code points.
const PRESENTATION = /[︎️‍]/g;

/**
 * @param {string|null|undefined} icon - The descriptor's legacy `icon`.
 * @param {string} [layerId] - The layer it belongs to, when there is one.
 * @returns {string} A Material Symbols ligature name.
 */
export function layerGlyph(icon, layerId) {
  if (layerId && BY_LAYER[layerId]) return BY_LAYER[layerId];
  const text = typeof icon === 'string' ? icon.trim() : '';
  if (!text) return FALLBACK;
  if (SYMBOL_NAME.test(text)) return text;
  const bare = text.replace(PRESENTATION, '');
  return BY_GLYPH[bare] || BY_GLYPH[[...bare][0]] || FALLBACK;
}

/** Every symbol this module can return, for the font subset check. */
export const LAYER_GLYPH_SYMBOLS = Object.freeze(
  [
    ...new Set([
      ...Object.values(BY_LAYER),
      ...Object.values(BY_GLYPH),
      FALLBACK,
    ]),
  ].sort(),
);
