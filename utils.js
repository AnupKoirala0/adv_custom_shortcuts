// utils.js

/**
 * Normalize shortcut string for consistent comparison
 */
function normalizeShortcut(shortcut) {
  if (!shortcut) return "";

  const parts = shortcut
    .toLowerCase()
    .split("+")
    .map((s) => s.trim())
    .filter(Boolean);

  const modifiersOrder = ["ctrl", "shift", "alt", "meta"];
  const mods = [];
  let key = "";

  for (const part of parts) {
    if (modifiersOrder.includes(part)) {
      mods.push(part);
    } else {
      key = part;
    }
  }

  // Sort modifiers in consistent order
  mods.sort((a, b) => modifiersOrder.indexOf(a) - modifiersOrder.indexOf(b));

  return (
    mods.map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join("+") +
    (mods.length && key ? "+" : "") +
    key.charAt(0).toUpperCase() +
    key.slice(1)
  );
}

function isShortcutFormatValid(shortcut) {
  if (!shortcut) return false;
  // Must have at least one modifier + a key
  const parts = shortcut.split("+");
  if (parts.length < 2) return false;

  const validModifiers = ["ctrl", "shift", "alt", "meta"];
  const modifiers = parts.slice(0, -1).map((p) => p.toLowerCase());
  const key = parts[parts.length - 1];

  // Check if all modifiers are valid
  if (!modifiers.every((mod) => validModifiers.includes(mod))) return false;

  // Key should be non-empty
  return key && key.length > 0;
}

function formatShortcutKey(event) {
  const numericKey = /^(?:Digit|Numpad)([0-9])$/.exec(event.code || "");
  if (numericKey) return numericKey[1];

  if (event.key === " ") return "Space";
  return event.key.length === 1
    ? event.key.toUpperCase()
    : event.key;
}

/**
 * Extended list of Firefox reserved shortcuts
 */
const reservedShortcuts = new Set([
  // Navigation
  "Alt+Left",
  "Ctrl+[",
  "Backspace",
  "Alt+Right",
  "Ctrl+]",
  "Shift+Backspace",
  "Alt+Home",
  "Ctrl+Home",
  "F5",
  "Ctrl+R",
  "Ctrl+F5",
  "Ctrl+Shift+R",

  // Page navigation
  "Tab",
  "Shift+Tab",
  "PageDown",
  "Space",
  "PageUp",
  "Shift+Space",
  "End",
  "Ctrl+Down",
  "Home",
  "Ctrl+Up",
  "F6",
  "Shift+F6",

  // Basic actions
  "Ctrl+P",
  "Alt+Enter",
  "Ctrl+S",
  "Ctrl++",
  "Ctrl+-",
  "Ctrl+0",
  "Ctrl+C",
  "Ctrl+X",
  "Delete",
  "Ctrl+Backspace",
  "Ctrl+Delete",
  "Ctrl+Left",
  "Ctrl+Right",
  "Ctrl+End",
  "Ctrl+V",
  "Ctrl+Shift+V",
  "Ctrl+Y",
  "Ctrl+Shift+Z",
  "Ctrl+A",
  "Ctrl+Z",

  // Search
  "Ctrl+F",
  "F3",
  "Ctrl+G",
  "Shift+F3",
  "Ctrl+Shift+G",
  "Ctrl+K",
  "Ctrl+E",

  // Bookmarks and history
  "Ctrl+J",
  "Ctrl+H",
  "Ctrl+Shift+H",
  "Ctrl+Shift+Delete",
  "Ctrl+D",
  "Ctrl+B",
  "Ctrl+Shift+B",
  "Ctrl+Shift+O",

  // Tabs and windows
  "Ctrl+W",
  "Ctrl+F4",
  "Ctrl+Shift+W",
  "Alt+F4",
  "Ctrl+Tab",
  "Ctrl+Q",
  "Ctrl+PageUp",
  "Ctrl+Shift+Tab",
  "Ctrl+PageDown",
  "Alt+1",
  "Alt+2",
  "Alt+3",
  "Alt+4",
  "Alt+5",
  "Alt+6",
  "Alt+7",
  "Alt+8",
  "Alt+9",
  "Ctrl+Shift+PageUp",
  "Ctrl+Shift+PageDown",
  "Ctrl+M",
  "Ctrl+T",
  "Ctrl+N",
  "Ctrl+Shift+P",
  "Ctrl+Shift+T",
  "Ctrl+Shift+N",

  // Developer tools
  "F12",
  "Ctrl+Shift+I",
  "Ctrl+Shift+K",
  "Ctrl+Shift+C",
  "Ctrl+Shift+S",
  "Shift+F7",
  "Ctrl+Shift+E",
  "Ctrl+Shift+M",
  "Ctrl+U",
  "Ctrl+Shift+J",
  "Ctrl+I",

  // Address bar
  "Ctrl+L",
  "Alt+D",
  "F4",

  // Other
  "Escape",
  "Enter",
  "Ctrl+Enter",
  "Shift+Enter",
  "Ctrl+Shift+Enter",
  "Ctrl+Shift+A",
  "Ctrl+Shift+Y",
]);

