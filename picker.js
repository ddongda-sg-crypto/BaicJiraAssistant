const sourceInfoEl = document.getElementById("sourceInfo");
const listContainerEl = document.getElementById("listContainer");
const selectAllBtn = document.getElementById("selectAllBtn");
const unselectAllBtn = document.getElementById("unselectAllBtn");
const downloadBtn = document.getElementById("downloadBtn");
const baseFolderInputEl = document.getElementById("baseFolderInput");
const savePathBtn = document.getElementById("savePathBtn");
const folderPreviewEl = document.getElementById("folderPreview");
const progressContainerEl = document.getElementById("progressContainer");
const progressSummaryEl = document.getElementById("progressSummary");

const STORAGE_KEY = "baseFolder";
const DEFAULT_BASE_FOLDER = "";

const query = new URLSearchParams(location.search);
const tabId = Number(query.get("tabId"));
const sourceUrl = query.get("src") || "";
const errorMessage = query.get("error") || "";

let items = [];
let pageMeta = {
  issueId: "unknown",
  issueTitle: "untitled"
};

let activeDownloadIds = new Set();
let downloadTasks = [];

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "--";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function decodeDisplayName(name) {
  const value = String(name || "").trim();
  if (!value) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function sanitizePathPart(input) {
  const raw = String(input || "").trim();
  if (!raw) return "_";

  const replaced = raw
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .replace(/\s+/g, " ")
    .replace(/[\. ]+$/g, "")
    .trim();

  return replaced || "_";
}

function sanitizeRelativePath(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";

  const normalized = raw.replace(/\\+/g, "/");
  const isAbsolutePath = normalized.startsWith("/") || /^[A-Za-z]:\//.test(normalized);
  if (isAbsolutePath) {
    return "";
  }

  const parts = normalized
    .split("/")
    .filter((part) => part && part.trim())
    .map((part) => sanitizePathPart(part))
    .filter(Boolean);

  return parts.length ? parts.join("/") : "";
}

function toMmddFolder() {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${mm}${dd}`;
}

function buildIssueFolder() {
  const id = sanitizePathPart(pageMeta.issueId || "unknown");
  const title = sanitizePathPart(pageMeta.issueTitle || "untitled");
  return `${id}_${title}`;
}

function getBaseFolder() {
  return sanitizeRelativePath(baseFolderInputEl.value || DEFAULT_BASE_FOLDER);
}

function buildRelativeFolder() {
  return [getBaseFolder(), toMmddFolder(), buildIssueFolder()].filter(Boolean).join("/");
}

function updateFolderPreview() {
  folderPreviewEl.textContent = `下载路径预览：下载目录/${buildRelativeFolder()}`;
}

function makeAbsolute(url) {
  try {
    return new URL(url, sourceUrl).toString();
  } catch {
    return "";
  }
}

function getNameFromUrl(url) {
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    if (!last) return parsed.hostname;
    try {
      return decodeURIComponent(last);
    } catch {
      return last;
    }
  } catch {
    return url;
  }
}

function renderList() {
  listContainerEl.innerHTML = "";

  if (!items.length) {
    listContainerEl.innerHTML = '<div class="empty">未找到可下载的日志/视频文件。</div>';
    return;
  }

  const fragment = document.createDocumentFragment();

  items.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = `item-${index}`;
    checkbox.dataset.index = String(index);
    checkbox.checked = true;

    const label = document.createElement("label");
    label.setAttribute("for", checkbox.id);

    const nameEl = document.createElement("span");
    nameEl.className = "name";
    nameEl.textContent = decodeDisplayName(item.name);

    const urlEl = document.createElement("span");
    urlEl.className = "url";
    urlEl.textContent = item.url;

    label.appendChild(nameEl);
    label.appendChild(urlEl);
    row.appendChild(checkbox);
    row.appendChild(label);

    fragment.appendChild(row);
  });

  listContainerEl.appendChild(fragment);
}

function renderProgress() {
  if (!downloadTasks.length) {
    progressSummaryEl.textContent = "暂无下载任务";
    progressContainerEl.innerHTML = '<div class="empty">点击下载后在这里显示每个文件进度。</div>';
    return;
  }

  const completed = downloadTasks.filter((task) => task.state === "complete").length;
  const failed = downloadTasks.filter((task) => task.state === "interrupted").length;
  const inProgress = downloadTasks.filter((task) => task.state === "in_progress").length;
  progressSummaryEl.textContent = `进行中 ${inProgress}，完成 ${completed}，失败 ${failed}`;

  progressContainerEl.innerHTML = "";
  const fragment = document.createDocumentFragment();

  downloadTasks.forEach((task, index) => {
    const percent =
      task.totalBytes > 0
        ? Math.min(100, Math.floor((task.receivedBytes / task.totalBytes) * 100))
        : task.state === "complete"
          ? 100
          : 0;

    let statusText = "下载中";
    if (task.state === "complete") statusText = "完成";
    if (task.state === "interrupted") statusText = task.error ? `失败(${task.error})` : "失败";

    const itemEl = document.createElement("div");
    itemEl.className = "progress-item";

    const nameEl = document.createElement("div");
    nameEl.className = "progress-name";
    nameEl.textContent = decodeDisplayName(task.fileName);

    const metaEl = document.createElement("div");
    metaEl.className = "progress-meta";

    const leftEl = document.createElement("span");
    leftEl.textContent = statusText;

    const rightEl = document.createElement("span");
    rightEl.textContent = `${formatBytes(task.receivedBytes)} / ${task.totalBytes > 0 ? formatBytes(task.totalBytes) : "未知"} (${percent}%)`;

    metaEl.appendChild(leftEl);
    metaEl.appendChild(rightEl);

    const barEl = document.createElement("div");
    barEl.className = "progress-bar";

    const fillEl = document.createElement("div");
    fillEl.className = "progress-fill";
    fillEl.style.width = `${percent}%`;

    barEl.appendChild(fillEl);

    itemEl.appendChild(nameEl);
    itemEl.appendChild(metaEl);
    itemEl.appendChild(barEl);

    if (task.state === "interrupted") {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "retry-btn";
      retryBtn.dataset.index = String(index);
      retryBtn.textContent = "重试";
      itemEl.appendChild(retryBtn);
    }

    fragment.appendChild(itemEl);
  });

  progressContainerEl.appendChild(fragment);
}

function addTask(fileName, url) {
  downloadTasks.push({
    id: null,
    fileName,
    url,
    state: "in_progress",
    receivedBytes: 0,
    totalBytes: 0,
    error: ""
  });
  renderProgress();
  return downloadTasks.length - 1;
}

function updateTaskById(downloadId, updater) {
  const index = downloadTasks.findIndex((task) => task.id === downloadId);
  if (index < 0) return;
  updater(downloadTasks[index]);
  renderProgress();
}

function updateTaskByIndex(index, updater) {
  if (index < 0 || index >= downloadTasks.length) return;
  updater(downloadTasks[index]);
  renderProgress();
}

function allFinished() {
  return downloadTasks.length > 0 && downloadTasks.every((task) => task.state !== "in_progress");
}

function startDownload(url, filename) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download(
      {
        url,
        filename,
        conflictAction: "uniquify",
        saveAs: false
      },
      (downloadId) => {
        if (chrome.runtime.lastError || !downloadId) {
          reject(new Error(chrome.runtime.lastError?.message || "下载启动失败"));
          return;
        }
        resolve(downloadId);
      }
    );
  });
}

async function extractItemsFromPage() {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const map = new Map();

      const getIssueMeta = () => {
        const titleFromDom =
          document.querySelector("h1")?.textContent?.trim() ||
          document.querySelector("h2")?.textContent?.trim() ||
          document.title ||
          "untitled";

        const getRedmineSubjectTitle = () => {
          const candidates = [
            "#content .issue .subject h3",
            "#content .issue .subject .value",
            "#content .subject h3",
            "#content .subject .value",
            ".issue .subject h3",
            ".issue .subject .value"
          ];

          for (const selector of candidates) {
            const text = document.querySelector(selector)?.textContent?.trim();
            if (text) {
              return text;
            }
          }

          return "";
        };

        const jiraMatch = location.pathname.match(/\/browse\/([A-Za-z0-9_-]+)/);
        if (jiraMatch) {
          return {
            issueId: jiraMatch[1],
            issueTitle: titleFromDom.replace(new RegExp(`^${jiraMatch[1]}\\s*[-:：]?\\s*`, "i"), "")
          };
        }

        const redmineMatch = location.pathname.match(/\/issues\/(\d+)/);
        if (redmineMatch) {
          const redmineSubject = getRedmineSubjectTitle();
          const fallbackTitle =
            document.querySelector("#content .issue h3")?.textContent?.trim() ||
            titleFromDom;

          return {
            issueId: redmineMatch[1],
            issueTitle: (redmineSubject || fallbackTitle || "untitled").replace(
              /^#?\d+\s*[-:：]?\s*/,
              ""
            )
          };
        }

        return {
          issueId: "unknown",
          issueTitle: titleFromDom
        };
      };

      const put = (url, name) => {
        if (!url) return;
        const key = url.trim();
        if (!key) return;

        const getAttachmentUniqueKey = (hrefValue) => {
          try {
            const parsed = new URL(hrefValue, location.href);
            const path = parsed.pathname || "";
            const match = path.match(/^\/attachments(?:\/download)?\/(\d+)(?:\/|$)/i);
            if (match) {
              return `attachment-id-${match[1]}`;
            }
          } catch {
          }
          return key;
        };

        const isDirectDownloadLink = (hrefValue) => {
          try {
            const parsed = new URL(hrefValue, location.href);
            return /\/attachments\/download\/\d+(?:\/|$)/i.test(parsed.pathname || "");
          } catch {
            return false;
          }
        };

        const mapKey = getAttachmentUniqueKey(key);

        const isGenericName = (value) => {
          const text = String(value || "").trim().toLowerCase();
          if (!text) return true;
          return /^(查看|预览|打开|下载|download|view|open|file|附件)$/i.test(text);
        };

        const getNameFromHref = (hrefValue) => {
          try {
            const pathname = new URL(hrefValue, location.href).pathname;
            const part = pathname.split("/").filter(Boolean).pop() || "";
            const decoded = decodeURIComponent(part);
            if (!decoded || /^\d+$/.test(decoded)) return "";
            return decoded;
          } catch {
            return "";
          }
        };

        const normalizedName = String(name || "").trim();
        const fallbackName = getNameFromHref(key);
        const candidateName = isGenericName(normalizedName)
          ? fallbackName || normalizedName || key
          : normalizedName;

        if (map.has(mapKey)) {
          const existing = map.get(mapKey);
          const existingName = String(existing?.name || "").trim();
          const betterName =
            isGenericName(existingName) && !isGenericName(candidateName)
              ? candidateName
              : existingName || candidateName;

          const existingUrl = String(existing?.url || "").trim();
          const betterUrl =
            !isDirectDownloadLink(existingUrl) && isDirectDownloadLink(key)
              ? key
              : existingUrl || key;

          map.set(mapKey, {
            url: betterUrl,
            name: betterName || key
          });
          return;
        }

        map.set(mapKey, {
          url: key,
          name: candidateName || key
        });
      };

      const findAttachmentRoots = () => {
        const selectors = [
          "#attachmentmodule",
          "[id*='attachmentmodule']",
          "[data-test-id*='attachment']",
          ".attachments",
          "#issue_attachments",
          "#relations .attachments"
        ];

        const roots = [];
        const seen = new Set();
        selectors.forEach((selector) => {
          document.querySelectorAll(selector).forEach((el) => {
            if (!seen.has(el)) {
              seen.add(el);
              roots.push(el);
            }
          });
        });

        return roots;
      };

      const isValidAttachmentLink = (href) => {
        if (!href) return false;
        const value = href.trim();
        if (!value || value.startsWith("javascript:") || value.startsWith("#")) {
          return false;
        }

        const lower = value.toLowerCase();
        if (lower.startsWith("mailto:")) return false;

        const downloadPattern =
          /(\/secure\/attachment\/|\/attachments\/download\/|[?&](download|attachment)=)/i;
        const filePattern =
          /\.(log|txt|zip|gz|tgz|tar|mp4|mov|avi|mkv|webm|mp3|wav|csv|json|xml|pdf|png|jpg|jpeg)$/i;

        return downloadPattern.test(value) || filePattern.test(value.split("?")[0]);
      };

      const attachmentRoots = findAttachmentRoots();

      attachmentRoots.forEach((root) => {
        root.querySelectorAll("a[href]").forEach((a) => {
          const href = a.getAttribute("href") || a.href || "";
          if (isValidAttachmentLink(href)) {
            const text = (a.textContent || "").trim();
            const title = (a.getAttribute("title") || "").trim();
            put(a.href || href, title || text);
          }
        });

        root.querySelectorAll("video[src], source[src]").forEach((el) => {
          put(el.src, "video");
        });
      });

      return {
        items: Array.from(map.values()),
        meta: getIssueMeta()
      };
    }
  });

  if (!result || typeof result !== "object") {
    return {
      items: [],
      meta: {
        issueId: "unknown",
        issueTitle: "untitled"
      }
    };
  }

  return {
    items: Array.isArray(result.items) ? result.items : [],
    meta: result.meta || {
      issueId: "unknown",
      issueTitle: "untitled"
    }
  };
}

function getCheckedItems() {
  const checkedIndices = Array.from(
    listContainerEl.querySelectorAll('input[type="checkbox"]:checked')
  ).map((el) => Number(el.dataset.index));

  return checkedIndices.map((index) => items[index]).filter(Boolean);
}

function removeDuplicateHtmlItems(inputItems) {
  const stemWithNonHtml = new Set();

  inputItems.forEach((item) => {
    const name = String(item.name || "").trim();
    if (!name) return;
    if (!/\.html?$/i.test(name)) {
      stemWithNonHtml.add(name.replace(/\.[^.]+$/, "").toLowerCase());
    }
  });

  return inputItems.filter((item) => {
    const name = String(item.name || "").trim();
    if (!/\.html?$/i.test(name)) {
      return true;
    }

    const stem = name.replace(/\.[^.]+$/, "").toLowerCase();
    return !stemWithNonHtml.has(stem);
  });
}

async function downloadChecked() {
  const selected = getCheckedItems();
  if (!selected.length) {
    alert("请先选择至少一个文件。");
    return;
  }

  downloadBtn.disabled = true;
  downloadTasks = [];
  activeDownloadIds = new Set();
  renderProgress();

  const folder = buildRelativeFolder();

  for (const item of selected) {
    const cleanName = sanitizePathPart(item.name || getNameFromUrl(item.url));
    const targetPath = `${folder}/${cleanName}`;
    const taskIndex = addTask(targetPath, item.url);

    try {
      const downloadId = await startDownload(item.url, targetPath);
      downloadTasks[taskIndex].id = downloadId;
      activeDownloadIds.add(downloadId);
      renderProgress();
    } catch (error) {
      downloadTasks[taskIndex].state = "interrupted";
      downloadTasks[taskIndex].error = error?.message || "下载启动失败";
      renderProgress();
    }
  }

  if (allFinished()) {
    downloadBtn.disabled = false;
  }
}

async function retryDownloadByIndex(index) {
  const task = downloadTasks[index];
  if (!task || !task.url || task.state !== "interrupted") {
    return;
  }

  downloadBtn.disabled = true;
  updateTaskByIndex(index, (item) => {
    item.state = "in_progress";
    item.error = "";
    item.receivedBytes = 0;
    item.totalBytes = 0;
    item.id = null;
  });

  try {
    const downloadId = await startDownload(task.url, task.fileName);
    updateTaskByIndex(index, (item) => {
      item.id = downloadId;
    });
    activeDownloadIds.add(downloadId);
  } catch (error) {
    updateTaskByIndex(index, (item) => {
      item.state = "interrupted";
      item.error = error?.message || "下载启动失败";
    });
  }

  if (allFinished()) {
    downloadBtn.disabled = false;
  }
}

function toggleAll(checked) {
  listContainerEl
    .querySelectorAll('input[type="checkbox"]')
    .forEach((checkbox) => {
      checkbox.checked = checked;
    });
}

async function init() {
  if (errorMessage) {
    sourceInfoEl.textContent = "";
    listContainerEl.innerHTML = `<div class="empty">${errorMessage}</div>`;
    downloadBtn.disabled = true;
    selectAllBtn.disabled = true;
    unselectAllBtn.disabled = true;
    return;
  }

  sourceInfoEl.textContent = `当前页面：${sourceUrl}`;

  const stored = await chrome.storage.local.get([STORAGE_KEY]);
  baseFolderInputEl.value = stored[STORAGE_KEY] || DEFAULT_BASE_FOLDER;
  updateFolderPreview();

  if (!Number.isInteger(tabId) || tabId <= 0) {
    listContainerEl.innerHTML = '<div class="empty">无法识别目标标签页。</div>';
    return;
  }

  try {
    const extracted = await extractItemsFromPage();
    pageMeta = {
      issueId: extracted.meta.issueId || "unknown",
      issueTitle: extracted.meta.issueTitle || "untitled"
    };

    items = extracted.items
      .map((item) => {
        const absolute = makeAbsolute(item.url);
        const fallbackName = getNameFromUrl(absolute);
        return {
          url: absolute,
          name: decodeDisplayName((item.name || "").trim()) || fallbackName
        };
      })
      .filter((item) => item.url.startsWith("http"));

    items = removeDuplicateHtmlItems(items);
  } catch (error) {
    listContainerEl.innerHTML = `<div class="empty">抓取失败：${error?.message || error}</div>`;
    return;
  }

  updateFolderPreview();
  renderList();
  renderProgress();
}

selectAllBtn.addEventListener("click", () => toggleAll(true));
unselectAllBtn.addEventListener("click", () => toggleAll(false));
downloadBtn.addEventListener("click", downloadChecked);
baseFolderInputEl.addEventListener("input", updateFolderPreview);
savePathBtn.addEventListener("click", async () => {
  const rawInput = String(baseFolderInputEl.value || "").trim();
  const isAbsolutePath = rawInput.startsWith("/") || /^[A-Za-z]:[\\/]/.test(rawInput);
  const value = getBaseFolder();

  if (isAbsolutePath) {
    alert("浏览器扩展不能直接保存到绝对路径。已改为系统下载目录下保存，请填写相对子目录（如 teamA/jira）。");
  }

  baseFolderInputEl.value = value;
  await chrome.storage.local.set({ [STORAGE_KEY]: value });
  updateFolderPreview();
});

progressContainerEl.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  if (!target.classList.contains("retry-btn")) {
    return;
  }

  const index = Number(target.dataset.index);
  if (Number.isInteger(index) && index >= 0) {
    retryDownloadByIndex(index);
  }
});

chrome.downloads.onChanged.addListener((delta) => {
  if (!activeDownloadIds.has(delta.id)) return;

  updateTaskById(delta.id, (task) => {
    if (delta.bytesReceived?.current != null) {
      task.receivedBytes = delta.bytesReceived.current;
    }
    if (delta.totalBytes?.current != null) {
      task.totalBytes = delta.totalBytes.current;
    }
    if (delta.state?.current === "complete") {
      task.state = "complete";
      task.receivedBytes = task.totalBytes || task.receivedBytes;
    }
    if (delta.state?.current === "interrupted") {
      task.state = "interrupted";
      task.error = delta.error?.current || "interrupted";
    }
  });

  if (allFinished()) {
    downloadBtn.disabled = false;
  }
});

init();
