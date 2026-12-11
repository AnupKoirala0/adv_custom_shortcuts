// content.js

let shortcuts = {};
let searchPanel = null;
let searchMode = null;
let searchMatches = [];
let playlistItems = [];
let playlistObserver = null;
let playlistSearchTimer = null;
let playlistUrlTimer = null;
let playlistRefreshScheduled = false;
let playlistLoadState = null;
let playlistSearchCache = new WeakMap();
let playlistPanelUrl = null;

// Load shortcuts on script initialization
loadShortcuts();

async function loadShortcuts() {
  try {
    const result = await browser.storage.local.get("customShortcuts");
    shortcuts = result.customShortcuts || {};
  } catch (err) {
    console.error("Failed to load shortcuts:", err);
  }
}

// Listen for storage changes to update shortcuts
browser.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === "local" && changes.customShortcuts) {
    shortcuts = changes.customShortcuts.newValue || {};
  }
});

document.addEventListener("keydown", async (e) => {
  const combo = normalizeShortcut(formatCombo(e));
  const action = shortcuts[combo];

  if (action && shortcutAllowedOnPage(action)) {
    e.preventDefault();
    e.stopPropagation();

    try {
      if (action.type === "search_playlist") {
        const response = await runContentAction("search_playlist");
        if (response?.error) {
          console.error("Playlist Search failed:", response.error);
        }
        return;
      }

      const response = await browser.runtime.sendMessage({
        type: "triggerShortcut",
        combo: combo,
      });

      if (response?.error) {
        console.error("Shortcut execution failed:", response.error);
      }
    } catch (err) {
      console.error("Failed to send shortcut message:", err);
    }
  }
});

function shortcutAllowedOnPage(
  action,
  currentHostname = window.location.hostname
) {
  if (!Array.isArray(action.sites) || action.sites.length === 0) return true;

  const hostname = currentHostname.toLowerCase();
  return action.sites.some((site) => {
    const pattern = String(site).toLowerCase();
    if (pattern.startsWith("*.")) {
      const domain = pattern.slice(2);
      return hostname === domain || hostname.endsWith(`.${domain}`);
    }
    return hostname === pattern;
  });
}

function formatCombo(e) {
  const keys = [];
  if (e.ctrlKey) keys.push("Ctrl");
  if (e.shiftKey) keys.push("Shift");
  if (e.altKey) keys.push("Alt");
  if (e.metaKey) keys.push("Meta");

  // Handle special keys
  keys.push(formatShortcutKey(e));
  return keys.join("+");
}

function clearShortcutHighlights() {
  for (const mark of document.querySelectorAll("mark[data-acs-highlight]")) {
    const parent = mark.parentNode;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  }
}

function highlightSelectedText() {
  const selection = window.getSelection();
  const selectedText = selection?.toString().trim();
  if (!selectedText) {
    clearShortcutHighlights();
    return { cleared: true };
  }

  const range = selection.getRangeAt(0);
  const mark = document.createElement("mark");
  mark.dataset.acsHighlight = "true";
  mark.style.backgroundColor = "#fff176";
  mark.style.color = "inherit";
  mark.appendChild(range.extractContents());
  range.insertNode(mark);
  selection.removeAllRanges();
  return { highlighted: true };
}

function changePageTextSize(direction) {
  const root = document.documentElement;
  const current = Number(root.dataset.acsTextSize || 100);
  const next = Math.max(50, Math.min(200, current + direction * 10));
  root.dataset.acsTextSize = String(next);

  let style = document.getElementById("acs-text-size-style");
  if (!style) {
    style = document.createElement("style");
    style.id = "acs-text-size-style";
    (document.head || root).appendChild(style);
  }
  style.textContent = `html { font-size: ${next}% !important; }`;
  return { textSize: next };
}

// Styles live in content.css (declared in manifest.json). Injecting a <style>
// element from here is blocked on pages whose CSP forbids inline styles, which
// leaves the search panel unstyled and off-screen.
function addSearchStyles() {}

function clearFindHighlights() {
  for (const mark of document.querySelectorAll("mark[data-acs-find-match]")) {
    const parent = mark.parentNode;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  }
  searchMatches = [];
}

