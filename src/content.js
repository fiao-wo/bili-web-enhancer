/*
 * Runs in the isolated content-script world on www.bilibili.com.
 * It injects one <style> element; it does not touch page JavaScript,
 * network requests, accounts, cookies, or any DOM nodes other than the style.
 */
(function () {
  'use strict';

  const api = globalThis.BiliWebEnhancerSettings;
  if (!api) return;

  const STYLE_ID = 'bili-web-enhancer-style';
  let style = null;
  let current = api.normalizeSettings(api.DEFAULTS);
  let ready = false;

  function mountStyle() {
    if (!ready) return;
    if (style && style.isConnected) return;
    const parent = document.head || document.documentElement;
    if (!parent) return;
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      style.setAttribute('data-bili-web-enhancer', '1');
    }
    style.textContent = api.buildCss(current);
    parent.appendChild(style);
  }

  function apply(raw) {
    current = api.normalizeSettings(raw);
    if (!style) {
      mountStyle();
      return;
    }
    if (!style.isConnected) {
      mountStyle();
      return;
    }
    style.textContent = api.buildCss(current);
  }

  try {
    chrome.storage.local.get(api.STORAGE_KEY).then(function (stored) {
      ready = true;
      apply(stored ? stored[api.STORAGE_KEY] : api.DEFAULTS);

      // Bilibili's client-side navigation can replace the document head.
      // Re-attach the same style element if that happens.
      const observer = new MutationObserver(function () {
        if (style && !style.isConnected) mountStyle();
      });
      if (document.documentElement) {
        observer.observe(document.documentElement, { childList: true, subtree: true });
      }
    }).catch(function () {
      // Keep Chrome's default page untouched if storage is unavailable.
    });

    chrome.storage.onChanged.addListener(function (changes, areaName) {
      if (areaName !== 'local' || !Object.prototype.hasOwnProperty.call(changes, api.STORAGE_KEY)) return;
      apply(changes[api.STORAGE_KEY].newValue);
    });
  } catch (error) {
    // An extension reload invalidates the old content script's chrome API.
    // Leaving the page untouched is preferable to throwing.
  }
})();
