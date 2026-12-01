import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LAYER_GLYPH_SYMBOLS, layerGlyph } from './layerGlyph.js';

const INDEX_HTML = fileURLToPath(new URL('../../index.html', import.meta.url));

test('every symbol a layer glyph can resolve to is in the icon font subset', () => {
  const names = new Set(
    /icon_names=([a-z0-9_,]+)/
      .exec(readFileSync(INDEX_HTML, 'utf8'))[1]
      .split(','),
  );
  const missing = LAYER_GLYPH_SYMBOLS.filter((name) => !names.has(name));
  assert.deepEqual(missing, []);
});

test('emoji and legacy shapes resolve to symbols, never to themselves', () => {
  assert.equal(layerGlyph('🛰️'), 'satellite_alt');
  assert.equal(layerGlyph('✈️'), 'flight');
  assert.equal(layerGlyph('🎖️'), 'military_tech');
  assert.equal(layerGlyph('🌡️'), 'thermostat');
  assert.equal(layerGlyph('⛰'), 'landscape');
  assert.equal(layerGlyph('◭'), 'directions_boat');
  for (const icon of ['🚗', '📡', '⚓', '◉', '≋', '▣', '❓', '']) {
    assert.match(layerGlyph(icon), /^[a-z0-9_]+$/);
  }
});

test('a layer id picks its own symbol where one glyph serves several layers', () => {
  assert.equal(layerGlyph('📷', 'street-level'), 'streetview');
  assert.equal(layerGlyph('📷', 'alpr-cameras'), 'photo_camera');
  assert.equal(layerGlyph('📡', 'gnss-integrity'), 'gps_off');
  assert.equal(layerGlyph('📡', 'local-adsb'), 'settings_input_antenna');
});

test('a symbol name passes through unchanged', () => {
  assert.equal(layerGlyph('radar'), 'radar');
  assert.equal(layerGlyph('zoom_in_map'), 'zoom_in_map');
});