function clearPlaylistFilter() {
  if (playlistSearchTimer !== null) {
    window.clearTimeout(playlistSearchTimer);
    playlistSearchTimer = null;
  }
  if (playlistUrlTimer !== null) {
    window.clearInterval(playlistUrlTimer);
    playlistUrlTimer = null;
  }
  if (playlistObserver) {
    playlistObserver.disconnect();
    playlistObserver = null;
  }
  for (const item of playlistItems) {
    item.removeAttribute("data-acs-playlist-hidden");
  }
  playlistItems = [];
  playlistSearchCache = new WeakMap();
  playlistPanelUrl = null;
}

function cancelPlaylistLoad() {
  if (!playlistLoadState) return;
  const state = playlistLoadState;
  state.cancelled = true;
  state.unlockClicks();
  state.lock.remove();
  state.button.disabled = false;
  playlistLoadState = null;
}

function closeSearchPanel() {
  clearFindHighlights();
  cancelPlaylistLoad();
  clearPlaylistFilter();
  searchPanel?.remove();
  searchPanel = null;
  searchMode = null;
}

function showShortcutNotice(message) {
  document.getElementById("acs-shortcut-notice")?.remove();
  const notice = document.createElement("div");
  notice.id = "acs-shortcut-notice";
  notice.setAttribute("role", "alert");
  notice.textContent = message;
  notice.style.cssText =
    "all:initial;position:fixed;z-index:2147483647;left:50%;bottom:20px;transform:translateX(-50%);max-width:calc(100vw - 32px);padding:12px 16px;border:1px solid #e8ad69;border-radius:8px;background:linear-gradient(145deg,#fff4e5,#ffe2bd);box-shadow:0 6px 22px rgba(20,45,68,.28);color:#75420f;font:14px/1.4 Arial,sans-serif;text-align:center;";
  document.documentElement.appendChild(notice);
  window.setTimeout(() => notice.remove(), 6000);
}

function setFindMatch(index, status) {
  if (!searchMatches.length) {
    status.textContent = "0 matches";
    return;
  }
  searchMatches.forEach((match) =>
    match.removeAttribute("data-acs-find-active")
  );
  const activeIndex =
    (index + searchMatches.length) % searchMatches.length;
  const activeMatch = searchMatches[activeIndex];
  activeMatch.setAttribute("data-acs-find-active", "true");
  activeMatch.scrollIntoView({ block: "center", behavior: "smooth" });
  status.textContent = `${activeIndex + 1} / ${searchMatches.length}`;
  searchPanel.dataset.activeMatch = String(activeIndex);
}

function findPageMatches(query, status) {
  clearFindHighlights();
  const needle = query.trim().toLowerCase();
  if (!needle || !document.body) {
    status.textContent = "Type to search";
    return;
  }

  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT
  );
  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (
      !parent ||
      parent.closest(
        "#acs-search-panel, script, style, noscript, textarea, input, select, option, svg, math, [contenteditable='true'], [data-acs-playlist-hidden='true']"
      )
    ) {
      continue;
    }
    textNodes.push(node);
  }

  for (const textNode of textNodes) {
    const value = textNode.nodeValue;
    const lowerValue = value.toLowerCase();
    const offsets = [];
    let offset = 0;
    let matchIndex;
    while ((matchIndex = lowerValue.indexOf(needle, offset)) !== -1) {
      offsets.push(matchIndex);
      offset = matchIndex + needle.length;
    }

    for (const index of offsets.reverse()) {
      const range = document.createRange();
      range.setStart(textNode, index);
      range.setEnd(textNode, index + needle.length);
      const mark = document.createElement("mark");
      mark.dataset.acsFindMatch = "true";
      range.surroundContents(mark);
    }
  }

  searchMatches = [...document.querySelectorAll("mark[data-acs-find-match]")];
  if (searchMatches.length) {
    setFindMatch(0, status);
  } else {
    status.textContent = "0 matches";
  }
}

