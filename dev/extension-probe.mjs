// Loads this unpacked MV3 extension in headless Edge and checks the real
// options page plus the real Bilibili desktop video layout through CDP.
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dev = join(root, 'dev');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9341;
const url = process.argv[2] || 'https://www.bilibili.com/video/BV1j6SAzjE6d/';
const profile = await mkdtemp(join(tmpdir(), 'dsh-bili-web-enhancer-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = n => Math.round(n * 10) / 10;
const results = { console: [], steps: {} };
async function saveReport() {
  await writeFile(join(dev, 'extension-probe-report.json'), JSON.stringify(results, null, 2), 'utf8');
}

const edge = spawn(edgePath, [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  `--disable-extensions-except=${root}`, `--load-extension=${root}`,
  '--window-size=1000,1000', '--force-device-scale-factor=1', '--hide-scrollbars',
  '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--disable-blink-features=AutomationControlled', '--lang=zh-CN', url,
  '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0',
], { stdio: 'ignore' });

function connect(target) {
  return new Promise((resolvePromise, reject) => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    let seq = 0;
    const pending = new Map();
    const failPending = error => {
      for (const { reject: fail } of pending.values()) fail(error);
      pending.clear();
    };
    ws.onmessage = ev => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
      if (!msg.id || !pending.has(msg.id)) return;
      const { resolve, reject: fail } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) fail(new Error(JSON.stringify(msg.error))); else resolve(msg.result);
    };
    ws.onerror = reject;
    ws.onclose = () => failPending(new Error('CDP websocket closed'));
    ws.onopen = async () => {
      const send = (method, params = {}) => new Promise((ok, fail) => {
        const id = ++seq;
        const timer = setTimeout(() => {
          if (!pending.delete(id)) return;
          fail(new Error(`CDP timeout: ${method}`));
        }, 20000);
        pending.set(id, { resolve: value => { clearTimeout(timer); ok(value); }, reject: error => { clearTimeout(timer); fail(error); } });
        try { ws.send(JSON.stringify({ id, method, params })); } catch (error) { clearTimeout(timer); pending.delete(id); fail(error); }
      });
      const evaluate = async expression => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      await send('Runtime.enable');
      await send('Page.enable');
      resolvePromise({ ws, send, evaluate });
    };
  });
}

function log(...args) {
  const line = args.join(' ');
  console.log(line);
  results.console.push(line);
}

const failures = [];
function check(condition, name) {
  results.checks = results.checks || [];
  const passed = !!condition;
  results.checks.push({ passed, name });
  if (!passed) failures.push(name);
}
const near = (actual, expected, tolerance = 0.6) => typeof actual === 'number' && Math.abs(actual - expected) <= tolerance;

