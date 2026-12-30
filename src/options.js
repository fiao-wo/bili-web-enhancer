/*
 * Settings page for the Bilibili recommendation sidebar extension.
 * Everything is local: changes go to chrome.storage.local and open Bilibili
 * tabs react through the storage.onChanged listener in content.js.
 */
(function () {
  'use strict';

  const api = globalThis.BiliWebEnhancerSettings;
  if (!api) return;

  const byId = function (id) { return document.getElementById(id); };
  const presetsHost = byId('presets');
  const customDetails = byId('customDetails');
  const customWidth = byId('customWidth');
  const titleEnabled = byId('titleEnabled');
  const titleMode = byId('titleMode');
  const titleModeRow = byId('titleModeRow');
  const resetButton = byId('resetButton');
  const saveStatus = byId('saveStatus');

  let state = api.normalizeSettings(api.DEFAULTS);
  let statusTimer = 0;

  function showStatus(message) {
    window.clearTimeout(statusTimer);
    saveStatus.textContent = message;
    saveStatus.classList.add('show');
    statusTimer = window.setTimeout(function () {
      saveStatus.classList.remove('show');
    }, 2200);
  }

  function buildPresets() {
    api.WIDTH_PRESETS.forEach(function (preset) {
      const label = document.createElement('label');
      label.className = 'preset';
      label.dataset.id = preset.id;

      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'widthPreset';
      input.value = preset.id;
      input.addEventListener('change', function () {
        if (!input.checked) return;
        const next = Object.assign({}, state, { widthPreset: preset.id });
        if (typeof preset.width === 'number') next.rightWidth = preset.width;
        if (preset.id !== 'custom') customDetails.open = false;
        save(next);
      });

      const name = document.createElement('span');
      name.className = 'preset-name';
      name.textContent = preset.name;

      const description = document.createElement('span');
      description.className = 'preset-desc';
      description.textContent = preset.description;

      const dot = document.createElement('span');
      dot.className = 'preset-dot';
      dot.setAttribute('aria-hidden', 'true');

      label.appendChild(input);
      label.appendChild(name);
      label.appendChild(description);
      label.appendChild(dot);
      presetsHost.appendChild(label);
    });
  }

  function render() {
    presetsHost.querySelectorAll('.preset').forEach(function (label) {
      const input = label.querySelector('input');
      const selected = label.dataset.id === state.widthPreset;
      input.checked = selected;
      label.classList.toggle('is-selected', selected);
    });

    customDetails.hidden = state.widthPreset === 'unlimited';
    customWidth.value = String(state.rightWidth);
    if (state.widthPreset === 'custom') customDetails.open = true;

    titleEnabled.checked = state.titleEnabled;
    titleMode.value = state.titleMode;
    titleMode.disabled = !state.titleEnabled;
    titleModeRow.classList.toggle('is-disabled', !state.titleEnabled);
  }

  function save(next) {
    state = api.normalizeSettings(next);
    render();
    chrome.storage.local.set({ [api.STORAGE_KEY]: state }).then(function () {
      showStatus('已保存');
    }).catch(function () {
      showStatus('保存失败，请重试');
    });
  }

  titleEnabled.addEventListener('change', function () {
    save(Object.assign({}, state, { titleEnabled: titleEnabled.checked }));
  });

  titleMode.addEventListener('change', function () {
    save(Object.assign({}, state, { titleMode: titleMode.value }));
  });

  customWidth.addEventListener('change', function () {
    const width = api.cleanWidth(customWidth.value);
    const preset = api.presetIdForWidth(width);
    customDetails.open = preset === 'custom';
    save(Object.assign({}, state, { rightWidth: width, widthPreset: preset }));
  });

  resetButton.addEventListener('click', function () {
    state = api.normalizeSettings(api.DEFAULTS);
    customDetails.open = false;
    render();
    chrome.storage.local.set({ [api.STORAGE_KEY]: state }).then(function () {
      showStatus('已恢复默认');
    }).catch(function () {
      showStatus('保存失败，请重试');
    });
  });

  buildPresets();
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