function normalizePlaylistSearchText(text) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function getPlaylistSearchData(item) {
  const source = item.innerText || item.textContent || "";
  const cached = playlistSearchCache.get(item);
  if (cached?.source === source) return cached;

  const data = { source, normalizedText: normalizePlaylistSearchText(source) };
  playlistSearchCache.set(item, data);
  return data;
}

function getPlaylistQueryLength(query) {
  return (
    normalizePlaylistSearchText(query).match(/[\p{L}\p{N}]/gu)?.length || 0
  );
}

function isPlaylistPage() {
  const url = new URL(window.location.href);
  const playlistKeys = new Set([
    "playlist",
    "playlists",
    "playlistid",
    "playlistids",
    "playlistkey",
    "list",
    "lists",
    "listid",
    "listids",
    "listkey",
    "queue",
    "queues",
    "queueid",
    "queueids",
    "queuekey",
    "collection",
    "collections",
    "collectionid",
    "collectionids",
    "collectionkey",
  ]);
  // Parse the query string by hand: in Firefox content scripts the iterators
  // returned by URLSearchParams (entries/keys/values) are not iterable.
  const hasPlaylistParameter = url.search
    .replace(/^\?/, "")
    .split("&")
    .some((pair) => {
      if (!pair) return false;
      const separator = pair.indexOf("=");
      const decode = (text) => {
        try {
          return decodeURIComponent(text.replace(/\+/g, " "));
        } catch (err) {
          return text;
        }
      };
      const key = decode(separator === -1 ? pair : pair.slice(0, separator));
      const value = separator === -1 ? "" : decode(pair.slice(separator + 1));
      const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      return (
        value.trim() &&
        (normalizedKey === "l" ||
          normalizedKey === "pl" ||
          playlistKeys.has(normalizedKey))
      );
    });
  const hasPlaylistRoute = url.pathname
    .split("/")
    .some((segment) => /^(?:playlists?|queues?|collections?)$/i.test(segment));

  return (
    hasPlaylistParameter ||
    hasPlaylistRoute ||
    findPlaylistItems().length > 0
  );
}

function getVisibleItems(selector) {
  return [...document.querySelectorAll(selector)].filter(
    (element) =>
      element.textContent.trim() &&
      (element.getClientRects().length ||
        element.hasAttribute("data-acs-playlist-hidden"))
  );
}

function findPlaylistItems() {
  const specificSelectors = [
    "ytd-playlist-video-renderer",
    "ytmusic-responsive-list-item-renderer",
    "[data-playlist-item]",
    '[data-testid*="playlist-item" i]',
    '[class*="playlist-item" i]',
    '[class*="track-item" i]',
    '[class*="video-item" i]',
  ];

  for (const selector of specificSelectors) {
    const items = getVisibleItems(selector);
    if (items.length) return items;
  }

  const containers = [
    ...document.querySelectorAll('ul, ol, [role="list"]'),
  ];
  let bestItems = [];
  let bestScore = 0;
  for (const container of containers) {
    const items = [...container.children].filter(
      (item) =>
        item.textContent.trim() &&
        (item.getClientRects().length ||
          item.hasAttribute("data-acs-playlist-hidden"))
    );
    if (items.length < 2) continue;

    const hint = `${container.id} ${String(container.className)}`;
    const score =
      items.length +
      (/playlist|queue|track|video|watch|music/i.test(hint) ? 100 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestItems = items;
    }
  }
  return bestItems;
}

function applyPlaylistQuery(query, status) {
  if (playlistLoadState) return;
  const normalizedQuery = normalizePlaylistSearchText(query);
  const queryLength = getPlaylistQueryLength(query);
  if (queryLength > 0 && queryLength < 3) {
    for (const item of playlistItems) {
      item.removeAttribute("data-acs-playlist-hidden");
    }
    status.textContent = "Type at least 3 letters";
    return;
  }

  let matchingItems = 0;
  for (const item of playlistItems) {
    const { normalizedText } =
      playlistSearchCache.get(item) || getPlaylistSearchData(item);
    const matches =
      !normalizedQuery || normalizedText.includes(normalizedQuery);
    if (matches) {
      matchingItems++;
      item.removeAttribute("data-acs-playlist-hidden");
    } else {
      item.setAttribute("data-acs-playlist-hidden", "true");
    }
  }
  status.textContent = normalizedQuery
    ? `${matchingItems} / ${playlistItems.length}`
    : `${playlistItems.length} items`;
}

