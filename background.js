// Persist automation state so content script can restore after reload
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'SET_AUTOMATION') {
    chrome.storage.local.set({ automationEnabled: msg.enabled }, () => sendResponse({ ok: true }));
    return true;
  }
});
