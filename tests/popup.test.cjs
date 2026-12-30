const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const api = require('../src/shared.js');

const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'popup.js'), 'utf8');

function makeElement(initial) {
  const classes = new Set();
  const listeners = {};
  return Object.assign({
    textContent: '',
    attributes: {},
    setAttribute(name, value) { this.attributes[name] = String(value); },
    getAttribute(name) { return this.attributes[name]; },
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    addEventListener(name, fn) { listeners[name] = fn; },
    click() { if (listeners.click) listeners.click(); },
    change() { if (listeners.change) listeners.change(); }
  }, initial || {});
}

function boot(initial) {
  const byId = {
    widthSwitch: makeElement(),
    widthSelect: makeElement({ value: 'native', disabled: true }),
    widthCustomOption: makeElement({ hidden: true, textContent: '自定义' }),
    titleSwitch: makeElement(),
    titleSelect: makeElement({ value: 'always', disabled: false }),
    widthCurrent: makeElement(),
    titleCurrent: makeElement(),
    saveStatus: makeElement(),
    advancedButton: makeElement()
  };
  const events = {};
  const sandbox = {
    document: {
      documentElement: { dataset: {} },
      getElementById(id) { return byId[id]; }
    },
    chrome: {
      storage: {
        local: {
          get() { return Promise.resolve({ [api.STORAGE_KEY]: initial }); },
          set(payload) {
            const previous = initial;
            initial = payload[api.STORAGE_KEY];
            if (events.storage) events.storage({ [api.STORAGE_KEY]: { oldValue: previous, newValue: initial } }, 'local');
            return Promise.resolve();
          }
        },
        onChanged: {
          addListener(fn) { events.storage = fn; }
        }
      },
      runtime: {
        openOptionsPage() { events.opened = true; }
      }
    },
    window: {
      setTimeout() { return 1; },
      clearTimeout() {},
      close() { events.closed = true; }
    },
    console
  };
  sandbox.globalThis = sandbox;
  sandbox.globalThis.BiliWebEnhancerSettings = api;
  vm.runInNewContext(code, sandbox, { filename: 'popup.js' });
  return {
    byId,
    events,
    stored: () => initial,
    get ready() { return sandbox.document.documentElement.dataset.ready; }
  };
}

const settle = () => new Promise(resolve => setImmediate(resolve));
const checked = button => button.getAttribute('aria-checked');

test('popup restores the two master switches, current dropdown values and hints', async () => {
  const ui = boot(undefined);
  await settle();
  assert.equal(ui.ready, 'true');
  assert.equal(checked(ui.byId.widthSwitch), 'false');
  assert.equal(ui.byId.widthSelect.disabled, true);
  assert.equal(ui.byId.widthSelect.value, 'native');
  assert.equal(ui.byId.widthCustomOption.hidden, true);
  assert.equal(checked(ui.byId.titleSwitch), 'true');
  assert.equal(ui.byId.titleSelect.disabled, false);
  assert.equal(ui.byId.titleSelect.value, 'always');
  assert.equal(ui.byId.widthCurrent.textContent, '已关闭，宽度交还 B 站原版比例。');
  assert.equal(ui.byId.titleCurrent.textContent, '长标题直接展开全文，不再截断。');
  assert.equal(ui.byId.widthCurrent.classList.contains('is-on'), false);
  assert.equal(ui.byId.titleCurrent.classList.contains('is-on'), true);
});

