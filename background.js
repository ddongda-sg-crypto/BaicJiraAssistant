const MENU_ID = "baic-jira-assistant-open";

function isSupportedUrl(urlString) {
  try {
    const url = new URL(urlString);
    const jiraIssuePathRegex = /^\/browse\/[A-Za-z][A-Za-z0-9_]+-\d+$/;
    const isJira =
      (url.protocol === "https:" || url.protocol === "http:") &&
      jiraIssuePathRegex.test(url.pathname);

    const isRedmine =
      url.protocol === "http:" &&
      url.hostname === "redmine2.adayotsp.com" &&
      url.port === "1889" &&
      url.pathname.startsWith("/issues/");

    return isJira || isRedmine;
  } catch {
    return false;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "BaicJiraAssistant",
    contexts: ["page"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id || !tab.url) {
    return;
  }

  if (!isSupportedUrl(tab.url)) {
    const invalidUrl = chrome.runtime.getURL(
      `picker.html?error=${encodeURIComponent("当前页面不是支持的 Jira/Redmine 任务页面")}`
    );
    chrome.tabs.create({ url: invalidUrl });
    return;
  }

  const pickerUrl = chrome.runtime.getURL(
    `picker.html?tabId=${tab.id}&src=${encodeURIComponent(tab.url)}`
  );
  chrome.tabs.create({ url: pickerUrl });
});