function schedulePlaylistQuery(input, status) {
  if (playlistSearchTimer !== null) {
    window.clearTimeout(playlistSearchTimer);
    playlistSearchTimer = null;
  }

  if (playlistLoadState) return;
  const queryLength = getPlaylistQueryLength(input.value);
  if (queryLength < 3) {
    applyPlaylistQuery(input.value, status);
    return;
  }

  status.textContent = "Waiting to search…";
  playlistSearchTimer = window.setTimeout(() => {
    playlistSearchTimer = null;
    applyPlaylistQuery(input.value, status);
  }, 1200);
}

function refreshPlaylistItems(input, status) {
  const detectedItems = findPlaylistItems();
  if (!detectedItems.length) {
    for (const previousItem of playlistItems) {
      previousItem.removeAttribute("data-acs-playlist-hidden");
    }
    playlistItems = [];
    status.textContent = "Waiting for playlist items";
    if (playlistLoadState) updatePlaylistLoadProgress(playlistLoadState);
    return;
  }

  for (const previousItem of playlistItems) {
    if (!detectedItems.includes(previousItem)) {
      previousItem.removeAttribute("data-acs-playlist-hidden");
    }
  }
  playlistItems = detectedItems;
  for (const item of playlistItems) getPlaylistSearchData(item);
  if (playlistLoadState) {
    updatePlaylistLoadProgress(playlistLoadState);
    return;
  }

  if (playlistSearchTimer === null) {
    applyPlaylistQuery(input.value, status);
  }
}

function getPlaylistTotalCount() {
  const countSelectors = [
    "[data-playlist-count]",
    "[data-video-count]",
    "ytd-playlist-panel-renderer #header-description",
    "ytd-playlist-panel-renderer #count",
    "ytd-playlist-panel-renderer #stats",
    "ytd-playlist-sidebar-primary-info-renderer #stats",
    "ytd-playlist-video-list-renderer #count",
    "ytd-playlist-header-renderer #stats",
    "ytd-playlist-header-renderer #subtitle",
    "ytmusic-playlist-header-renderer #subtitle",
    "ytmusic-playlist-header-renderer #header-subtitle",
    "[aria-label*='songs' i]",
    "[aria-label*='videos' i]",
    "[aria-label*='tracks' i]",
  ];

  for (const element of document.querySelectorAll(countSelectors.join(","))) {
    const attributeCount = Number(
      element.getAttribute("data-playlist-count") ||
        element.getAttribute("data-video-count")
    );
    if (Number.isInteger(attributeCount) && attributeCount > 0) {
      return attributeCount;
    }

    const text = [
      element.getAttribute("aria-label") || "",
      element.getAttribute("data-playlist-count") || "",
      element.textContent || "",
    ].join(" ");
    const ratioMatch = text.match(/\b[\d,]+\s*(?:\/|of)\s*([\d,]+)\b/i);
    if (ratioMatch) {
      const ratioCount = Number(ratioMatch[1].replace(/,/g, ""));
      if (Number.isFinite(ratioCount)) return ratioCount;
    }
    const countMatch = text.match(
      /([\d,.]+)\s*([kmb])?\s*(?:videos?|songs?|tracks?|items?)\b/i
    );
    if (!countMatch) continue;

    const number = Number(countMatch[1].replace(/,/g, ""));
    const multiplier = { k: 1_000, m: 1_000_000, b: 1_000_000_000 }[
      (countMatch[2] || "").toLowerCase()
    ] || 1;
    if (Number.isFinite(number)) return Math.round(number * multiplier);
  }
  return null;
}

function getPlaylistScroller() {
  const firstItem = playlistItems[0] || findPlaylistItems()[0];
  for (
    let element = firstItem?.parentElement;
    element && element !== document.body;
    element = element.parentElement
  ) {
    const overflowY = getComputedStyle(element).overflowY;
    if (
      /(auto|scroll|overlay)/.test(overflowY) &&
      element.scrollHeight > element.clientHeight + 1
    ) {
      return element;
    }
  }
  return document.scrollingElement || document.documentElement;
}

