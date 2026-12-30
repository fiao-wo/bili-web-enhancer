/*
 * Pure settings and CSS rules shared by the options page, the content script,
 * and the Node tests. No browser API is used in this file.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BiliWebEnhancerSettings = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STORAGE_KEY = 'biliWebEnhancerSettings';
  const WIDTH_MIN = 240;
  const WIDTH_MAX = 640;
  const CUSTOM_FALLBACK = 480;
  const UNLIMITED_FROM = 2260;
  const NAV_GUTTER = 52;

  const WIDTH_PRESETS = Object.freeze([
    {
      id: 'native', name: '原版比例', description: '保持 B 站默认布局', width: null
    },
    {
      id: 'light', name: '轻量加宽', description: '右栏比默认稍宽一点', width: 440
    },
    {
      id: 'comfort', name: '舒适宽栏', description: '推荐内容更好读', width: 520
    },
    {
      id: 'large', name: '超大宽栏', description: '给推荐栏更多空间', width: 600
    },
    {
      id: 'unlimited', name: '无上限', description: '界面缩得越小，右栏越宽，多出来的空间全给它', width: null, fun: true
    }
  ]);

  const DEFAULTS = Object.freeze({
    titleEnabled: true,
    titleMode: 'always',
    widthPreset: 'native',
    lastWidthPreset: 'comfort',
    rightWidth: CUSTOM_FALLBACK
  });

  const FIXED_PRESETS = WIDTH_PRESETS.filter(preset => typeof preset.width === 'number');

  function cleanWidth(raw) {
    if (raw === undefined || raw === null || String(raw).trim() === '') return CUSTOM_FALLBACK;
    const value = Number(raw);
    if (!isFinite(value)) return CUSTOM_FALLBACK;
    return Math.round(Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, value)));
  }

  function getPreset(id) {
    return WIDTH_PRESETS.find(preset => preset.id === id) || null;
  }

  function presetIdForWidth(width) {
    const cleaned = cleanWidth(width);
    const matched = FIXED_PRESETS.find(preset => preset.width === cleaned);
    return matched ? matched.id : 'custom';
  }

  function normalizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    let widthPreset = source.widthPreset;
    if (widthPreset !== 'custom' && !getPreset(widthPreset)) widthPreset = 'native';

    const titleEnabled = source.titleEnabled !== false;
    const titleMode = source.titleMode === 'hover' ? 'hover' : 'always';
    let rightWidth = cleanWidth(source.rightWidth);
    let lastWidthPreset = source.lastWidthPreset;
    if (lastWidthPreset === 'native' || (lastWidthPreset !== 'custom' && !getPreset(lastWidthPreset))) {
      lastWidthPreset = DEFAULTS.lastWidthPreset;
    }

    const chosen = getPreset(widthPreset);
    if (chosen && typeof chosen.width === 'number') rightWidth = chosen.width;
    // Remember the last non-native choice so the quick switch can turn width
    // changes off without forgetting what the user had selected.
    if (widthPreset !== 'native') lastWidthPreset = widthPreset;

    return { titleEnabled, titleMode, widthPreset, lastWidthPreset, rightWidth };
  }

  /** Returns the fixed pixel width represented by the settings, or null for native/unlimited. */
  function effectiveWidth(settings) {
    const normalized = normalizeSettings(settings);
    if (normalized.widthPreset === 'custom') return normalized.rightWidth;
    const preset = getPreset(normalized.widthPreset);
    return preset && typeof preset.width === 'number' ? preset.width : null;
  }

  /*
   * Bilibili's desktop page is a centered flex row. The floating mini-player
   * bar is a fixed 40px element with 6px right offset. When we widen the
   * recommendation column, leave a 52px gutter so the two never overlap.
   *
   * The thresholds below are the viewport widths from which the chosen
   * sidebar width (and the gutter) is applied. Before that point the plugin
   * adds no width CSS and the native responsive layout stays untouched.
   */
  function activeFromForWidth(width) {
    if (width <= 464) return 1700;
    return 1800 + width;
  }

  function fixedWidthCss(width) {
    const from = activeFromForWidth(width);
    const left = '.video-container-v1 > .left-container';
    const row = '.video-container-v1 > .right-container';
    const inner = row + ' > .right-container-inner';
    return [
      '/* 右栏宽度：到临界视口后才加宽，并给右侧悬浮导航留出 52px。 */',
      '@media (min-width: ' + from + 'px) {',
      '  ' + left + ' {',
      '    flex-shrink: 1 !important;',
      '    min-width: 0 !important;',
      '  }',
      '  ' + row + ' {',
      '    flex: 0 0 ' + width + 'px !important;',
      '    width: ' + width + 'px !important;',
      '    margin-right: ' + NAV_GUTTER + 'px !important;',
      '  }',
      '  ' + inner + ' {',
      '    width: 100% !important;',
      '  }',
      '}'
    ].join('\n');
  }

  function unlimitedWidthCss() {
    const row = '.video-container-v1 > .right-container';
    const inner = row + ' > .right-container-inner';
    return [
      '/* 右栏无上限：视口达到阈值后取消容器宽度上限，让右栏随可用空间伸展。 */',
      '@media (min-width: ' + UNLIMITED_FROM + 'px) {',
      '  #app {',
      '    max-width: none !important;',
      '  }',
      '  ' + row + ' {',
      '    flex: 1 1 411px !important;',
      '    width: auto !important;',
      '    min-width: 411px !important;',
      '    margin-right: ' + NAV_GUTTER + 'px !important;',
      '  }',
      '  ' + inner + ' {',
      '    width: 100% !important;',
      '  }',
      '}'
    ].join('\n');
  }

  const CARD = '.recommend-list-v1 .video-page-card-small';
  const TITLE = CARD + ' .card-box .info .title';
  const UNCLAMP = [
    'display: block !important;',
    '-webkit-line-clamp: unset !important;',
    'line-clamp: unset !important;',
    '-webkit-box-orient: initial !important;',
    'overflow: visible !important;',
    'text-overflow: clip !important;'
  ].join('\n');

  function titleCssFor(mode) {
    if (mode === 'hover') {
      return [
        '/* 推荐标题：平时保持两行预览，悬停整张卡片或键盘聚焦时显示全文。 */',
        CARD + ':hover .card-box .info .title,',
        CARD + ':focus-within .card-box .info .title {',
        UNCLAMP,
        '}'
      ].join('\n');
    }
    return [
      '/* 推荐标题：解除 B 站 .info .title 的两行截断。 */',
      TITLE + ' {',
      UNCLAMP,
      '}'
    ].join('\n');
  }

  function buildCss(rawSettings) {
    const settings = normalizeSettings(rawSettings);
    const chunks = [];

    if (settings.titleEnabled) chunks.push(titleCssFor(settings.titleMode));

    if (settings.widthPreset === 'unlimited') {
      chunks.push(unlimitedWidthCss());
    } else {
      const width = effectiveWidth(settings);
      if (width !== null) chunks.push(fixedWidthCss(width));
    }

    return chunks.join('\n\n');
  }

  return {
    STORAGE_KEY,
    WIDTH_MIN,
    WIDTH_MAX,
    UNLIMITED_FROM,
    NAV_GUTTER,
    WIDTH_PRESETS,
    DEFAULTS,
    cleanWidth,
    getPreset,
    presetIdForWidth,
    normalizeSettings,
    effectiveWidth,
    activeFromForWidth,
    titleCssFor,
    fixedWidthCss,
    unlimitedWidthCss,
    buildCss
  };
});