function isReservedShortcut(shortcut) {
  const normalized = normalizeShortcut(shortcut);
  return reservedShortcuts.has(normalized);
}

/**
 * Action handlers - these functions execute the actual shortcuts
 */
async function handleAction(action) {
  switch (action.type) {
    case "open_url":
      return openTabs(action);
    case "reopen_last_closed_tab":
      return reopenLastClosedTab();
    case "move_to_new_window":
      return moveTabToNewWindow();
    case "move_tab_first":
      return moveTabToPosition("first");
    case "move_tab_last":
      return moveTabToPosition("last");
    case "previous_tab":
      return switchTab(-1);
    case "next_tab":
      return switchTab(1);
    case "toggle_pin_tab":
      return togglePinnedTab();
    case "toggle_mute_tab":
      return toggleMutedTab();
    case "close_duplicate_tabs":
      return closeDuplicateTabs();
    case "close_other_tabs":
      return closeOtherTabs();
    case "save_tab_session":
      return saveTabSession(action.sessionName);
    case "restore_tab_session":
      return restoreTabSession(action.sessionName);
    case "toggle_reader_mode":
      return toggleReaderMode();
    case "zoom_in":
      return adjustZoom(0.1);
    case "zoom_out":
      return adjustZoom(-0.1);
    case "reset_zoom":
      return adjustZoom(0);
    case "increase_text_size":
      return changePageTextSize(1);
    case "decrease_text_size":
      return changePageTextSize(-1);
    case "search_selected_text":
      return searchSelectedText();
    case "translate_selected_text":
      return translateSelectedText(action.targetLanguage);
    case "read_selected_text":
      return runContentAction("read_selected_text");
    case "highlight_selected_text":
      return runContentAction("highlight_selected_text");
    case "bookmark_page":
      return bookmarkCurrentPage();
    case "save_to_reading_list":
      return saveToReadingList();
    case "copy_clean_url":
      return copyCleanUrl();
    case "copy_page_details":
      return copyPageDetails();
    case "scroll_to_top":
      return runContentAction("scroll_to_top");
    case "scroll_to_bottom":
      return runContentAction("scroll_to_bottom");
    case "search_playlist":
      return runContentAction("search_playlist");
    case "find_in_page":
      return runContentAction("find_in_page");
    default:
      throw new Error("Unknown action type: " + action.type);
  }
}