function scrollPlaylistToBottom(scroller) {
  if (
    scroller === document.scrollingElement ||
    scroller === document.documentElement ||
    scroller === document.body
  ) {
    const root = document.scrollingElement || document.documentElement;
    root.scrollTop = root.scrollHeight;
    return;
  }
  scroller.scrollTop = scroller.scrollHeight;
}

function isPlaylistScrollerAtBottom(scroller) {
  if (
    scroller === document.scrollingElement ||
    scroller === document.documentElement ||
    scroller === document.body
  ) {
    return (
      window.scrollY + window.innerHeight >=
      document.documentElement.scrollHeight - 4
    );
  }
  return scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
}

function createPlaylistLoadLock() {
  const lock = document.createElement("div");
  lock.id = "acs-playlist-load-lock";
  lock.setAttribute("role", "alertdialog");
  lock.setAttribute("aria-live", "assertive");

  const notice = document.createElement("div");
  notice.append(
    document.createTextNode(
      "Loading the full playlist. Please avoid clicking the page until loading finishes."
    )
  );
  const progress = document.createElement("span");
  progress.id = "acs-playlist-load-progress";
  notice.appendChild(progress);
  lock.appendChild(notice);
  document.documentElement.appendChild(lock);
  return { lock, progress };
}

function blockPlaylistPageClicks() {
  const eventTypes = [
    "pointerdown",
    "mousedown",
    "click",
    "auxclick",
    "contextmenu",
  ];
  const preventPageClick = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const type of eventTypes) {
    window.addEventListener(type, preventPageClick, true);
  }
  return () => {
    for (const type of eventTypes) {
      window.removeEventListener(type, preventPageClick, true);
    }
  };
}

function updatePlaylistLoadProgress(state) {
  state.loadedCount = playlistItems.length;
  if (state.totalCount !== null) {
    state.totalCount = Math.max(state.totalCount, state.loadedCount);
  } else {
    const discoveredTotal = getPlaylistTotalCount();
    if (discoveredTotal !== null) {
      state.totalCount = Math.max(discoveredTotal, state.loadedCount);
    }
  }
  const total = state.totalCount ?? "?";
  state.button.textContent = `${state.loadedCount} / ${total}`;
  state.button.setAttribute(
    "aria-label",
    `${state.loadedCount} of ${total} playlist items loaded`
  );
  state.progress.textContent = `${state.loadedCount} / ${total} items loaded. Please avoid clicking the page until loading finishes.`;
  state.status.textContent = `${state.loadedCount} / ${total} items loaded`;
}

function finishPlaylistLoad(state) {
  if (playlistLoadState === state) playlistLoadState = null;
  state.unlockClicks();
  state.lock.remove();
  state.button.disabled = false;
  state.loadedCount = playlistItems.length;
  const total = state.totalCount ?? (state.completed ? state.loadedCount : "?");
  state.button.textContent = `${state.loadedCount} / ${total}`;
  state.button.setAttribute(
    "aria-label",
    `${state.loadedCount} of ${total} playlist items loaded`
  );
  if (state.status.isConnected) schedulePlaylistQuery(state.input, state.status);
}