let opt;
let bili;
let popup;
let targets = [];
try {
  let extTarget = null;
  let pageTarget = null;
  for (let i = 0; i < 120 && (!extTarget || !pageTarget); i++) {
    await sleep(250);
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      extTarget = targets.find(t => t.type === 'page' && t.url.startsWith('chrome-extension://') && t.url.includes('/options.html'));
      pageTarget = targets.find(t => t.type === 'page' && t.url.startsWith('https://www.bilibili.com/video/'));
    } catch {}
  }
  results.targets = targets.map(t => ({ type: t.type, url: t.url }));
  if (!extTarget) throw new Error('Extension options page did not open; was the MV3 extension loaded?');
  if (!pageTarget) throw new Error('Bilibili page target not found');
  const extensionId = new URL(extTarget.url).host;
  results.extensionId = extensionId;
  log('extension id:', extensionId, 'options url:', extTarget.url);

  opt = await connect(extTarget);
  bili = await connect(pageTarget);
  const popupTarget = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(`chrome-extension://${extensionId}/popup.html`)}`, { method: 'PUT' })).json();
  popup = await connect(popupTarget);
  for (let i = 0; i < 80; i++) {
    if (await popup.evaluate(`document.documentElement.dataset.ready === 'true'`)) break;
    await sleep(100);
  }
  for (let i = 0; i < 80; i++) {
    if (await opt.evaluate(`document.documentElement.dataset.ready === 'true'`)) break;
    await sleep(150);
  }

  async function waitForPageReady() {
    let ready = false;
    // The public page occasionally returns a slow or incomplete response (and
    // unsets its video container). Give it a fresh navigation before treating
    // that as an extension failure.
    for (let attempt = 0; attempt < 3 && !ready; attempt++) {
      for (let i = 0; i < 120 && !ready; i++) {
        await sleep(250);
        try {
          ready = await bili.evaluate(`(() => { const c = document.querySelector('.video-container-v1'); return document.readyState === 'complete' && !!c && c.getBoundingClientRect().width > 0; })()`);
        } catch {}
      }
      if (!ready && attempt < 2) {
        log('page not ready; retry navigation', attempt + 1);
        await bili.send('Page.reload', { ignoreCache: true }).catch(() => {});
        await sleep(1800);
      }
    }
    if (!ready) throw new Error('Bilibili page did not become ready');
    await sleep(4200); // let Bilibili finish its own client-side hydration
  }
  await waitForPageReady();
  log('Bilibili loaded:', await bili.evaluate('location.href'));
  results.steps.initialContent = await bili.evaluate(`(() => ({
    style: !!document.getElementById('bili-web-enhancer-style'),
    cssLength: document.getElementById('bili-web-enhancer-style')?.textContent.length || 0,
    cards: document.querySelectorAll('.recommend-list-v1 .video-page-card-small').length,
    dataBs: document.documentElement.dataset.bsPage || null,
    hasBiliSpaceGlobal: typeof window.api !== 'undefined'
  }))()`);
  check(results.steps.initialContent.style === true, 'content script injects its style node');
  check(results.steps.initialContent.cards === 20, 'real video page exposes 20 recommendation cards');
  log('initial content:', JSON.stringify(results.steps.initialContent));

  // ---------- Options page UI ----------
  const optWidth = 1000;
  await opt.send('Emulation.setDeviceMetricsOverride', { width: optWidth, height: 950, deviceScaleFactor: 1, mobile: false });
  await sleep(500);
  results.steps.optionsInitial = await opt.evaluate(`(() => ({
    lang: document.documentElement.lang,
    title: document.title,
    h1: document.querySelector('h1').innerText,
    version: document.querySelector('.version').textContent,
    cards: [...document.querySelectorAll('.preset')].map(el => ({ id: el.dataset.id, name: el.querySelector('.preset-name').textContent, desc: el.querySelector('.preset-desc').textContent, checked: el.querySelector('input').checked })),
    selected: document.querySelector('.preset.is-selected')?.dataset.id,
    detailsOpen: document.getElementById('customDetails').open,
    detailsHidden: document.getElementById('customDetails').hidden,
    customValue: document.getElementById('customWidth').value,
    titleEnabled: document.getElementById('titleEnabled').checked,
    titleModeDisabled: document.getElementById('titleMode').disabled,
    titleMode: document.getElementById('titleMode').value,
    headings: [...document.querySelectorAll('.group-head h2')].map(el => el.textContent),
    pageHeight: document.documentElement.scrollHeight
  }))()`);
  check(results.steps.optionsInitial.lang === 'zh-CN', 'options page language is zh-CN');
  check(results.steps.optionsInitial.version === 'v0.1.5', 'options page shows v0.1.5');
  check(JSON.stringify(results.steps.optionsInitial.cards.map(x => x.id)) === JSON.stringify(['native', 'light', 'comfort', 'large', 'unlimited']), 'five width choices are present in order');
  check(results.steps.optionsInitial.cards.filter(x => x.checked).map(x => x.id).join(',') === 'native', 'default width preset is native');
  check(results.steps.optionsInitial.headings.join('|') === '右侧推荐栏宽度|推荐标题', 'settings are grouped into width and title sections');
  check(results.steps.optionsInitial.detailsHidden === false && results.steps.optionsInitial.detailsOpen === false, 'custom px control starts collapsed and available');
  check(results.steps.optionsInitial.titleEnabled === true && results.steps.optionsInitial.titleMode === 'always', 'title is enabled and always-expanded by default');
  check(results.steps.optionsInitial.titleModeDisabled === false, 'title mode is enabled by default');
  log('options initial:', JSON.stringify(results.steps.optionsInitial));
  await opt.send('Emulation.setDeviceMetricsOverride', { width: optWidth, height: results.steps.optionsInitial.pageHeight, deviceScaleFactor: 1, mobile: false });
  // The title switch animates for 150ms; wait for the frame stream to settle too.
  await sleep(900);
  let shot = await opt.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(dev, 'options-default.png'), Buffer.from(shot.data, 'base64'));

  const setPreset = async id => {
    await opt.evaluate(`(() => { const el = document.querySelector('input[name="widthPreset"][value="${id}"]'); el.click(); return true; })()`);
    await sleep(450);
  };
  const storage = async key => opt.evaluate(`chrome.storage.local.get(${JSON.stringify(key)}).then(x => x[${JSON.stringify(key)}] ?? null)`);
  const saveSettings = async s => {
    await opt.evaluate(`chrome.storage.local.set({ biliWebEnhancerSettings: ${JSON.stringify(s)} })`);
    await sleep(550);
  };
  const optState = async () => opt.evaluate(`(() => ({
    selected: document.querySelector('.preset.is-selected')?.dataset.id || null,
    detailsOpen: document.getElementById('customDetails').open,
    detailsHidden: document.getElementById('customDetails').hidden,
    customValue: document.getElementById('customWidth').value,
    titleEnabled: document.getElementById('titleEnabled').checked,
    titleModeDisabled: document.getElementById('titleMode').disabled,
    titleMode: document.getElementById('titleMode').value,
    modeRowDimmed: document.getElementById('titleModeRow').classList.contains('is-disabled'),
    status: document.getElementById('saveStatus').textContent
  }))()`);

  await setPreset('comfort');
  results.steps.selectComfort = { stored: await storage('biliWebEnhancerSettings'), ui: await optState() };
  check(results.steps.selectComfort.stored.widthPreset === 'comfort' && results.steps.selectComfort.stored.rightWidth === 520 && results.steps.selectComfort.ui.selected === 'comfort', 'clicking Comfort stores preset comfort with 520px');
  log('click comfort:', JSON.stringify(results.steps.selectComfort));
  shot = await opt.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(dev, 'options-comfort.png'), Buffer.from(shot.data, 'base64'));

  await opt.evaluate(`(() => { const el = document.getElementById('titleMode'); el.value = 'hover'; el.dispatchEvent(new Event('change', {bubbles:true})); })()`);
  await sleep(400);
  await opt.evaluate(`document.getElementById('titleEnabled').click()`);
  await sleep(450);
  results.steps.titleOff = { stored: await storage('biliWebEnhancerSettings'), ui: await optState() };
  check(results.steps.titleOff.stored.titleEnabled === false && results.steps.titleOff.ui.titleModeDisabled === true && results.steps.titleOff.ui.modeRowDimmed === true && results.steps.titleOff.stored.rightWidth === 520, 'turning title off dims only the title-mode control and keeps width');
  log('title switch off:', JSON.stringify(results.steps.titleOff));
  await opt.evaluate(`document.getElementById('titleEnabled').click()`);
  await sleep(450);
  results.steps.titleOnAgain = { stored: await storage('biliWebEnhancerSettings'), ui: await optState() };
  check(results.steps.titleOnAgain.stored.titleEnabled === true && results.steps.titleOnAgain.ui.titleModeDisabled === false && results.steps.titleOnAgain.stored.titleMode === 'hover', 'turning title back on keeps hover mode');
  log('title switch on again:', JSON.stringify(results.steps.titleOnAgain));

  await opt.evaluate(`(() => { const el = document.getElementById('customWidth'); el.value = '510'; el.dispatchEvent(new Event('change', {bubbles:true})); })()`);
  await sleep(500);
  results.steps.custom510 = { stored: await storage('biliWebEnhancerSettings'), ui: await optState() };
  check(results.steps.custom510.stored.widthPreset === 'custom' && results.steps.custom510.stored.rightWidth === 510 && results.steps.custom510.ui.detailsOpen === true && results.steps.custom510.ui.selected === null, 'custom width 510 switches to custom and expands details');
  log('custom 510:', JSON.stringify(results.steps.custom510));
  await opt.evaluate(`(() => { const el = document.getElementById('customWidth'); el.value = '9999'; el.dispatchEvent(new Event('change', {bubbles:true})); })()`);
  await sleep(500);
  results.steps.custom9999 = { stored: await storage('biliWebEnhancerSettings'), ui: await optState() };
  check(results.steps.custom9999.stored.widthPreset === 'custom' && results.steps.custom9999.stored.rightWidth === 640 && results.steps.custom9999.ui.customValue === '640', 'out-of-range custom width is clamped to 640');
  log('custom 9999:', JSON.stringify(results.steps.custom9999));
  await opt.evaluate(`(() => { const el = document.getElementById('customWidth'); el.value = '520'; el.dispatchEvent(new Event('change', {bubbles:true})); })()`);
  await sleep(500);
  results.steps.custom520 = { stored: await storage('biliWebEnhancerSettings'), ui: await optState() };
  check(results.steps.custom520.stored.widthPreset === 'comfort' && results.steps.custom520.stored.rightWidth === 520 && results.steps.custom520.ui.selected === 'comfort' && results.steps.custom520.ui.detailsOpen === false, 'typing a preset width selects that preset and collapses details');
  log('custom 520 matches comfort:', JSON.stringify(results.steps.custom520));

  await setPreset('unlimited');
  results.steps.selectUnlimited = await optState();
  check(results.steps.selectUnlimited.selected === 'unlimited' && results.steps.selectUnlimited.detailsHidden === true, 'Unlimited selects as a fifth choice and hides custom details');
  log('click unlimited:', JSON.stringify(results.steps.selectUnlimited));
  await sleep(2300); // let the transient save notice fade for the preview image
  shot = await opt.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(dev, 'options-unlimited.png'), Buffer.from(shot.data, 'base64'));

  // Click reset: all defaults must come back.
  await opt.evaluate(`document.getElementById('resetButton').click()`);
  await sleep(600);
  results.steps.reset = { stored: await storage('biliWebEnhancerSettings'), ui: await optState() };
  check(results.steps.reset.stored.widthPreset === 'native' && results.steps.reset.stored.lastWidthPreset === 'comfort' && results.steps.reset.stored.rightWidth === 480 && results.steps.reset.stored.titleEnabled === true && results.steps.reset.stored.titleMode === 'always' && results.steps.reset.ui.selected === 'native' && results.steps.reset.ui.status === '已恢复默认', 'Reset restores all defaults');
  log('reset:', JSON.stringify(results.steps.reset));

  // ---------- Real Bilibili page with the actual MV3 content script ----------
  // ---------- Compact toolbar popup: one master switch + dropdown per function ----------
  await popup.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 560, deviceScaleFactor: 1, mobile: false });
  await sleep(500);
  const popupState = async () => popup.evaluate(`(() => {
    const widthSwitch = document.getElementById('widthSwitch');
    const titleSwitch = document.getElementById('titleSwitch');
    const widthSelect = document.getElementById('widthSelect');
    const titleSelect = document.getElementById('titleSelect');
    const selectedText = select => select.selectedIndex >= 0 ? select.options[select.selectedIndex].textContent : '';
    const status = document.getElementById('saveStatus');
    return {
      ready: document.documentElement.dataset.ready || null,
      viewport: innerWidth,
      pageHeight: document.documentElement.scrollHeight,
      contentHeight: Math.ceil(document.querySelector('.popup').getBoundingClientRect().bottom),
      switchCount: document.querySelectorAll('[role="switch"]').length,
      selectCount: document.querySelectorAll('select.picker').length,
      widthEnabled: widthSwitch.getAttribute('aria-checked') === 'true',
      widthDisabled: widthSelect.disabled,
      widthValue: widthSelect.value,
      widthText: selectedText(widthSelect),
      widthCustomHidden: document.getElementById('widthCustomOption').hidden,
      widthCurrent: document.getElementById('widthCurrent').textContent,
      titleEnabled: titleSwitch.getAttribute('aria-checked') === 'true',
      titleDisabled: titleSelect.disabled,
      titleValue: titleSelect.value,
      titleText: selectedText(titleSelect),
      titleCurrent: document.getElementById('titleCurrent').textContent,
      advanced: document.getElementById('advancedButton').innerText.replace(/\\s+/g, ' ').trim(),
      status: status.textContent,
      statusShown: status.classList.contains('show'),
      iconLoaded: document.querySelector('.brand-icon').naturalWidth,
      pink: getComputedStyle(document.documentElement).getPropertyValue('--pink').trim().toLowerCase(),
      bodyWidth: Math.round(document.body.getBoundingClientRect().width)
    };
  })()`);
  const setPopupWidth = async value => {
    await popup.evaluate(`(() => { const el = document.getElementById('widthSelect'); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(500);
  };
  const setPopupTitle = async value => {
    await popup.evaluate(`(() => { const el = document.getElementById('titleSelect'); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(500);
  };
  const takePopupShot = async name => {
    const height = (await popupState()).contentHeight;
    await popup.send('Emulation.setDeviceMetricsOverride', { width: 360, height, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    const shot = await popup.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(dev, name), Buffer.from(shot.data, 'base64'));
  };
  results.steps.popupInitial = await popupState();
  check(results.steps.popupInitial.viewport === 360 && results.steps.popupInitial.bodyWidth === 360, 'popup uses the compact 360px viewport');
  check(results.steps.popupInitial.contentHeight <= 500, 'popup content stays compact and shorter than the full settings page');
  check(results.steps.popupInitial.switchCount === 2 && results.steps.popupInitial.selectCount === 2, 'popup has exactly two master switches and two dropdowns');
  check(results.steps.popupInitial.widthEnabled === false && results.steps.popupInitial.widthDisabled === true && results.steps.popupInitial.widthValue === 'native' && results.steps.popupInitial.widthText === '原版比例', 'width starts switched off with native proportion shown in the disabled dropdown');
  check(results.steps.popupInitial.titleEnabled === true && results.steps.popupInitial.titleDisabled === false && results.steps.popupInitial.titleValue === 'always' && results.steps.popupInitial.titleText === '完整展开', 'title starts enabled with 完整展开 shown in its dropdown');
  check(results.steps.popupInitial.widthCurrent === '已关闭，宽度交还 B 站原版比例。' && results.steps.popupInitial.titleCurrent === '长标题直接展开全文，不再截断。', 'both switches show simple explanatory hints');
  check(results.steps.popupInitial.advanced.includes('完整设置') && results.steps.popupInitial.advanced.includes('更多宽度方案'), 'popup links to the full settings for advanced options');
  check(results.steps.popupInitial.iconLoaded === 48, 'popup displays the local extension icon');
  check(results.steps.popupInitial.pink === '#fb7299', 'popup uses the Bilibili pink palette');
  check(results.steps.popupInitial.statusShown === false, 'save status starts hidden in the popup');
  log('popup initial:', JSON.stringify(results.steps.popupInitial));
  await takePopupShot('popup-default.png');

  await popup.evaluate(`document.getElementById('widthSwitch').click()`);
  await sleep(500);
  results.steps.popupWidthOn = { stored: await storage('biliWebEnhancerSettings'), ui: await popupState() };
  check(results.steps.popupWidthOn.stored.widthPreset === 'comfort' && results.steps.popupWidthOn.stored.lastWidthPreset === 'comfort' && results.steps.popupWidthOn.stored.rightWidth === 520, 'width master switch turns on with comfortable 520px as the default remembered preset');
  check(results.steps.popupWidthOn.ui.widthEnabled === true && results.steps.popupWidthOn.ui.widthDisabled === false && results.steps.popupWidthOn.ui.widthValue === 'comfort' && results.steps.popupWidthOn.ui.widthText.includes('舒适宽栏') && results.steps.popupWidthOn.ui.widthText.includes('520 px'), 'enabled width dropdown displays the current comfortable preset and width');
  check(results.steps.popupWidthOn.ui.titleEnabled === true && results.steps.popupWidthOn.ui.titleValue === 'always' && results.steps.popupWidthOn.stored.titleEnabled === true && results.steps.popupWidthOn.stored.titleMode === 'always', 'width switch leaves both title settings untouched');
  check(results.steps.popupWidthOn.ui.status === '已保存' && results.steps.popupWidthOn.ui.statusShown === true, 'popup shows a local save confirmation after the width switch');
  log('popup width on:', JSON.stringify(results.steps.popupWidthOn));
  await takePopupShot('popup-comfort.png');

  await setPopupWidth('large');
  results.steps.popupWidthSelect = { stored: await storage('biliWebEnhancerSettings'), ui: await popupState() };
  check(results.steps.popupWidthSelect.stored.widthPreset === 'large' && results.steps.popupWidthSelect.stored.lastWidthPreset === 'large' && results.steps.popupWidthSelect.stored.rightWidth === 600, 'choosing large in the dropdown stores that preset and 600px');
  check(results.steps.popupWidthSelect.ui.widthValue === 'large' && results.steps.popupWidthSelect.ui.widthText.includes('超大宽栏') && results.steps.popupWidthSelect.ui.widthCurrent === '给推荐栏留出更多空间。', 'large selection is reflected in the current-value dropdown and hint');
  log('popup width dropdown large:', JSON.stringify(results.steps.popupWidthSelect));

  await popup.evaluate(`document.getElementById('widthSwitch').click()`);
  await sleep(500);
  results.steps.popupWidthOff = { stored: await storage('biliWebEnhancerSettings'), ui: await popupState() };
  check(results.steps.popupWidthOff.stored.widthPreset === 'native' && results.steps.popupWidthOff.stored.lastWidthPreset === 'large' && results.steps.popupWidthOff.stored.rightWidth === 600 && results.steps.popupWidthOff.stored.titleEnabled === true, 'turning width off goes native, keeps the remembered large preset, and leaves title on');
  check(results.steps.popupWidthOff.ui.widthEnabled === false && results.steps.popupWidthOff.ui.widthDisabled === true && results.steps.popupWidthOff.ui.widthValue === 'native' && results.steps.popupWidthOff.ui.widthText === '原版比例', 'width-off state disables the dropdown and shows native proportion');
  await popup.evaluate(`document.getElementById('widthSwitch').click()`);
  await sleep(500);
  results.steps.popupWidthRemembered = { stored: await storage('biliWebEnhancerSettings'), ui: await popupState() };
  check(results.steps.popupWidthRemembered.stored.widthPreset === 'large' && results.steps.popupWidthRemembered.stored.rightWidth === 600 && results.steps.popupWidthRemembered.ui.widthEnabled === true && results.steps.popupWidthRemembered.ui.widthValue === 'large', 'turning width back on restores the remembered large preset');
  await setPopupWidth('comfort');

  await popup.evaluate(`chrome.storage.local.set({ biliWebEnhancerSettings: { titleEnabled: true, titleMode: 'hover', widthPreset: 'unlimited', rightWidth: 480 } })`);
  await sleep(600);
  results.steps.popupAdvancedState = await popupState();
  check(results.steps.popupAdvancedState.widthEnabled === true && results.steps.popupAdvancedState.widthDisabled === false && results.steps.popupAdvancedState.widthValue === 'unlimited' && results.steps.popupAdvancedState.widthText.includes('无上限') && results.steps.popupAdvancedState.widthText.includes('随窗口伸展'), 'external settings show unlimited in the width dropdown without losing its current value');
  check(results.steps.popupAdvancedState.titleEnabled === true && results.steps.popupAdvancedState.titleValue === 'hover' && results.steps.popupAdvancedState.titleText === '指针展开' && results.steps.popupAdvancedState.titleCurrent === '悬停卡片或键盘聚焦时展开。', 'hover mode is displayed as pointer expansion in the title dropdown');
  log('popup advanced state:', JSON.stringify(results.steps.popupAdvancedState));
  await takePopupShot('popup-unlimited-hover.png');

  await popup.evaluate(`document.getElementById('titleSwitch').click()`);
  await sleep(500);
  results.steps.popupTitleOff = { stored: await storage('biliWebEnhancerSettings'), ui: await popupState() };
  check(results.steps.popupTitleOff.stored.titleEnabled === false && results.steps.popupTitleOff.stored.titleMode === 'hover' && results.steps.popupTitleOff.stored.widthPreset === 'unlimited', 'title master switch off keeps the saved hover mode and current width');
  check(results.steps.popupTitleOff.ui.titleEnabled === false && results.steps.popupTitleOff.ui.titleDisabled === true && results.steps.popupTitleOff.ui.titleValue === 'off' && results.steps.popupTitleOff.ui.titleText === '已关闭' && results.steps.popupTitleOff.ui.titleCurrent === '已关闭，恢复 B 站原生两行截断。', 'title-off state disables its dropdown and explains the native fallback');
  check(results.steps.popupTitleOff.ui.widthEnabled === true && results.steps.popupTitleOff.ui.widthValue === 'unlimited', 'title switch leaves the width control untouched');
  await popup.evaluate(`document.getElementById('titleSwitch').click()`);
  await sleep(500);
  results.steps.popupTitleOnAgain = { stored: await storage('biliWebEnhancerSettings'), ui: await popupState() };
  check(results.steps.popupTitleOnAgain.stored.titleEnabled === true && results.steps.popupTitleOnAgain.stored.titleMode === 'hover' && results.steps.popupTitleOnAgain.ui.titleEnabled === true && results.steps.popupTitleOnAgain.ui.titleDisabled === false && results.steps.popupTitleOnAgain.ui.titleValue === 'hover' && results.steps.popupTitleOnAgain.ui.titleText === '指针展开', 'title master switch back on restores the remembered pointer-expansion mode');
  await setPopupTitle('always');
  results.steps.popupTitleSelect = { stored: await storage('biliWebEnhancerSettings'), ui: await popupState() };
  check(results.steps.popupTitleSelect.stored.titleMode === 'always' && results.steps.popupTitleSelect.ui.titleValue === 'always' && results.steps.popupTitleSelect.ui.titleText === '完整展开' && results.steps.popupTitleSelect.ui.titleCurrent === '长标题直接展开全文，不再截断。', 'choosing 完整展开 in the title dropdown updates the current-value display');
  log('popup title off/on and dropdown:', JSON.stringify(results.steps.popupTitleOff), JSON.stringify(results.steps.popupTitleOnAgain), JSON.stringify(results.steps.popupTitleSelect));

  await setPopupWidth('native');
  results.steps.popupBackToNative = { stored: await storage('biliWebEnhancerSettings'), ui: await popupState() };
  check(results.steps.popupBackToNative.stored.widthPreset === 'native' && results.steps.popupBackToNative.stored.lastWidthPreset === 'unlimited' && results.steps.popupBackToNative.stored.titleEnabled === true && results.steps.popupBackToNative.stored.titleMode === 'always', 'choosing native origin in the width dropdown switches off width only and keeps title settings');
  check(results.steps.popupBackToNative.ui.widthEnabled === false && results.steps.popupBackToNative.ui.widthDisabled === true && results.steps.popupBackToNative.ui.widthValue === 'native', 'dropdown native selection is reflected by the width switch and controls');
  await popup.evaluate(`document.getElementById('widthSwitch').click()`);
  await sleep(500);
  results.steps.popupRestoreUnlimited = { stored: await storage('biliWebEnhancerSettings'), ui: await popupState() };
  check(results.steps.popupRestoreUnlimited.stored.widthPreset === 'unlimited' && results.steps.popupRestoreUnlimited.ui.widthEnabled === true && results.steps.popupRestoreUnlimited.ui.widthValue === 'unlimited', 'after choosing native, the width switch restores the remembered unlimited preset');
  log('popup native and restore unlimited:', JSON.stringify(results.steps.popupBackToNative), JSON.stringify(results.steps.popupRestoreUnlimited));

  // Restore defaults before starting the layout-only section.
  await opt.evaluate(`document.getElementById('resetButton').click()`);
  await sleep(600);

  // ---------- Real Bilibili page with the actual MV3 content script ----------
  const measure = async (width, reload = false, expectedHeight = Math.round(width * 9 / 16)) => {
    await bili.send('Emulation.setDeviceMetricsOverride', { width, height: expectedHeight, deviceScaleFactor: 1, mobile: false });
    // A fresh load avoids Bilibili's own "wide layout stays wide after the
    // viewport shrinks" transition state in headless Chromium.
    if (reload) {
      await bili.send('Page.reload', { ignoreCache: true });
      await waitForPageReady();
    }
    // Hovering a recommendation may have scrolled the page. Always measure the
    // real top-of-page layout rather than Bilibili's sticky scrolled state.
    await bili.evaluate(`(() => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); })()`);
    // Bilibili's responsive layout can settle a little after the resize event.
    await sleep(2000);
    return bili.evaluate(`(() => {
      const r = n => Math.round(n * 10) / 10;
      const row = document.querySelector('.video-container-v1');
      const left = row?.querySelector(':scope > .left-container');
      const right = row?.querySelector(':scope > .right-container');
      const rec = document.querySelector('.recommend-list-v1');
      const nav = document.querySelector('.fixed-sidenav-storage');
      const titles = [...document.querySelectorAll('.recommend-list-v1 .video-page-card-small .card-box .info .title')];
      const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x:r(b.x), w:r(b.width), right:r(b.right), y:r(b.y), h:r(b.height) }; };
      const rb = box(right), lb = box(left), nb = box(nav);
      const overflowers = [...document.querySelectorAll('body *')].map(el => {
        const b = el.getBoundingClientRect();
        return { el, b };
      }).filter(({ b }) => b.width > 0 && (b.right > innerWidth + 1 || b.left < -1)).slice(0, 12).map(({ el, b }) => ({
        tag: el.tagName,
        id: el.id || '',
        cls: String(el.className || '').slice(0, 90),
        x: r(b.x), right: r(b.right), w: r(b.width),
        pos: getComputedStyle(el).position
      }));
      return {
        vw: innerWidth,
        row: box(row), left: lb, right: rb, nav: nb,
        rowPad: row ? getComputedStyle(row).paddingInline : null,
        rightMarginRight: right ? getComputedStyle(right).marginRight : null,
        rightMarginLeft: right ? getComputedStyle(right).marginLeft : null,
        appMaxWidth: getComputedStyle(document.getElementById('app')).maxWidth,
        docOverflow: document.documentElement.scrollWidth - innerWidth,
        rightOverflow: right ? right.scrollWidth - right.clientWidth : null,
        rightToNavGap: rb && nb ? r(nb.x - rb.right) : null,
        overlappingNav: !!(rb && nb && rb.right > nb.x),
        recWidth: rec ? r(rec.getBoundingClientRect().width) : null,
        cards: titles.length,
        titleDisplay: [...new Set(titles.map(el => getComputedStyle(el).display))],
        titleClamps: [...new Set(titles.map(el => getComputedStyle(el).webkitLineClamp))],
        clippedTitles: titles.filter(el => el.scrollHeight > el.clientHeight + 1).length,
        styleTag: !!document.getElementById('bili-web-enhancer-style'),
        styleLength: document.getElementById('bili-web-enhancer-style')?.textContent.length || 0,
        leftInlineStyle: left?.getAttribute('style') || '',
        leftClass: left?.className || '',
        rowInlineStyle: row?.getAttribute('style') || '',
        playerWidth: (() => { const p = document.getElementById('bilibili-player'); return p ? r(p.getBoundingClientRect().width) : null; })(),
        overflowers
      };
    })()`);
  };

  // Native layout, title explicitly off: proves the off switch restores two-line clamp.
  await saveSettings({ titleEnabled: false, titleMode: 'always', widthPreset: 'native', rightWidth: 480 });
  results.steps.nativeTitleOff = await measure(1920);
  check(results.steps.nativeTitleOff.titleClamps.join(',') === '2' && results.steps.nativeTitleOff.clippedTitles > 0 && results.steps.nativeTitleOff.styleLength === 0, 'native title-off restores two-line clamp with no injected CSS');
  log('native + title off @1920:', JSON.stringify(results.steps.nativeTitleOff));

  await saveSettings({ titleEnabled: true, titleMode: 'always', widthPreset: 'native', rightWidth: 480 });
  results.steps.nativeTitleAlways = await measure(1920);
  check(results.steps.nativeTitleAlways.titleClamps.join(',') === 'none' && results.steps.nativeTitleAlways.clippedTitles === 0 && results.steps.nativeTitleAlways.styleLength > 0, 'title always-expanded removes all clipping');
  log('native + title always @1920:', JSON.stringify(results.steps.nativeTitleAlways));
  let pageShot = await bili.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(dev, 'real-page-native-title-always.png'), Buffer.from(pageShot.data, 'base64'));

  await saveSettings({ titleEnabled: true, titleMode: 'hover', widthPreset: 'native', rightWidth: 480 });
  results.steps.nativeTitleHoverRest = await measure(1920);
  check(results.steps.nativeTitleHoverRest.titleClamps.join(',') === '2' && results.steps.nativeTitleHoverRest.clippedTitles > 0, 'hover mode starts in compact two-line state');
  const scrolledToHover=await bili.evaluate(`(() => { const t=[...document.querySelectorAll('.recommend-list-v1 .video-page-card-small .card-box .info .title')].find(el => el.scrollHeight > el.clientHeight + 1); if(!t) return false; t.closest('.video-page-card-small').scrollIntoView({behavior:'instant', block:'center'}); return true; })()`);
  await sleep(900);
  const hoverPoint = scrolledToHover ? await bili.evaluate(`(() => { const t=[...document.querySelectorAll('.recommend-list-v1 .video-page-card-small .card-box .info .title')].find(el => el.scrollHeight > el.clientHeight + 1); if(!t) return null; const b=t.closest('.video-page-card-small').getBoundingClientRect(); return { x: b.x + 20, y: b.y + 20 }; })()`) : null;
  results.steps.hoverPoint = hoverPoint;
  if (hoverPoint) {
    await bili.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hoverPoint.x, y: hoverPoint.y });
    await sleep(450);
  }
  results.steps.nativeTitleHovered = await bili.evaluate(`(() => { const els=[...document.querySelectorAll('.recommend-list-v1 .video-page-card-small .card-box .info .title')]; const open=els.filter(el => getComputedStyle(el).webkitLineClamp === 'none'); return { hoveredCards:document.querySelectorAll('.recommend-list-v1 .video-page-card-small:hover').length, unclampedTitles:open.length, total:els.length, clippedCurrently:els.filter(el=>el.scrollHeight>el.clientHeight+1).length }; })()`);
  check(results.steps.nativeTitleHovered.hoveredCards === 1 && results.steps.nativeTitleHovered.unclampedTitles === 1 && results.steps.nativeTitleHovered.total === 20, 'hovering one card expands exactly its title');
  log('native + title hover:', JSON.stringify(results.steps.nativeTitleHoverRest.clippedTitles), 'after pointer:', JSON.stringify(results.steps.nativeTitleHovered));
  await bili.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  await sleep(350);
  results.steps.nativeTitleAfterPointerLeave = await bili.evaluate(`(() => { const els=[...document.querySelectorAll('.recommend-list-v1 .video-page-card-small .card-box .info .title')]; return { hoveredCards:document.querySelectorAll('.recommend-list-v1 .video-page-card-small:hover').length, clampedTitles:els.filter(el=>getComputedStyle(el).webkitLineClamp === '2').length }; })()`);
  check(results.steps.nativeTitleAfterPointerLeave.hoveredCards === 0 && results.steps.nativeTitleAfterPointerLeave.clampedTitles === 20, 'pointer leave restores two-line clamp on all cards');
  log('native + title after pointer leaves:', JSON.stringify(results.steps.nativeTitleAfterPointerLeave));

  // Comfort 520: no override before 2320, widened and safe from 2320 onward.
  await saveSettings({ titleEnabled: true, titleMode: 'always', widthPreset: 'comfort', rightWidth: 520 });
  results.steps.comfort = {};
  for (const w of [1920, 2319, 2320, 2400, 2560]) results.steps.comfort[w] = await measure(w, true);
  log('comfort 520:', JSON.stringify(results.steps.comfort));
  const c = results.steps.comfort;
  for (const w of [1920, 2319, 2320, 2400, 2560]) {
    const v = c[w];
    check(v.docOverflow === 0 && v.overlappingNav === false && v.rightToNavGap >= 16 && v.clippedTitles === 0, 'comfort @' + w + ': no overflow/overlap and titles remain expanded');
  }
  check(c[1920].right.w === 411 && c[1920].rightMarginRight === '0px' && c[2319].right.w === 411 && c[2319].rightMarginRight === '0px', 'comfort: native sidebar untouched before 2320');
  for (const w of [2320, 2400, 2560]) {
    const v = c[w];
    check(v.right.w === 520 && v.recWidth === 520 && v.rightMarginRight === '52px', 'comfort @' + w + ': right column is 520px with 52px nav gutter');
    check(v.left.w === c[2319].left.w, 'comfort @' + w + ': main column width is not narrowed versus native');
  }

  // Light 440 stays native below 1700, then applies and reserves the 52px navigation gutter.
  await saveSettings({ titleEnabled: true, titleMode: 'always', widthPreset: 'light', rightWidth: 440 });
  results.steps.light = {};
  for (const w of [1280, 1600, 1699, 1700, 1920]) results.steps.light[w] = await measure(w, true);
  log('light 440:', JSON.stringify(results.steps.light));
  const l = results.steps.light;
  for (const w of [1280, 1600, 1699, 1700, 1920]) {
    const v = l[w];
    check(v.docOverflow === 0 && v.overlappingNav === false && v.rightToNavGap >= 16 && v.clippedTitles === 0, 'light @' + w + ': no overflow/overlap and titles remain expanded');
  }
  check(l[1280].right.w === 350 && l[1280].rightMarginRight === '0px' && l[1600].right.w === 350 && l[1600].rightMarginRight === '0px' && l[1699].right.w === 411 && l[1699].rightMarginRight === '0px', 'light: native sidebar untouched below 1700');
  for (const w of [1700, 1920]) {
    const v = l[w];
    check(v.right.w === 440 && v.recWidth === 440 && v.rightMarginRight === '52px', 'light @' + w + ': right column is 440px with 52px nav gutter');
  }
  check(l[1700].left.w === l[1699].left.w, 'light @1700: main column width is not narrowed at the threshold');

  // Custom pixel width: 510px is not a preset, activates at 1800 + 510.
  await saveSettings({ titleEnabled: true, titleMode: 'always', widthPreset: 'custom', rightWidth: 510 });
  results.steps.custom510Geometry = {};
  for (const w of [2309, 2310, 2400]) results.steps.custom510Geometry[w] = await measure(w, true);
  log('custom 510:', JSON.stringify(results.steps.custom510Geometry));
  const p = results.steps.custom510Geometry;
  for (const w of [2309, 2310, 2400]) {
    const v = p[w];
    check(v.docOverflow === 0 && v.overlappingNav === false && v.rightToNavGap >= 16 && v.clippedTitles === 0, 'custom 510 @' + w + ': no overflow/overlap and titles remain expanded');
  }
  check(p[2309].right.w === 411 && p[2309].rightMarginRight === '0px', 'custom 510: native sidebar untouched below its threshold');
  for (const w of [2310, 2400]) {
    const v = p[w];
    check(v.right.w === 510 && v.recWidth === 510 && v.rightMarginRight === '52px' && v.left.w === p[2309].left.w, 'custom 510 @' + w + ': applies 510px without narrowing the main column');
  }

  // Unlimited mode: exactly at 2260 the sidebar starts growing monotonically.
  await saveSettings({ titleEnabled: true, titleMode: 'always', widthPreset: 'unlimited', rightWidth: 480 });
  results.steps.unlimited = {};
  for (const w of [1920, 2259, 2260, 2300, 2400, 2560, 2800, 3000]) results.steps.unlimited[w] = await measure(w, true);
  log('unlimited:', JSON.stringify(results.steps.unlimited));
  const u = results.steps.unlimited;
  for (const w of [1920, 2259, 2260, 2300, 2400, 2560, 2800, 3000]) {
    const v = u[w];
    check(v.docOverflow === 0 && v.overlappingNav === false && v.rightToNavGap >= 16 && v.clippedTitles === 0, 'unlimited @' + w + ': no overflow/overlap and titles remain expanded');
  }
  check(u[1920].right.w === 411 && u[1920].rightMarginRight === '0px' && u[1920].appMaxWidth === '2560px' && u[2259].right.w === 411 && u[2259].rightMarginRight === '0px', 'unlimited: native layout untouched below 2260');
  for (const w of [2260, 2300, 2400, 2560, 2800, 3000]) {
    const v = u[w];
    check(v.appMaxWidth === 'none' && v.rightMarginRight === '52px' && near(v.recWidth, w - 1796, 0.8) && near(v.right.w, w - 1796, 0.8), 'unlimited @' + w + ': right column takes all spare width');
    check(v.left.w === u[2259].left.w, 'unlimited @' + w + ': main column width stays at native size');
  }
  for (const a of [2260, 2300, 2400, 2560, 2800]) {
    const b = a === 2260 ? 2300 : a === 2300 ? 2400 : a === 2400 ? 2560 : a === 2560 ? 2800 : 3000;
    check(u[b].recWidth > u[a].recWidth && near(u[b].recWidth - u[a].recWidth, b - a, 0.8), 'unlimited: sidebar grows one-for-one from ' + a + ' to ' + b);
  }
  // Capture the README illustration at the documented 2400 px viewport,
  // after a fresh load so Bilibili's own lazy content has time to settle.
  await measure(2400, true);
  await sleep(5000);
  pageShot = await bili.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(dev, 'real-page-unlimited-2400.png'), Buffer.from(pageShot.data, 'base64'));

  // Content script must notice a storage change immediately (no reload).
  await saveSettings({ titleEnabled: false, titleMode: 'hover', widthPreset: 'native', rightWidth: 480 });
  results.steps.liveUpdateNativeTitleOff = await bili.evaluate(`(() => ({ styleLength: document.getElementById('bili-web-enhancer-style')?.textContent.length || 0, clamp:[...new Set([...document.querySelectorAll('.recommend-list-v1 .video-page-card-small .card-box .info .title')].map(el=>getComputedStyle(el).webkitLineClamp))] }))()`);
  check(results.steps.liveUpdateNativeTitleOff.styleLength === 0 && results.steps.liveUpdateNativeTitleOff.clamp.join(',') === '2', 'storage change applies immediately without a page reload');
  log('live update to native title off:', JSON.stringify(results.steps.liveUpdateNativeTitleOff));

  // If Bilibili replaces the style node, the MutationObserver re-attaches it.
  await saveSettings({ titleEnabled: true, titleMode: 'always', widthPreset: 'comfort', rightWidth: 520 });
  await bili.evaluate(`document.getElementById('bili-web-enhancer-style')?.remove()`);
  await sleep(500);
  results.steps.reattach = await bili.evaluate(`(() => ({ styleTag: !!document.getElementById('bili-web-enhancer-style'), count: document.querySelectorAll('#bili-web-enhancer-style').length }))()`);
  check(results.steps.reattach.styleTag === true && results.steps.reattach.count === 1, 'content script reattaches its style node if removed');
  log('style reattach:', JSON.stringify(results.steps.reattach));

  if (failures.length) throw new Error('Probe assertions failed: ' + failures.join('; '));
  results.ok = true;
} catch (error) {
  results.ok = false;
  results.error = error?.stack || String(error);
  console.error(results.error);
  process.exitCode = 1;
} finally {
  await saveReport();
  try { await opt?.send('Browser.close'); } catch {}
  await sleep(700);
  try { edge.kill(); } catch {}
  await sleep(700);
  try { await rm(profile, { recursive: true, force: true }); } catch {}
}
