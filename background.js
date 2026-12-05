const SUPPORTED_PREFIX = "https://my.newtonschool.co/playground/code/";
async function updateBadge(tabId, url) {
  const { showBadge = true } = await chrome.storage.local.get("showBadge");
  const supported = Boolean(showBadge && url && url.startsWith(SUPPORTED_PREFIX));
  if (tabId == null) return;
  await chrome.action.setBadgeText({ tabId, text: supported ? "N" : "" });
  if (supported) await chrome.action.setBadgeBackgroundColor({ tabId, color: "#397DDE" });
}
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  await updateBadge(tabId, tab?.url || "");
});
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" || changeInfo.url) await updateBadge(tabId, tab.url || "");
});
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || !changes.showBadge) return;
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) await updateBadge(tab.id, tab.url || "");
});
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "NST_UPDATE_BADGE") {
    chrome.tabs.query({}).then(tabs => tabs.forEach(tab => updateBadge(tab.id, tab.url || "")));
  }
});