async function loadFullPlaylist(input, status, button) {
  if (playlistLoadState) return;
  if (!isPlaylistPage()) {
    closeSearchPanel();
    showShortcutNotice(
      "Playlist Search could not detect a playlist on this page."
    );
    return;
  }

  const totalCount = getPlaylistTotalCount();
  const { lock, progress } = createPlaylistLoadLock();
  const state = {
    button,
    cancelled: false,
    input,
    lock,
    progress,
    status,
    totalCount,
    loadedCount: playlistItems.length,
    url: window.location.href,
    unlockClicks: blockPlaylistPageClicks(),
    completed: false,
  };
  playlistLoadState = state;
  button.disabled = true;

  let stablePasses = 0;
  let previousCount = state.loadedCount;
  let completed =
    state.totalCount !== null && state.loadedCount >= state.totalCount;
  let incomplete = false;
  try {
    if (playlistSearchTimer !== null) {
      window.clearTimeout(playlistSearchTimer);
      playlistSearchTimer = null;
    }
    for (const item of playlistItems) {
      item.removeAttribute("data-acs-playlist-hidden");
    }
    updatePlaylistLoadProgress(state);

    for (let pass = 0; pass < 240; pass++) {
      if (completed) break;
      if (state.cancelled) return;
      if (window.location.href !== state.url) {
        closeSearchPanel();
        showShortcutNotice("Playlist Search closed because the page URL changed.");
        return;
      }

      const scroller = getPlaylistScroller();
      scrollPlaylistToBottom(scroller);
      await new Promise((resolve) => window.setTimeout(resolve, 200));
      if (state.cancelled) return;

      refreshPlaylistItems(input, status);
      updatePlaylistLoadProgress(state);
      if (
        state.totalCount !== null &&
        state.loadedCount >= state.totalCount
      ) {
        completed = true;
        break;
      }

      if (state.loadedCount > previousCount) {
        previousCount = state.loadedCount;
        stablePasses = 0;
      } else if (isPlaylistScrollerAtBottom(scroller)) {
        stablePasses++;
      } else {
        stablePasses = 0;
      }

      if (stablePasses >= 12 && state.totalCount === null) {
        completed = true;
        break;
      }
      if (stablePasses >= 24 && state.loadedCount < state.totalCount) {
        incomplete = true;
        break;
      }
    }

    if (!completed && !state.cancelled) {
      showShortcutNotice(
        incomplete
          ? `Loaded ${state.loadedCount} of ${state.totalCount} playlist items. Some items may not have loaded.`
          : "Playlist loading stopped after the safety limit. Some items may not have loaded."
      );
    }
    state.completed = completed;
  } finally {
    if (!state.cancelled && playlistLoadState === state) {
      finishPlaylistLoad(state);
    }
  }
}

function schedulePlaylistRefresh(input, status) {
  if (playlistRefreshScheduled) return;
  playlistRefreshScheduled = true;
  const panel = searchPanel;
  window.requestAnimationFrame(() => {
    playlistRefreshScheduled = false;
    if (
      searchPanel === panel &&
      panel?.isConnected &&
      searchMode === "playlist"
    ) {
      refreshPlaylistItems(input, status);
    }
  });
}

function watchPlaylistUrl(panel) {
  playlistPanelUrl = window.location.href;
  playlistUrlTimer = window.setInterval(() => {
    if (
      searchPanel === panel &&
      window.location.href !== playlistPanelUrl
    ) {
      closeSearchPanel();
      showShortcutNotice("Playlist Search closed because the page URL changed.");
    }
  }, 250);
}

