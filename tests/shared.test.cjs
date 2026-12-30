const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../src/shared.js');

test('defaults are native width, title expansion on, always-expanded mode', () => {
  assert.deepEqual(api.normalizeSettings(api.DEFAULTS), {
    titleEnabled: true,
    titleMode: 'always',
    widthPreset: 'native',
    lastWidthPreset: 'comfort',
    rightWidth: 480
  });
  assert.deepEqual(api.normalizeSettings(undefined), api.normalizeSettings(api.DEFAULTS));
  assert.equal(api.buildCss(api.DEFAULTS).includes('.video-container-v1 > .right-container'), false);
});

test('five user-facing width presets are present with friendly names', () => {
  assert.deepEqual(api.WIDTH_PRESETS.map(p => p.id), ['native', 'light', 'comfort', 'large', 'unlimited']);
  assert.deepEqual(api.WIDTH_PRESETS.map(p => p.name), ['原版比例', '轻量加宽', '舒适宽栏', '超大宽栏', '无上限']);
  assert.deepEqual(api.WIDTH_PRESETS.filter(p => typeof p.width === 'number').map(p => p.width), [440, 520, 600]);
});

test('width input is rounded and clamped to 240–640; empty or invalid falls back to 480', () => {
  assert.equal(api.cleanWidth('441.6'), 442);
  assert.equal(api.cleanWidth('1'), 240);
  assert.equal(api.cleanWidth('9999'), 640);
  assert.equal(api.cleanWidth(''), 480);
  assert.equal(api.cleanWidth('abc'), 480);
  assert.equal(api.cleanWidth(undefined), 480);
  assert.equal(api.cleanWidth(NaN), 480);
});

test('preset selection keeps its width and invalid variants fall back safely', () => {
  assert.deepEqual(api.normalizeSettings({ widthPreset: 'comfort', rightWidth: 999 }), {
    titleEnabled: true, titleMode: 'always', widthPreset: 'comfort', lastWidthPreset: 'comfort', rightWidth: 520
  });
  assert.equal(api.normalizeSettings({ widthPreset: 'mystery', rightWidth: 500 }).widthPreset, 'native');
  assert.equal(api.normalizeSettings({ widthPreset: 'custom', rightWidth: 999 }).rightWidth, 640);
  assert.equal(api.normalizeSettings({ widthPreset: 'custom', rightWidth: 10 }).rightWidth, 240);
  assert.equal(api.normalizeSettings({ widthPreset: 'custom', rightWidth: 'bad' }).rightWidth, 480);
  assert.equal(api.normalizeSettings({ titleEnabled: false }).titleEnabled, false);
  assert.equal(api.normalizeSettings({ titleEnabled: 0 }).titleEnabled, true);
  assert.equal(api.normalizeSettings({ titleMode: 'something-else' }).titleMode, 'always');
});

test('last non-native width choice survives turning width changes off', () => {
  assert.equal(api.normalizeSettings(undefined).lastWidthPreset, 'comfort');
  const remembered = api.normalizeSettings({ widthPreset: 'native', lastWidthPreset: 'large', rightWidth: 600 });
  assert.equal(remembered.widthPreset, 'native');
  assert.equal(remembered.lastWidthPreset, 'large');
  assert.equal(remembered.rightWidth, 600);
  assert.equal(api.buildCss(remembered).includes('> .right-container'), false);

  const custom = api.normalizeSettings({ widthPreset: 'custom', rightWidth: 510, lastWidthPreset: 'light' });
  assert.equal(custom.lastWidthPreset, 'custom');
  assert.equal(custom.rightWidth, 510);
  assert.equal(api.normalizeSettings({ widthPreset: 'native', lastWidthPreset: 'mystery' }).lastWidthPreset, 'comfort');
  assert.equal(api.normalizeSettings({ widthPreset: 'native', lastWidthPreset: 'native' }).lastWidthPreset, 'comfort');
});

