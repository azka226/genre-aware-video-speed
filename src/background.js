// Service worker: shows the current speed as the toolbar badge for each tab.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'badge' || !sender.tab) return;
  const tabId = sender.tab.id;
  chrome.action.setBadgeText({ tabId, text: msg.text || '' }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: msg.live ? '#c62828' : '#1565c0' }).catch(() => {});
});