function createSearchPanel(mode) {
  if (
    searchPanel &&
    searchMode === "playlist" &&
    playlistPanelUrl !== window.location.href
  ) {
    closeSearchPanel();
  }
  if (mode === "playlist" && !isPlaylistPage()) {
    showShortcutNotice(
      "Playlist Search could not detect a playlist on this page."
    );
    return;
  }
  if (searchPanel && searchMode === mode) {
    const existingInput = searchPanel.querySelector("input");
    existingInput.focus();
    existingInput.select();
    return;
  }
  closeSearchPanel();
  addSearchStyles();

  const panel = document.createElement("div");
  panel.id = "acs-search-panel";
  panel.dataset.mode = mode;

  const loadButton = document.createElement("button");
  loadButton.id = "acs-playlist-load";
  loadButton.type = "button";
  loadButton.textContent = "Load full playlist";
  loadButton.setAttribute("aria-label", "Load full playlist");

  const input = document.createElement("input");
  input.type = "search";
  input.placeholder =
    mode === "playlist" ? "Filter playlist items…" : "Find on this page";
  input.setAttribute(
    "aria-label",
    mode === "playlist" ? "Filter playlist items" : "Find text on this page"
  );

  const status = document.createElement("span");
  status.id = "acs-search-status";
  status.setAttribute("aria-live", "polite");

  const previous = document.createElement("button");
  previous.type = "button";
  previous.textContent = "↑";
  previous.title = "Previous match (Shift+Enter)";
  previous.setAttribute("aria-label", "Previous match");

  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "↓";
  next.title = "Next match (Enter)";
  next.setAttribute("aria-label", "Next match");

  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.title = "Close (Escape)";
  close.setAttribute("aria-label", "Close search");

  if (mode === "playlist") panel.appendChild(loadButton);
  panel.append(input, status, previous, next, close);
  document.documentElement.appendChild(panel);
  searchPanel = panel;
  searchMode = mode;
  panel.addEventListener("click", (event) => event.stopPropagation());

  if (mode === "page") {
    status.textContent = "Type to search";
    input.addEventListener("input", () => findPageMatches(input.value, status));
    previous.addEventListener("click", () => {
      setFindMatch(Number(panel.dataset.activeMatch || 0) - 1, status);
    });
    next.addEventListener("click", () => {
      setFindMatch(Number(panel.dataset.activeMatch || 0) + 1, status);
    });
  } else {
    previous.hidden = true;
    next.hidden = true;
    status.textContent = "Waiting for playlist items";
    input.addEventListener("input", () =>
      schedulePlaylistQuery(input, status)
    );
    loadButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      loadFullPlaylist(input, status, loadButton).catch((error) => {
        status.textContent = "Could not load the full playlist";
        showShortcutNotice(`Playlist loading failed: ${error.message}`);
      });
    });
    refreshPlaylistItems(input, status);
    playlistObserver = new MutationObserver(() =>
      schedulePlaylistRefresh(input, status)
    );
    playlistObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
    watchPlaylistUrl(panel);
  }

  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeSearchPanel();
    } else if (mode === "page" && event.key === "Enter") {
      event.preventDefault();
      const offset = event.shiftKey ? -1 : 1;
      setFindMatch(Number(panel.dataset.activeMatch || 0) + offset, status);
    }
  });
  close.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeSearchPanel();
  });
  input.focus();
}

async function runContentAction(action, payload = {}) {
  switch (action) {
    case "find_in_page":
      createSearchPanel("page");
      return { success: true };

    case "scroll_to_top":
      window.scrollTo({ top: 0, behavior: "smooth" });
      return { success: true };

    case "scroll_to_bottom":
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: "smooth",
      });
      return { success: true };

    case "search_playlist":
      if (!isPlaylistPage()) {
        if (searchMode === "playlist") closeSearchPanel();
        showShortcutNotice(
          "Playlist Search could not detect a playlist on this page."
        );
        return { success: false, error: "This page URL is not a playlist URL." };
      }
      createSearchPanel("playlist");
      return { success: true };

    case "read_selected_text": {
      const text = window.getSelection()?.toString().trim();
      if (!text) throw new Error("Select some text to read aloud.");
      if (
        !window.speechSynthesis ||
        typeof SpeechSynthesisUtterance === "undefined"
      ) {
        throw new Error("Speech synthesis is not available in this browser.");
      }
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
      return { success: true };
    }

    case "highlight_selected_text":
      return highlightSelectedText();

    case "change_text_size": {
      const direction = Number(payload.direction);
      if (direction !== 1 && direction !== -1) {
        throw new Error("Invalid text-size change.");
      }
      return changePageTextSize(direction);
    }

    case "copy_text":
      if (!payload.text) throw new Error("There is no text to copy.");
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is not available on this page.");
      }
      await navigator.clipboard.writeText(payload.text);
      return { success: true };

    default:
      throw new Error(`Unknown page action: ${action}`);
  }
}

// Listen for messages from the background script.
browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "reader_mode_error") {
    showShortcutNotice(message.message);
    sendResponse({ shown: true });
    return true;
  }

  if (message.type === "confirm_shortcut_action") {
    sendResponse({ confirmed: window.confirm(message.message) });
    return true;
  }

  if (message.type === "get_selected_text") {
    const selectedText = window.getSelection()?.toString().trim() || "";
    sendResponse({ text: selectedText });
    return true;
  }

  if (message.type === "run_content_action") {
    runContentAction(message.action, message.payload).then(
      (result) => sendResponse(result),
      (error) => sendResponse({ error: error.message })
    );
    return true;
  }
});
