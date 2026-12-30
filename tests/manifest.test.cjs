const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

test('manifest is MV3, has only storage permission, and does not ask for broad host access', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.name, '右侧推荐栏宽度与标题自定义');
  assert.equal(manifest.version, '0.1.5');
  assert.ok(manifest.description.length > 0);
});

test('every manifest file reference exists and icon files are non-empty', () => {
  const scripts = manifest.content_scripts.flatMap(entry => entry.js);
  assert.deepEqual(scripts, ['src/shared.js', 'src/content.js']);
  const files = [
    manifest.background.service_worker,
    manifest.options_ui.page,
    manifest.action.default_popup,
    'popup.css',
    'src/popup.js',
    ...scripts,
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon)
  ];
  for (const relative of files) {
    const target = path.join(root, relative);
    assert.equal(fs.existsSync(target), true, relative);
    assert.ok(fs.statSync(target).size > 0, relative);
  }
  assert.equal(manifest.content_scripts[0].matches[0], 'https://www.bilibili.com/*');
  assert.equal(manifest.content_scripts[0].run_at, 'document_start');
});

test('options page loads local scripts only and has accessible switch and labels', () => {
  const html = fs.readFileSync(path.join(root, 'options.html'), 'utf8');
  assert.ok(html.includes('<html lang="zh-CN">'));
  assert.ok(html.includes('id="titleEnabled"'));
  assert.ok(html.includes('role="switch"'));
  assert.ok(html.includes('id="customWidth"'));
  assert.ok(html.includes('min="240" max="640"'));
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(html.includes('src="src/shared.js"'));
  assert.ok(html.includes('src="src/options.js"'));
  assert.equal(/<script[^>]+https?:/i.test(html), false);
  assert.equal(/<link[^>]+https?:/i.test(html), false);
});

test('toolbar action opens a compact popup with two switches and two current-value dropdowns', () => {
  assert.equal(manifest.action.default_popup, 'popup.html');
  const files = [
    manifest.action.default_popup,
    'popup.css',
    'src/popup.js'
  ];
  for (const relative of files) {
    const target = path.join(root, relative);
    assert.equal(fs.existsSync(target), true, relative);
    assert.ok(fs.statSync(target).size > 0, relative);
  }
  const html = fs.readFileSync(path.join(root, manifest.action.default_popup), 'utf8');
  assert.ok(html.includes('<html lang="zh-CN">'));
  assert.ok(html.includes('src="src/shared.js"'));
  assert.ok(html.includes('src="src/popup.js"'));
  assert.equal((html.match(/role="switch"/g) || []).length, 2);
  assert.ok(html.includes('id="widthSwitch"'));
  assert.ok(html.includes('id="titleSwitch"'));
  assert.ok(html.includes('id="widthSwitch" type="button" role="switch" aria-checked="false"'));
  assert.ok(html.includes('id="titleSwitch" type="button" role="switch" aria-checked="true"'));
  for (const value of ['native', 'light', 'comfort', 'large', 'unlimited']) {
    assert.ok(html.includes('value="' + value + '"'), value);
  }
  assert.ok(html.includes('id="widthSelect"'));
  assert.ok(html.includes('id="titleSelect"'));
  assert.ok(html.includes('value="always"'));
  assert.ok(html.includes('value="hover"'));
  assert.ok(html.includes('>完整展开</option>'));
  assert.ok(html.includes('>指针展开</option>'));
  assert.ok(html.includes('id="advancedButton"'));
  assert.equal(html.includes('role="radiogroup"'), false);
  assert.ok(html.includes('aria-live="polite"'));
  assert.equal(/<script[^>]+https?:/i.test(html), false);
  assert.equal(/<link[^>]+https?:/i.test(html), false);
});

test('background delegates toolbar clicks to the popup and keeps local-only onboarding', () => {
  const script = fs.readFileSync(path.join(root, manifest.background.service_worker), 'utf8');
  assert.equal(script.includes('chrome.action.onClicked'), false);
  assert.ok(script.includes('chrome.runtime.onInstalled'));
  assert.ok(script.includes("details.reason === 'install'"));
});