async function openTabs(action) {
  const count = action.count || 1;
  const urls = Array.isArray(action.url) ? action.url : [action.url];

  for (let i = 0; i < count; i++) {
    for (const url of urls) {
      if (url && url.trim()) {
        // Ensure URL has protocol
        let finalUrl = url.trim();
        if (!finalUrl.match(/^https?:\/\//)) {
          finalUrl = "https://" + finalUrl;
        }
        await browser.tabs.create({ url: finalUrl });
      } else {
        await browser.tabs.create({}); // Create blank tab
      }
    }
  }
}

async function getActiveTab() {
  const [tab] = await browser.tabs.query({
    active: true,
    currentWindow: true,
  });
  if (!tab || tab.id == null) {
    throw new Error("Could not find the active tab.");
  }
  return tab;
}

function requireWebPage(tab) {
  if (!tab.url || !/^https?:\/\//i.test(tab.url)) {
    throw new Error("This action requires a regular web page.");
  }
}

async function runContentAction(action, payload = {}) {
  const tab = await getActiveTab();
  const response = await browser.tabs.sendMessage(tab.id, {
    type: "run_content_action",
    action,
    payload,
  });
  if (response?.error) {
    throw new Error(response.error);
  }
  return response;
}

async function getSelectedText(tab) {
  const response = await browser.tabs.sendMessage(tab.id, {
    type: "get_selected_text",
  });
  const text = response?.text?.trim();
  if (!text) {
    throw new Error("Select some text on the page first.");
  }
  return text;
}

async function reopenLastClosedTab() {
  const recentlyClosed = await browser.sessions.getRecentlyClosed({
    maxResults: 25,
  });
  const recentTab = recentlyClosed.find((session) => session.tab);
  const sessionId = recentTab?.tab.sessionId;
  if (!sessionId) {
    throw new Error("There is no recently closed tab to reopen.");
  }
  return browser.sessions.restore(sessionId);
}

async function moveTabToNewWindow() {
  const tab = await getActiveTab();
  return browser.windows.create({ tabId: tab.id });
}

async function moveTabToPosition(position) {
  const tab = await getActiveTab();
  const tabs = await browser.tabs.query({ currentWindow: true });
  const index = position === "first" ? 0 : Math.max(0, tabs.length - 1);
  return browser.tabs.move(tab.id, { index });
}

async function switchTab(direction) {
  const tabs = await browser.tabs.query({ currentWindow: true });
  if (tabs.length < 2) return;
  const activeIndex = tabs.findIndex((tab) => tab.active);
  if (activeIndex < 0) throw new Error("Could not find the active tab.");
  const targetIndex = (activeIndex + direction + tabs.length) % tabs.length;
  return browser.tabs.update(tabs[targetIndex].id, { active: true });
}

async function togglePinnedTab() {
  const tab = await getActiveTab();
  return browser.tabs.update(tab.id, { pinned: !tab.pinned });
}

async function toggleMutedTab() {
  const tab = await getActiveTab();
  const isMuted = Boolean(tab.mutedInfo?.muted);
  return browser.tabs.update(tab.id, { muted: !isMuted });
}

async function confirmActionInPage(tab, message) {
  const response = await browser.tabs.sendMessage(tab.id, {
    type: "confirm_shortcut_action",
    message,
  });
  if (typeof response?.confirmed !== "boolean") {
    throw new Error("Could not confirm this action on the current page.");
  }
  return response.confirmed;
}

async function closeOtherTabs() {
  const activeTab = await getActiveTab();
  const tabs = await browser.tabs.query({ currentWindow: true });
  const tabsToClose = tabs.filter(
    (tab) => tab.id !== activeTab.id && !tab.pinned
  );
  if (!tabsToClose.length) return { closed: 0 };

  const confirmed = await confirmActionInPage(
    activeTab,
    `Close ${tabsToClose.length} other unpinned tab(s)?`
  );
  if (!confirmed) return { cancelled: true, closed: 0 };

  await browser.tabs.remove(tabsToClose.map((tab) => tab.id));
  return { closed: tabsToClose.length };
}

function getComparableTabUrl(tab) {
  if (!tab.url || !/^https?:\/\//i.test(tab.url)) return "";
  const url = new URL(removeTrackingParameters(tab.url));
  url.hash = "";
  return url.toString();
}

async function closeDuplicateTabs() {
  const activeTab = await getActiveTab();
  const tabs = await browser.tabs.query({ currentWindow: true });
  const groups = new Map();
  for (const tab of tabs) {
    const url = getComparableTabUrl(tab);
    if (!url) continue;
    const group = groups.get(url) || [];
    group.push(tab);
    groups.set(url, group);
  }

  const tabsToClose = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const keeper =
      group.find((tab) => tab.id === activeTab.id) ||
      group.find((tab) => tab.pinned) ||
      group[0];
    tabsToClose.push(
      ...group.filter(
        (tab) => tab.id !== keeper.id && !tab.pinned && !tab.active
      )
    );
  }
  if (!tabsToClose.length) return { closed: 0 };

  const confirmed = await confirmActionInPage(
    activeTab,
    `Close ${tabsToClose.length} duplicate unpinned tab(s)?`
  );
  if (!confirmed) return { cancelled: true, closed: 0 };

  await browser.tabs.remove(tabsToClose.map((tab) => tab.id));
  return { closed: tabsToClose.length };
}

async function saveTabSession(sessionName) {
  const name = sessionName?.trim();
  if (!name) throw new Error("Enter a name for this tab session.");

  const activeTab = await getActiveTab();
  const tabs = await browser.tabs.query({ currentWindow: true });
  const savedTabs = tabs
    .filter((tab) => tab.url && /^https?:\/\//i.test(tab.url))
    .map((tab) => ({ url: tab.url, title: tab.title || tab.url }));
  if (!savedTabs.length) {
    throw new Error("There are no regular web pages to save in this session.");
  }

  const { savedTabSessions: storedSessions } =
    await browser.storage.local.get("savedTabSessions");
  const savedTabSessions =
    storedSessions &&
    typeof storedSessions === "object" &&
    !Array.isArray(storedSessions)
      ? storedSessions
      : {};
  if (
    Object.prototype.hasOwnProperty.call(savedTabSessions, name) &&
    !(await confirmActionInPage(
      activeTab,
      `A session named "${name}" already exists. Replace it?`
    ))
  ) {
    return { cancelled: true };
  }

  savedTabSessions[name] = { tabs: savedTabs, updatedAt: Date.now() };
  await browser.storage.local.set({ savedTabSessions });
  return { saved: savedTabs.length, name };
}

async function restoreTabSession(sessionName) {
  const name = sessionName?.trim();
  if (!name) throw new Error("Choose a saved tab session.");
  const { savedTabSessions: storedSessions } =
    await browser.storage.local.get("savedTabSessions");
  const savedTabSessions =
    storedSessions &&
    typeof storedSessions === "object" &&
    !Array.isArray(storedSessions)
      ? storedSessions
      : {};
  const session = savedTabSessions[name];
  if (!session || !Array.isArray(session.tabs) || !session.tabs.length) {
    throw new Error(`No saved tab session named "${name || ""}".`);
  }

  const restorableTabs = session.tabs.filter(
    (tab) => tab.url && /^https?:\/\//i.test(tab.url)
  );
  if (!restorableTabs.length) {
    throw new Error("This saved tab session contains no restorable web pages.");
  }

  const openedTabs = [];
  for (const [index, tab] of restorableTabs.entries()) {
    openedTabs.push(
      await browser.tabs.create({
        url: tab.url,
        active: index === 0,
      })
    );
  }
  return { opened: openedTabs.length, name };
}

async function toggleReaderMode() {
  const tab = await getActiveTab();
  if (!tab.url || !/^https?:\/\//i.test(tab.url)) {
    throw new Error("Reader View only works on supported web pages.");
  }
  if (typeof browser.tabs.toggleReaderMode !== "function") {
    throw new Error("Reader View is not available in this browser.");
  }
  if (tab.isArticle === false && !tab.isInReaderMode) {
    throw new Error(
      "Reader View is not available for this page. Try an article page."
    );
  }

  try {
    return await browser.tabs.toggleReaderMode(tab.id);
  } catch (error) {
    throw new Error(
      error?.message ||
        "Firefox could not open Reader View for this page."
    );
  }
}

async function adjustZoom(change) {
  const tab = await getActiveTab();
  const settings = await browser.tabs.getZoomSettings(tab.id);
  const current = await browser.tabs.getZoom(tab.id);
  const next =
    change === 0
      ? settings.defaultZoomFactor
      : Math.max(0.3, Math.min(5, current + change));
  return browser.tabs.setZoom(tab.id, next);
}

async function changePageTextSize(direction) {
  return runContentAction("change_text_size", { direction });
}

async function searchSelectedText() {
  const tab = await getActiveTab();
  const text = await getSelectedText(tab);
  return browser.search.search({ query: text });
}

async function translateSelectedText(targetLanguage = "en") {
  const tab = await getActiveTab();
  const text = await getSelectedText(tab);
  const url = new URL("https://translate.google.com/");
  url.searchParams.set("sl", "auto");
  url.searchParams.set("tl", targetLanguage || "en");
  url.searchParams.set("text", text);
  url.searchParams.set("op", "translate");
  return browser.tabs.create({ url: url.toString() });
}

async function bookmarkCurrentPage() {
  const tab = await getActiveTab();
  requireWebPage(tab);
  return browser.bookmarks.create({
    title: tab.title || tab.url,
    url: tab.url,
  });
}

function findBookmarkFolder(nodes, title) {
  for (const node of nodes) {
    if (!node.url && node.title === title) return node;
    if (node.children) {
      const match = findBookmarkFolder(node.children, title);
      if (match) return match;
    }
  }
  return null;
}

async function getReadingListFolder() {
  const tree = await browser.bookmarks.getTree();
  return (
    findBookmarkFolder(tree, "Reading List") ||
    (await browser.bookmarks.create({ title: "Reading List" }))
  );
}

async function saveToReadingList() {
  const tab = await getActiveTab();
  requireWebPage(tab);
  const folder = await getReadingListFolder();
  const children = await browser.bookmarks.getChildren(folder.id);
  const existing = children.find((bookmark) => bookmark.url === tab.url);
  if (existing) return existing;
  return browser.bookmarks.create({
    parentId: folder.id,
    title: tab.title || tab.url,
    url: tab.url,
  });
}

function removeTrackingParameters(pageUrl) {
  const url = new URL(pageUrl);
  const trackingParameters = new Set([
    "fbclid",
    "gclid",
    "dclid",
    "gclsrc",
    "msclkid",
    "mc_cid",
    "mc_eid",
    "igshid",
    "mkt_tok",
    "ref_src",
    "ref_url",
    "vero_id",
  ]);
  for (const key of [...url.searchParams.keys()]) {
    const normalizedKey = key.toLowerCase();
    if (
      normalizedKey.startsWith("utm_") ||
      trackingParameters.has(normalizedKey)
    ) {
      url.searchParams.delete(key);
    }
  }
  return url.toString();
}

async function copyCleanUrl() {
  const tab = await getActiveTab();
  requireWebPage(tab);
  return runContentAction("copy_text", {
    text: removeTrackingParameters(tab.url),
  });
}

async function copyPageDetails() {
  const tab = await getActiveTab();
  requireWebPage(tab);
  return runContentAction("copy_text", {
    text: `${tab.title || "Untitled page"}\n${removeTrackingParameters(tab.url)}`,
  });
}

// Export functions for use in other contexts
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    normalizeShortcut,
    isShortcutFormatValid,
    isReservedShortcut,
    formatShortcutKey,
    handleAction,
    removeTrackingParameters,
  };
}
