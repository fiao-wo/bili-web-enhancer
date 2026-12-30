/*
 * Compact toolbar popup. Each function has its own master switch and a
 * native dropdown that shows the current choice. Changes use the same
 * storage key and normalization as the full options page.
 */
(function () {
  'use strict';

  const api = globalThis.BiliWebEnhancerSettings;
  if (!api) return;

  const byId = function (id) { return document.getElementById(id); };
  const widthSwitch = byId('widthSwitch');
  const widthSelect = byId('widthSelect');
  const widthCustomOption = byId('widthCustomOption');
  const titleSwitch = byId('titleSwitch');
  const titleSelect = byId('titleSelect');
  const widthCurrent = byId('widthCurrent');
  const titleCurrent = byId('titleCurrent');
  const saveStatus = byId('saveStatus');
  const advancedButton = byId('advancedButton');

  let state = api.normalizeSettings(api.DEFAULTS);
  let statusTimer = 0;

  function showStatus(message, isError) {
    window.clearTimeout(statusTimer);
    saveStatus.textContent = message;
    saveStatus.classList.toggle('is-error', !!isError);
    saveStatus.classList.add('show');
    statusTimer = window.setTimeout(function () {
      saveStatus.classList.remove('show');
    }, 1900);
  }

  function widthHint(settings) {
    if (settings.widthPreset === 'native') return '已关闭，宽度交还 B 站原版比例。';
    if (settings.widthPreset === 'custom') return '已开启，宽度固定为 ' + settings.rightWidth + ' px。';
    if (settings.widthPreset === 'light') return '右栏比默认稍宽一点。';
    if (settings.widthPreset === 'comfort') return '右栏更宽，推荐内容更好读。';
    if (settings.widthPreset === 'large') return '给推荐栏留出更多空间。';
    return '窗口越宽，右栏越宽，空间全给它。';
  }

  function titleHint(settings) {
    if (!settings.titleEnabled) return '已关闭，恢复 B 站原生两行截断。';
    if (settings.titleMode === 'hover') return '悬停卡片或键盘聚焦时展开。';
    return '长标题直接展开全文，不再截断。';
  }

  function render() {
    const widthEnabled = state.widthPreset !== 'native';
    widthSwitch.setAttribute('aria-checked', widthEnabled ? 'true' : 'false');
    widthSelect.disabled = !widthEnabled;
    widthSelect.value = state.widthPreset;
    widthCustomOption.hidden = state.widthPreset !== 'custom';
    widthCustomOption.textContent = '自定义 · ' + state.rightWidth + ' px';
    widthCurrent.textContent = widthHint(state);
    widthCurrent.classList.toggle('is-on', widthEnabled);

    titleSwitch.setAttribute('aria-checked', state.titleEnabled ? 'true' : 'false');
    titleSelect.disabled = !state.titleEnabled;
    titleSelect.value = state.titleEnabled ? state.titleMode : 'off';
    titleCurrent.textContent = titleHint(state);
    titleCurrent.classList.toggle('is-on', state.titleEnabled);
  }

  function save(patch) {
    const previous = state;
    const next = api.normalizeSettings(Object.assign({}, state, patch));
    state = next;
    render();
    chrome.storage.local.set({ [api.STORAGE_KEY]: state }).then(function () {
      showStatus('已保存', false);
    }).catch(function () {
      state = previous;
      render();
      showStatus('保存失败', true);
    });
  }

  widthSwitch.addEventListener('click', function () {
    if (state.widthPreset === 'native') {
      save({ widthPreset: state.lastWidthPreset });
      return;
    }
    save({ widthPreset: 'native' });
  });

  widthSelect.addEventListener('change', function () {
    const chosen = widthSelect.value;
    if (chosen === state.widthPreset) return;
    if (chosen === 'custom' && state.widthPreset !== 'custom') return;
    const patch = { widthPreset: chosen };
    const preset = api.getPreset(chosen);
    if (preset && typeof preset.width === 'number') patch.rightWidth = preset.width;
    save(patch);
  });

  titleSwitch.addEventListener('click', function () {
    save({ titleEnabled: !state.titleEnabled });
  });

  titleSelect.addEventListener('change', function () {
    const chosen = titleSelect.value;
    if (!state.titleEnabled || chosen === state.titleMode || chosen === 'off') return;
    save({ titleMode: chosen });
  });

  advancedButton.addEventListener('click', function () {
    chrome.runtime.openOptionsPage();
    window.close();
  });

  render();
  chrome.storage.local.get(api.STORAGE_KEY).then(function (stored) {
    state = api.normalizeSettings(stored ? stored[api.STORAGE_KEY] : api.DEFAULTS);
    render();
    document.documentElement.dataset.ready = 'true';
  }).catch(function () {
    document.documentElement.dataset.ready = 'true';
  });

  chrome.storage.onChanged.addListener(function (changes, areaName) {
    if (areaName !== 'local' || !Object.prototype.hasOwnProperty.call(changes, api.STORAGE_KEY)) return;
    state = api.normalizeSettings(changes[api.STORAGE_KEY].newValue);
    render();
  });
})();