test('width switch remembers the last preset and the dropdown changes only width', async () => {
  const ui = boot({ titleEnabled: true, titleMode: 'always', widthPreset: 'native', rightWidth: 480 });
  await settle();
  ui.byId.widthSwitch.click();
  assert.equal(ui.stored().widthPreset, 'comfort');
  assert.equal(ui.stored().rightWidth, 520);
  assert.equal(ui.stored().lastWidthPreset, 'comfort');
  assert.equal(checked(ui.byId.widthSwitch), 'true');
  assert.equal(ui.byId.widthSelect.disabled, false);
  assert.equal(ui.byId.widthSelect.value, 'comfort');
  assert.equal(ui.byId.widthCurrent.textContent, '右栏更宽，推荐内容更好读。');
  await settle();
  assert.equal(ui.byId.saveStatus.textContent, '已保存');
  assert.equal(ui.byId.saveStatus.classList.contains('show'), true);

  ui.byId.widthSelect.value = 'large';
  ui.byId.widthSelect.change();
  assert.equal(ui.stored().widthPreset, 'large');
  assert.equal(ui.stored().rightWidth, 600);
  assert.equal(ui.stored().lastWidthPreset, 'large');
  assert.equal(ui.stored().titleEnabled, true);
  assert.equal(ui.stored().titleMode, 'always');
  assert.equal(ui.byId.widthCurrent.textContent, '给推荐栏留出更多空间。');

  ui.byId.widthSelect.value = 'custom';
  ui.byId.widthSelect.change();
  assert.equal(ui.stored().widthPreset, 'large');

  ui.byId.widthSwitch.click();
  assert.equal(ui.stored().widthPreset, 'native');
  assert.equal(ui.stored().lastWidthPreset, 'large');
  assert.equal(ui.stored().rightWidth, 600);
  assert.equal(checked(ui.byId.widthSwitch), 'false');
  assert.equal(ui.byId.widthSelect.disabled, true);
  assert.equal(ui.byId.widthSelect.value, 'native');
  assert.equal(ui.byId.widthCurrent.textContent, '已关闭，宽度交还 B 站原版比例。');

  ui.byId.widthSwitch.click();
  assert.equal(ui.stored().widthPreset, 'large');
  assert.equal(ui.stored().rightWidth, 600);
  assert.equal(ui.byId.widthSelect.value, 'large');
});

test('title switch disables only title options and its dropdown keeps the saved mode', async () => {
  const ui = boot({ titleEnabled: true, titleMode: 'hover', widthPreset: 'large', rightWidth: 600 });
  await settle();
  assert.equal(ui.byId.titleSelect.value, 'hover');
  assert.equal(ui.byId.titleCurrent.textContent, '悬停卡片或键盘聚焦时展开。');
  ui.byId.titleSwitch.click();
  assert.equal(ui.stored().titleEnabled, false);
  assert.equal(ui.stored().titleMode, 'hover');
  assert.equal(ui.stored().widthPreset, 'large');
  assert.equal(checked(ui.byId.titleSwitch), 'false');
  assert.equal(ui.byId.titleSelect.disabled, true);
  assert.equal(ui.byId.titleSelect.value, 'off');
  assert.equal(ui.byId.titleCurrent.textContent, '已关闭，恢复 B 站原生两行截断。');

  ui.byId.titleSelect.value = 'always';
  ui.byId.titleSelect.change();
  assert.equal(ui.stored().titleMode, 'hover');

  ui.byId.titleSwitch.click();
  assert.equal(ui.stored().titleEnabled, true);
  assert.equal(ui.stored().titleMode, 'hover');
  assert.equal(ui.byId.titleSelect.disabled, false);
  assert.equal(ui.byId.titleSelect.value, 'hover');

  ui.byId.titleSelect.value = 'always';
  ui.byId.titleSelect.change();
  assert.equal(ui.stored().titleMode, 'always');
  assert.equal(ui.byId.titleCurrent.textContent, '长标题直接展开全文，不再截断。');
});

test('external storage updates both controls and the advanced link opens the full options page', async () => {
  const ui = boot(undefined);
  await settle();
  ui.events.storage({
    [api.STORAGE_KEY]: {
      newValue: { titleEnabled: false, titleMode: 'hover', widthPreset: 'unlimited', rightWidth: 480 }
    }
  }, 'local');
  assert.equal(checked(ui.byId.widthSwitch), 'true');
  assert.equal(ui.byId.widthSelect.disabled, false);
  assert.equal(ui.byId.widthSelect.value, 'unlimited');
  assert.equal(ui.byId.widthCurrent.textContent, '窗口越宽，右栏越宽，空间全给它。');
  assert.equal(checked(ui.byId.titleSwitch), 'false');
  assert.equal(ui.byId.titleSelect.disabled, true);
  assert.equal(ui.byId.titleSelect.value, 'off');

  ui.events.storage({
    [api.STORAGE_KEY]: {
      newValue: { titleEnabled: true, titleMode: 'always', widthPreset: 'custom', rightWidth: 510 }
    }
  }, 'local');
  assert.equal(checked(ui.byId.widthSwitch), 'true');
  assert.equal(ui.byId.widthSelect.value, 'custom');
  assert.equal(ui.byId.widthCustomOption.hidden, false);
  assert.equal(ui.byId.widthCustomOption.textContent, '自定义 · 510 px');
  assert.equal(ui.byId.widthCurrent.textContent, '已开启，宽度固定为 510 px。');
  assert.equal(ui.byId.titleSelect.value, 'always');

  ui.byId.advancedButton.click();
  assert.equal(ui.events.opened, true);
  assert.equal(ui.events.closed, true);
});
