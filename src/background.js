/*
 * Toolbar clicks open popup.html through manifest action.default_popup, so no
 * action.onClicked listener is needed. A fresh install still opens the full
 * settings page once for onboarding.
 */
chrome.runtime.onInstalled.addListener(function (details) {
  if (details.reason === 'install') chrome.runtime.openOptionsPage();
});