test('preset id matching is exact and otherwise custom', () => {
  assert.equal(api.presetIdForWidth(440), 'light');
  assert.equal(api.presetIdForWidth(521), 'custom');
  assert.equal(api.presetIdForWidth(520), 'comfort');
  assert.equal(api.presetIdForWidth(600), 'large');
  assert.equal(api.presetIdForWidth(480), 'custom');
  assert.equal(api.effectiveWidth({ widthPreset: 'native' }), null);
  assert.equal(api.effectiveWidth({ widthPreset: 'unlimited' }), null);
  assert.equal(api.effectiveWidth({ widthPreset: 'large' }), 600);
  assert.equal(api.effectiveWidth({ widthPreset: 'custom', rightWidth: 463 }), 463);
});

test('thresholds never add width CSS earlier than the native layout can absorb it', () => {
  assert.equal(api.activeFromForWidth(240), 1700);
  assert.equal(api.activeFromForWidth(440), 1700);
  assert.equal(api.activeFromForWidth(441), 1700);
  assert.equal(api.activeFromForWidth(464), 1700);
  assert.equal(api.activeFromForWidth(465), 2265);
  assert.equal(api.activeFromForWidth(480), 2280);
  assert.equal(api.activeFromForWidth(520), 2320);
  assert.equal(api.activeFromForWidth(600), 2400);
  assert.equal(api.activeFromForWidth(640), 2440);
});

test('a fixed width is applied only inside its viewport threshold and reserves the 52px gutter', () => {
  const css = api.buildCss({ titleEnabled: false, widthPreset: 'comfort' });
  assert.match(css, /@media \(min-width: 2320px\)/);
  assert.match(css, /flex: 0 0 520px !important;/);
  assert.match(css, /width: 520px !important;/);
  assert.match(css, /margin-right: 52px !important;/);
  assert.match(css, /> \.left-container \{\s+flex-shrink: 1 !important;\s+min-width: 0 !important;/);
  assert.match(css, /> \.right-container-inner \{\s+width: 100% !important;/);
  assert.equal(css.includes('recommend-list-v1'), false);

  const custom = api.buildCss({ titleEnabled: false, widthPreset: 'custom', rightWidth: 481 });
  assert.match(custom, /@media \(min-width: 2281px\)/);
  assert.match(custom, /flex: 0 0 481px !important;/);
});

test('unlimited mode removes the app width cap and lets the sidebar take the spare width', () => {
  const css = api.buildCss({ titleEnabled: false, widthPreset: 'unlimited' });
  assert.match(css, /@media \(min-width: 2260px\)/);
  assert.match(css, /#app \{\s+max-width: none !important;/);
  assert.match(css, /flex: 1 1 411px !important;/);
  assert.match(css, /min-width: 411px !important;/);
  assert.match(css, /margin-right: 52px !important;/);
  assert.equal(css.includes('recommend-list-v1'), false);
});

test('title switch and title display style are independent from width', () => {
  const titleDisabled = api.buildCss({ titleEnabled: false, widthPreset: 'comfort' });
  assert.equal(titleDisabled.includes('recommend-list-v1'), false);
  assert.match(titleDisabled, /flex: 0 0 520px/);

  const widthNative = api.buildCss({ titleEnabled: true, titleMode: 'always', widthPreset: 'native' });
  assert.match(widthNative, /\.recommend-list-v1 \.video-page-card-small \.card-box \.info \.title \{/);
  assert.match(widthNative, /-webkit-line-clamp: unset !important;/);
  assert.equal(widthNative.includes('> .right-container'), false);

  const hover = api.buildCss({ titleEnabled: true, titleMode: 'hover', widthPreset: 'native' });
  assert.match(hover, /\.video-page-card-small:hover \.card-box \.info \.title/);
  assert.match(hover, /\.video-page-card-small:focus-within \.card-box \.info \.title/);
  assert.equal(hover.includes('recommend-list-v1 .video-page-card-small .card-box .info .title {'), false);

  const both = api.buildCss({ titleEnabled: true, titleMode: 'always', widthPreset: 'unlimited' });
  assert.match(both, /recommend-list-v1/);
  assert.match(both, /@media \(min-width: 2260px\)/);
});
