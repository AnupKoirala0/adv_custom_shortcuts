// options.js

const shortcutForm = document.getElementById("shortcutForm");
const actionTypeSelect = document.getElementById("actionType");
const paramsContainer = document.getElementById("paramsContainer");
const shortcutFieldsContainer = document.getElementById("shortcutFields");
const savedShortcutsList = document.getElementById("savedShortcuts");
const savedTabSessionsList = document.getElementById("savedTabSessionsList");
const saveButton = document.getElementById("saveShortcutButton");
const saveButtonLabel = document.getElementById("saveShortcutLabel");
const cancelEditButton = document.getElementById("cancelEditButton");
const exportShortcutsButton = document.getElementById("exportShortcuts");
const importShortcutsButton = document.getElementById("importShortcuts");
const importShortcutsFile = document.getElementById("importShortcutsFile");
const siteHostnamePattern =
  /^(?:\*\.)?(?:localhost|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const supportedActionTypes = new Set([
  "open_url",
  "reopen_last_closed_tab",
  "move_to_new_window",
  "move_tab_first",
  "move_tab_last",
  "previous_tab",
  "next_tab",
  "toggle_pin_tab",
  "toggle_mute_tab",
  "close_duplicate_tabs",
  "close_other_tabs",
  "save_tab_session",
  "restore_tab_session",
  "toggle_reader_mode",
  "scroll_to_top",
  "scroll_to_bottom",
  "zoom_in",
  "zoom_out",
  "reset_zoom",
  "increase_text_size",
  "decrease_text_size",
  "bookmark_page",
  "save_to_reading_list",
  "copy_clean_url",
  "copy_page_details",
  "search_playlist",
  "find_in_page",
  "search_selected_text",
  "translate_selected_text",
  "read_selected_text",
  "highlight_selected_text",
]);
let editingShortcut = null;
let editingAction = null;
let editingGroupId = null;
let editingGroupSnapshot = null;
let shortcutValidationTimer = null;
let shortcutIsInvalid = false;
let shortcutValidationPending = false;

const ACTION_GROUPS = {
  close_tabs: {
    label: "Close Tabs",
    actions: [
      { type: "close_duplicate_tabs", label: "Close duplicate tabs" },
      { type: "close_other_tabs", label: "Close other tabs" },
    ],
  },
  scroll_to: {
    label: "Scroll To",
    actions: [
      { type: "scroll_to_top", label: "Scroll to top" },
      { type: "scroll_to_bottom", label: "Scroll to bottom" },
    ],
  },
  zoom: {
    label: "Zoom",
    actions: [
      { type: "zoom_in", label: "Zoom in" },
      { type: "zoom_out", label: "Zoom out" },
      { type: "reset_zoom", label: "Reset zoom" },
    ],
  },
  text_size: {
    label: "Text Size",
    actions: [
      { type: "increase_text_size", label: "Increase text size" },
      { type: "decrease_text_size", label: "Decrease text size" },
    ],
  },
  switch_tabs: {
    label: "Switch Tabs",
    actions: [
      { type: "previous_tab", label: "Previous tab" },
      { type: "next_tab", label: "Next tab" },
    ],
  },
};

function getGroupIdForAction(action) {
  return (
    Object.entries(ACTION_GROUPS).find(([groupId, group]) =>
      group.actions.some(
        (item) => item.type === action.type && action.group === groupId
      )
    )?.[0] ||
    Object.entries(ACTION_GROUPS).find(([, group]) =>
      group.actions.some((item) => item.type === action.type)
    )?.[0] ||
    null
  );
}

function getSelectedGroupId() {
  const value = actionTypeSelect.value;
  return value.startsWith("group:") ? value.slice("group:".length) : null;
}

function getShortcutInputs() {
  return [...shortcutFieldsContainer.querySelectorAll(".shortcut-input")];
}

function createShortcutField(
  id,
  labelText,
  value = "",
  optional = false,
  actionType = ""
) {
  const wrapper = document.createElement("div");
  wrapper.className = "shortcut-field";

  const label = document.createElement("label");
  label.htmlFor = id;
  label.textContent = optional ? `${labelText} (optional):` : labelText;

  const input = document.createElement("input");
  input.type = "text";
  input.id = id;
  input.className = "shortcut-input";
  input.value = value;
  input.placeholder = "Press your desired key combination";
  input.readOnly = true;
  input.title = "Click here and press your desired key combination";
  if (actionType) input.dataset.actionType = actionType;

  const validation = document.createElement("div");
  validation.id = `${id}Validation`;
  validation.className = "field-error";
  validation.setAttribute("role", "status");
  validation.setAttribute("aria-live", "polite");
  validation.hidden = true;

  wrapper.append(label, input, validation);
  return wrapper;
}

function renderShortcutFields(actionType, savedParams = {}) {
  shortcutFieldsContainer.replaceChildren();
  if (!actionType) {
    shortcutFieldsContainer.appendChild(
      createShortcutField(
        "shortcut",
        "Shortcut Combination:",
        savedParams.shortcut
      )
    );
    return;
  }

  const groupId = actionType.startsWith("group:")
    ? actionType.slice("group:".length)
    : null;
  const group = groupId ? ACTION_GROUPS[groupId] : null;

  if (group) {
    const heading = document.createElement("h3");
    heading.className = "shortcut-fields-heading";
    heading.textContent = "Shortcut Combinations";
    const fields = document.createElement("div");
    fields.className = "group-shortcut-fields";
    for (const action of group.actions) {
      fields.appendChild(
        createShortcutField(
          `shortcut-${action.type}`,
          action.label,
          savedParams.shortcutByType?.[action.type] || "",
          true,
          action.type
        )
      );
    }
    shortcutFieldsContainer.append(heading, fields);
    return;
  }

  shortcutFieldsContainer.appendChild(
    createShortcutField("shortcut", "Shortcut Combination:", savedParams.shortcut)
  );
}

function clearParams() {
  paramsContainer.innerHTML = "";
}

function createInput(
  labelText,
  inputType = "text",
  id = "",
  placeholder = "",
  defaultValue = ""
) {
  const wrapper = document.createElement("div");
  wrapper.style.marginTop = "10px";

  const label = document.createElement("label");
  label.htmlFor = id;
  label.textContent = labelText;
  wrapper.appendChild(label);

  let input;
  if (inputType === "textarea") {
    input = document.createElement("textarea");
    input.rows = 4;
    input.style.width = "100%";
    input.style.fontFamily = "monospace";
  } else if (inputType === "number") {
    input = document.createElement("input");
    input.type = "number";
    input.min = "1";
    input.max = "10";
  } else {
    input = document.createElement("input");
    input.type = inputType;
  }

  if (id) input.id = id;
  if (placeholder) input.placeholder = placeholder;
  if (defaultValue) input.value = defaultValue;

  wrapper.appendChild(input);
  return wrapper;
}

function renderParamsForAction(actionType, savedParams = {}) {
  clearParams();
  renderShortcutFields(actionType, savedParams);

  switch (actionType) {
    case "open_url":
      const savedUrls = savedParams.url ?? savedParams.urls;
      const urlsText = Array.isArray(savedUrls)
        ? savedUrls.join("\n")
        : savedUrls || "";
      paramsContainer.appendChild(
        createInput(
          "Enter URL(s) (one per line):",
          "textarea",
          "urlsInput",
          "https://youtube.com\nhttps://github.com",
          urlsText
        )
      );

      paramsContainer.appendChild(
        createInput(
          "Number of times to repeat (1-10):",
          "number",
          "countInput",
          "1",
          savedParams.count || 1
        )
      );
      break;

    case "translate_selected_text":
      paramsContainer.appendChild(
        createInput(
          "Target language code:",
          "text",
          "targetLanguageInput",
          "en",
          savedParams.targetLanguage || "en"
        )
      );
      appendActionInfo(
        "Opens Google Translate in a new tab. The selected text is sent to Google."
      );
      break;

    case "toggle_reader_mode":
      appendActionInfo(
        "Toggles Firefox Reader View on supported article pages."
      );
      break;

    case "increase_text_size":
    case "decrease_text_size":
      appendActionInfo(
        "Changes page text size by 10%. The change lasts until the page reloads."
      );
      break;

    case "search_selected_text":
      appendActionInfo(
        "Searches the selected text using your default search engine."
      );
      break;

    case "read_selected_text":
      appendActionInfo(
        "Reads the selected text aloud using your browser's speech engine."
      );
      break;

    case "highlight_selected_text":
      appendActionInfo(
        "Highlights selected text. Run this action again with no selection to clear highlights from the page."
      );
      break;

    case "bookmark_page":
      appendActionInfo("Adds the current page to your browser bookmarks.");
      break;

    case "save_to_reading_list":
      appendActionInfo(
        'Saves the current page in a "Reading List" bookmarks folder.'
      );
      break;

    case "copy_clean_url":
      appendActionInfo(
        "Copies the current page URL after removing common tracking parameters."
      );
      break;

    case "search_playlist":
      appendActionInfo(
        "Opens on playlist URLs or pages where playlist items are detected. Search uses case-insensitive text matching after 1.2 seconds idle and requires at least 3 letters. Loading the full playlist temporarily blocks page clicks."
      );
      break;

    case "find_in_page":
      appendActionInfo(
        "Opens an in-page find bar. Enter searches, Shift+Enter goes to the previous match, and Escape closes it."
      );
      break;

    case "close_duplicate_tabs":
      appendActionInfo(
        "Asks before closing duplicate unpinned tabs. The active and pinned tabs are preserved."
      );
      break;

    case "close_other_tabs":
      appendActionInfo(
        "Asks before closing other unpinned tabs. The active and pinned tabs are preserved."
      );
      break;

    case "save_tab_session":
      paramsContainer.appendChild(
        createInput(
          "Session name:",
          "text",
          "sessionNameInput",
          "Work research",
          savedParams.sessionName || ""
        )
      );
      appendActionInfo(
        "Saves the URLs of open web tabs in the current window. Saving an existing name asks before replacing it."
      );
      break;

    case "restore_tab_session":
      appendTabSessionSelect(savedParams.sessionName || "");
      appendActionInfo("Opens the saved URLs in new tabs in the current window.");
      break;

    case "reopen_last_closed_tab":
    case "move_to_new_window":
    case "move_tab_first":
    case "move_tab_last":
    case "previous_tab":
    case "next_tab":
    case "toggle_pin_tab":
    case "toggle_mute_tab":
    case "scroll_to_top":
    case "scroll_to_bottom":
    case "copy_page_details":
    case "zoom_in":
    case "zoom_out":
    case "reset_zoom":
      break;

    default:
      break;
  }

  if (actionType) {
    if (getSelectedGroupId()) {
      appendActionInfo(
        "Fill in only the shortcut combinations you want to use. At least one is required."
      );
    }

    const savedSites = Array.isArray(savedParams.sites)
      ? savedParams.sites.join("\n")
      : "";
    paramsContainer.appendChild(
      createInput(
        "Only run on these sites (optional):",
        "textarea",
        "siteScopeInput",
        "example.com\n*.news.example",
        savedSites
      )
    );
    const siteScopeValidation = document.createElement("div");
    siteScopeValidation.id = "siteScopeValidation";
    siteScopeValidation.className = "field-error";
    siteScopeValidation.setAttribute("role", "status");
    siteScopeValidation.setAttribute("aria-live", "polite");
    siteScopeValidation.hidden = true;
    paramsContainer.appendChild(siteScopeValidation);
    appendActionInfo(
      "Leave blank to run everywhere. Enter one hostname per line; use *.example.com for a domain and its subdomains."
    );
  }
}

async function renderSavedTabSessions() {
  savedTabSessionsList.innerHTML = "";
  try {
    const { savedTabSessions: storedSessions } =
      await browser.storage.local.get("savedTabSessions");
    const sessions =
      storedSessions &&
      typeof storedSessions === "object" &&
      !Array.isArray(storedSessions)
        ? storedSessions
        : {};
    const sessionEntries = Object.entries(sessions);
    if (!sessionEntries.length) {
      const empty = document.createElement("li");
      empty.className = "session-empty";
      empty.textContent = "No saved tab sessions yet.";
      savedTabSessionsList.appendChild(empty);
      return;
    }

    for (const [name, session] of sessionEntries) {
      const item = document.createElement("li");
      const info = document.createElement("div");
      info.className = "session-info";
      info.textContent = name;

      const count = document.createElement("span");
      count.className = "session-count";
      const tabCount = Array.isArray(session?.tabs) ? session.tabs.length : 0;
      count.textContent = `${tabCount} saved tab(s)`;
      info.appendChild(count);

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "delete-session-btn";
      deleteButton.innerHTML =
        '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg><span>Delete</span>';
      deleteButton.setAttribute("aria-label", `Delete tab session ${name}`);
      deleteButton.addEventListener("click", async () => {
        if (!confirm(`Delete the saved tab session "${name}"?`)) return;
        const { savedTabSessions: storedCurrentSessions } =
          await browser.storage.local.get("savedTabSessions");
        const currentSessions =
          storedCurrentSessions &&
          typeof storedCurrentSessions === "object" &&
          !Array.isArray(storedCurrentSessions)
            ? storedCurrentSessions
            : {};
        delete currentSessions[name];
        await browser.storage.local.set({ savedTabSessions: currentSessions });
        await renderSavedTabSessions();
        await refreshRestoreSessionSelect(currentSessions);
      });

      item.append(info, deleteButton);
      savedTabSessionsList.appendChild(item);
    }
  } catch (error) {
    console.error("Failed to load saved tab sessions:", error);
    const item = document.createElement("li");
    item.textContent = "Could not load saved tab sessions.";
    savedTabSessionsList.appendChild(item);
  }
}

async function refreshRestoreSessionSelect(sessions) {
  const select = document.getElementById("sessionNameInput");
  if (!select) return;

  const previousSelection = select.value;
  select.replaceChildren(new Option("Select a saved session", ""));
  for (const name of Object.keys(sessions || {})) {
    select.add(new Option(name, name));
  }
  select.value = Object.prototype.hasOwnProperty.call(
    sessions || {},
    previousSelection
  )
    ? previousSelection
    : "";
  updateSaveButtonState();
}

function appendTabSessionSelect(selectedName) {
  const wrapper = document.createElement("div");
  wrapper.style.marginTop = "10px";

  const label = document.createElement("label");
  label.htmlFor = "sessionNameInput";
  label.textContent = "Saved session:";

  const select = document.createElement("select");
  select.id = "sessionNameInput";
  select.required = true;
  select.add(new Option("Select a saved session", ""));
  select.addEventListener("change", updateSaveButtonState);
  wrapper.append(label, select);
  paramsContainer.appendChild(wrapper);

  browser.storage.local
    .get("savedTabSessions")
    .then(({ savedTabSessions = {} }) => {
      if (!select.isConnected) return;
      const sessionNames = Object.keys(savedTabSessions);
      for (const name of sessionNames) {
        select.add(new Option(name, name));
      }
      select.value = selectedName;
      if (!sessionNames.length) {
        appendActionInfo("Save a named tab session before configuring restore.");
      }
      updateSaveButtonState();
    })
    .catch((error) => {
      console.error("Failed to load saved tab sessions:", error);
      if (select.isConnected) {
        appendActionInfo("Could not load saved sessions. Reopen options and try again.");
      }
    });
}

function appendActionInfo(message) {
  const infoDiv = document.createElement("div");
  infoDiv.className = "info-box";
  infoDiv.textContent = message;
  paramsContainer.appendChild(infoDiv);
}

async function saveShortcut(shortcut, action, previousShortcut = null) {
  const normalized = normalizeShortcut(shortcut);
  let { customShortcuts } = await browser.storage.local.get("customShortcuts");
  customShortcuts = customShortcuts || {};

  if (previousShortcut && previousShortcut !== normalized) {
    delete customShortcuts[previousShortcut];
  }
  customShortcuts[normalized] = action;
  await browser.storage.local.set({ customShortcuts });
}

async function loadShortcuts() {
  const { customShortcuts } = await browser.storage.local.get(
    "customShortcuts"
  );
  return customShortcuts || {};
}

async function deleteShortcut(shortcut) {
  let { customShortcuts } = await browser.storage.local.get("customShortcuts");
  if (customShortcuts && customShortcuts[shortcut]) {
    delete customShortcuts[shortcut];
    await browser.storage.local.set({ customShortcuts });
  }
}

function clearShortcutValidation() {
  shortcutIsInvalid = false;
  shortcutValidationPending = false;
  for (const input of getShortcutInputs()) {
    const validation = document.getElementById(`${input.id}Validation`);
    input.classList.remove("invalid");
    input.removeAttribute("aria-invalid");
    if (validation) {
      validation.hidden = true;
      validation.textContent = "";
    }
  }
}

function validateShortcutInputs() {
  let invalid = false;
  const seenShortcuts = new Map();
  for (const input of getShortcutInputs()) {
    const validation = document.getElementById(`${input.id}Validation`);
    const shortcut = normalizeShortcut(input.value.trim());
    input.classList.remove("invalid");
    input.removeAttribute("aria-invalid");
    if (validation) {
      validation.hidden = true;
      validation.textContent = "";
    }
    if (!shortcut) continue;

    let message = "";
    if (!isShortcutFormatValid(shortcut)) {
      message =
        "Single-key shortcuts aren't supported. Use a modifier plus a key.";
    } else if (isReservedShortcut(shortcut)) {
      message = `"${shortcut}" conflicts with a Firefox shortcut. Choose another combination.`;
    } else if (seenShortcuts.has(shortcut)) {
      message = "Each operation needs a different shortcut combination.";
    }

    if (message) {
      invalid = true;
      input.classList.add("invalid");
      input.setAttribute("aria-invalid", "true");
      if (validation) {
        validation.textContent = message;
        validation.hidden = false;
      }
    } else {
      seenShortcuts.set(shortcut, input);
    }
  }

  shortcutIsInvalid = invalid;
  shortcutValidationPending = false;
  return !invalid;
}

function scheduleShortcutValidation() {
  clearTimeout(shortcutValidationTimer);
  shortcutValidationTimer = null;
  clearShortcutValidation();
  shortcutValidationPending = getShortcutInputs().some(
    (input) => input.value.trim()
  );
  if (!shortcutValidationPending) {
    updateSaveButtonState();
    return;
  }

  shortcutValidationTimer = setTimeout(() => {
    shortcutValidationTimer = null;
    validateShortcutInputs();
    updateSaveButtonState();
  }, 500);

  updateSaveButtonState();
}

async function startEditing(shortcut, action) {
  const groupId = getGroupIdForAction(action);
  if (groupId) {
    const shortcuts = await loadShortcuts();
    const entries = Object.entries(shortcuts).filter(
      ([, candidate]) => getGroupIdForAction(candidate) === groupId
    );
    startEditingGroup(groupId, entries);
    return;
  }

  editingShortcut = shortcut;
  editingGroupId = null;
  editingGroupSnapshot = null;
  actionTypeSelect.disabled = false;
  actionTypeSelect.value = action.type;
  renderParamsForAction(action.type, { ...action, shortcut });
  editingAction = buildSimpleActionFromForm();
  if (!editingAction && action.type === "restore_tab_session") {
    editingAction = { ...action };
  }
  saveButtonLabel.textContent = "Save Changes";
  cancelEditButton.hidden = false;
  scheduleShortcutValidation();
  shortcutForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

function startEditingGroup(groupId, entries) {
  clearTimeout(shortcutValidationTimer);
  clearShortcutValidation();
  editingShortcut = null;
  editingAction = null;
  editingGroupId = groupId;

  const group = ACTION_GROUPS[groupId];
  const shortcutByType = {};
  const duplicateOperations = [];
  for (const action of group.actions) {
    const matchingEntries = entries.filter(
      ([, savedAction]) => savedAction.type === action.type
    );
    if (matchingEntries.length) {
      shortcutByType[action.type] = matchingEntries[0][0];
    }
    if (matchingEntries.length > 1) duplicateOperations.push(action.label);
  }

  const siteScopes = [
    ...new Set(
      entries.map(([, action]) => JSON.stringify(action.sites || []))
    ),
  ];
  const sites =
    siteScopes.length === 1 ? JSON.parse(siteScopes[0]) : [];
  actionTypeSelect.value = `group:${groupId}`;
  actionTypeSelect.disabled = true;
  renderParamsForAction(actionTypeSelect.value, { shortcutByType, sites });
  editingGroupSnapshot = getGroupFormSnapshot();
  saveButtonLabel.textContent = "Save Changes";
  cancelEditButton.hidden = false;

  if (duplicateOperations.length || siteScopes.length > 1) {
    appendActionInfo(
      "Saving this group keeps one shortcut per operation and one shared site scope. Existing duplicate shortcuts or different site scopes will be consolidated."
    );
  }

  scheduleShortcutValidation();
  shortcutForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetEditor() {
  clearTimeout(shortcutValidationTimer);
  shortcutValidationTimer = null;
  clearShortcutValidation();
  editingShortcut = null;
  editingAction = null;
  editingGroupId = null;
  editingGroupSnapshot = null;
  actionTypeSelect.disabled = false;
  shortcutForm.reset();
  renderShortcutFields(actionTypeSelect.value);
  clearParams();
  saveButtonLabel.textContent = "Save Shortcut";
  cancelEditButton.hidden = true;
  updateSaveButtonState();
}

function updateSaveButtonState() {
  const siteScopeValidation = document.getElementById("siteScopeValidation");
  const invalidSiteScope = readSiteScope().invalid;
  if (siteScopeValidation) {
    siteScopeValidation.textContent = invalidSiteScope
      ? "Use hostnames only, such as example.com or *.example.com."
      : "";
    siteScopeValidation.hidden = !invalidSiteScope;
  }

  const groupId = getSelectedGroupId();
  const inputValues = getShortcutInputs().map((input) =>
    normalizeShortcut(input.value.trim())
  );
  const hasShortcut = inputValues.some(Boolean);
  let unchanged = false;

  if (groupId) {
    unchanged =
      editingGroupId === groupId &&
      getGroupFormSnapshot() === editingGroupSnapshot;
    saveButton.disabled =
      !buildGroupShortcutEntries().length ||
      unchanged ||
      shortcutIsInvalid ||
      shortcutValidationPending ||
      invalidSiteScope ||
      new Set(inputValues.filter(Boolean)).size !==
        inputValues.filter(Boolean).length;
    return;
  }

  const action = buildSimpleActionFromForm();
  const shortcut = inputValues[0] || "";
  unchanged =
    editingShortcut === shortcut &&
    JSON.stringify(action) === JSON.stringify(editingAction);
  saveButton.disabled =
    !action ||
    !hasShortcut ||
    unchanged ||
    shortcutIsInvalid ||
    shortcutValidationPending ||
    invalidSiteScope;
}

async function renderSavedShortcuts() {
  savedShortcutsList.innerHTML = "";
  const shortcuts = await loadShortcuts();

  if (Object.keys(shortcuts).length === 0) {
    const li = document.createElement("li");
    li.textContent = "No custom shortcuts saved yet.";
    li.style.fontStyle = "italic";
    li.style.color = "#666";
    savedShortcutsList.appendChild(li);
    return;
  }

  const groupedShortcuts = new Map();
  const individualShortcuts = [];
  for (const [shortcut, action] of Object.entries(shortcuts)) {
    const groupId = getGroupIdForAction(action);
    if (!groupId) {
      individualShortcuts.push([shortcut, action]);
      continue;
    }
    const entries = groupedShortcuts.get(groupId) || [];
    entries.push([shortcut, action]);
    groupedShortcuts.set(groupId, entries);
  }

  for (const [shortcut, action] of individualShortcuts) {
    savedShortcutsList.appendChild(
      createShortcutTile(shortcut, action)
    );
  }
  for (const [groupId, entries] of groupedShortcuts) {
    savedShortcutsList.appendChild(createGroupShortcutTile(groupId, entries));
  }
}

function createShortcutTile(shortcut, action) {
  const li = document.createElement("li");
  li.className = "shortcut-item";
  const shortcutInfo = document.createElement("div");
  shortcutInfo.className = "shortcut-info";
  const shortcutSpan = document.createElement("strong");
  shortcutSpan.textContent = shortcut;
  shortcutSpan.className = "shortcut-key";

  const actionSpan = document.createElement("span");
  const siteScope = Array.isArray(action.sites) && action.sites.length
    ? ` — ${action.sites.join(", ")}`
    : "";
  actionSpan.textContent = ` → ${getActionDescription(action)}${siteScope}`;
  actionSpan.className = "shortcut-action";
  shortcutInfo.append(shortcutSpan, actionSpan);

  const controls = document.createElement("div");
  controls.className = "shortcut-controls";
  controls.append(
    createEditButton(`Edit shortcut ${shortcut}`, () => {
      startEditing(shortcut, action).catch((error) =>
        alert(`Could not edit shortcut: ${error.message}`)
      );
    }),
    createDeleteButton(async () => {
      if (!confirm(`Are you sure you want to delete "${shortcut}"?`)) return;
      if (editingShortcut === shortcut) resetEditor();
      await deleteShortcut(shortcut);
      await renderSavedShortcuts();
    }, `Delete shortcut ${shortcut}`)
  );
  li.append(shortcutInfo, controls);
  return li;
}

function createGroupShortcutTile(groupId, entries) {
  const group = ACTION_GROUPS[groupId];
  const li = document.createElement("li");
  li.className = "shortcut-item grouped-shortcut-item";
  const info = document.createElement("div");
  info.className = "shortcut-info";
  const title = document.createElement("strong");
  title.className = "shortcut-key";
  title.textContent = group.label;
  info.appendChild(title);

  for (const operation of group.actions) {
    const shortcuts = entries
      .filter(([, action]) => action.type === operation.type)
      .map(([shortcut]) => shortcut);
    if (!shortcuts.length) continue;
    const detail = document.createElement("span");
    detail.className = "shortcut-action";
    detail.textContent = `${operation.label}: ${shortcuts.join(", ")}`;
    info.appendChild(detail);
  }

  const siteScopes = [
    ...new Set(
      entries.map(([, action]) => JSON.stringify(action.sites || []))
    ),
  ];
  if (siteScopes.length === 1 && JSON.parse(siteScopes[0]).length) {
    const scope = document.createElement("span");
    scope.className = "shortcut-action";
    scope.textContent = `Only on: ${JSON.parse(siteScopes[0]).join(", ")}`;
    info.appendChild(scope);
  }

  const controls = document.createElement("div");
  controls.className = "shortcut-controls";
  controls.append(
    createEditButton(`Edit ${group.label} shortcuts`, () =>
      startEditingGroup(groupId, entries)
    ),
    createDeleteButton(
      () => deleteActionGroup(groupId),
      `Delete ${group.label} shortcuts`
    )
  );
  li.append(info, controls);
  return li;
}

function createEditButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "edit-btn";
  button.innerHTML =
    '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16.5-.8 4.3 4.3-.8L19 8.5 15.5 5 4 16.5Z"/><path d="m13.8 6.7 3.5 3.5"/></svg>';
  button.title = label;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

function createDeleteButton(onClick, label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "delete-btn";
  button.innerHTML =
    '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg><span>Delete</span>';
  button.title = label;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

async function deleteActionGroup(groupId) {
  const group = ACTION_GROUPS[groupId];
  if (!confirm(`Delete all ${group.label} shortcuts?`)) return;
  const shortcuts = await loadShortcuts();
  for (const [shortcut, action] of Object.entries(shortcuts)) {
    if (getGroupIdForAction(action) === groupId) delete shortcuts[shortcut];
  }
  if (editingGroupId === groupId) resetEditor();
  await browser.storage.local.set({ customShortcuts: shortcuts });
  await renderSavedShortcuts();
}

function getActionDescription(action) {
  switch (action.type) {
    case "open_url":
      const urls = Array.isArray(action.url) ? action.url : [action.url];
      const urlText = urls.length > 1 ? `${urls.length} URLs` : urls[0];
      return `Open ${urlText}${action.count > 1 ? ` (×${action.count})` : ""}`;
    case "reopen_last_closed_tab":
      return "Reopen last closed tab";
    case "move_to_new_window":
      return "Move tab to new window";
    case "move_tab_first":
      return "Move tab to first position";
    case "move_tab_last":
      return "Move tab to last position";
    case "previous_tab":
      return "Switch to previous tab";
    case "next_tab":
      return "Switch to next tab";
    case "toggle_pin_tab":
      return "Toggle current tab pin";
    case "toggle_mute_tab":
      return "Toggle current tab mute";
    case "close_duplicate_tabs":
      return "Close duplicate tabs";
    case "close_other_tabs":
      return "Close other tabs";
    case "save_tab_session":
      return `Save tab session: ${action.sessionName}`;
    case "restore_tab_session":
      return `Restore tab session: ${action.sessionName}`;
    case "toggle_reader_mode":
      return "Toggle Reader View";
    case "zoom_in":
      return "Zoom in";
    case "zoom_out":
      return "Zoom out";
    case "reset_zoom":
      return "Reset zoom";
    case "increase_text_size":
      return "Increase text size";
    case "decrease_text_size":
      return "Decrease text size";
    case "bookmark_page":
      return "Bookmark current page";
    case "save_to_reading_list":
      return "Save to Reading List";
    case "copy_clean_url":
      return "Copy clean page URL";
    case "copy_page_details":
      return "Copy page title and clean URL";
    case "scroll_to_top":
      return "Scroll to top";
    case "scroll_to_bottom":
      return "Scroll to bottom";
    case "search_playlist":
      return "Search playlist";
    case "find_in_page":
      return "Search text on page";
    case "search_selected_text":
      return "Search selected text";
    case "translate_selected_text":
      return `Translate selected text to ${action.targetLanguage || "en"}`;
    case "read_selected_text":
      return "Read selected text aloud";
    case "highlight_selected_text":
      return "Highlight selected text";
    default:
      return action.type;
  }
}

function buildActionWithoutSites() {
  const actionType = actionTypeSelect.value;
  if (!actionType) return null;

  switch (actionType) {
    case "open_url":
      const urlsText = document.getElementById("urlsInput")?.value || "";
      const urls = urlsText
        .split("\n")
        .map((u) => u.trim())
        .filter((u) => u.length > 0);

      if (urls.length === 0) return null;

      const count = Number(document.getElementById("countInput")?.value) || 1;

      return {
        type: actionType,
        url: urls.length === 1 ? urls[0] : urls,
        count: Math.max(1, Math.min(10, count)), // Limit between 1-10
      };

    case "translate_selected_text":
      const targetLanguage =
        document.getElementById("targetLanguageInput")?.value.trim();
      if (!targetLanguage) return null;
      return { type: actionType, targetLanguage };

    case "save_tab_session": {
      const sessionName = document
        .getElementById("sessionNameInput")
        ?.value.trim();
      if (!sessionName) return null;
      return { type: actionType, sessionName };
    }

    case "restore_tab_session": {
      const sessionName = document.getElementById("sessionNameInput")?.value;
      if (!sessionName) return null;
      return { type: actionType, sessionName };
    }

    case "reopen_last_closed_tab":
    case "move_to_new_window":
    case "move_tab_first":
    case "move_tab_last":
    case "previous_tab":
    case "next_tab":
    case "toggle_pin_tab":
    case "toggle_mute_tab":
    case "close_duplicate_tabs":
    case "close_other_tabs":
    case "scroll_to_top":
    case "scroll_to_bottom":
    case "copy_page_details":
    case "toggle_reader_mode":
    case "zoom_in":
    case "zoom_out":
    case "reset_zoom":
    case "increase_text_size":
    case "decrease_text_size":
    case "search_selected_text":
    case "read_selected_text":
    case "highlight_selected_text":
    case "search_playlist":
    case "find_in_page":
    case "bookmark_page":
    case "save_to_reading_list":
    case "copy_clean_url":
      return { type: actionType };

    default:
      return null;
  }
}

function buildSimpleActionFromForm() {
  const action = buildActionWithoutSites();
  if (!action) return null;

  const { sites, invalid } = readSiteScope();
  if (invalid) return null;

  if (sites.length) action.sites = sites;
  return action;
}

function buildGroupShortcutEntries() {
  const groupId = getSelectedGroupId();
  const { sites, invalid } = readSiteScope();
  if (!groupId || !ACTION_GROUPS[groupId] || invalid) return [];

  const entries = [];
  for (const input of getShortcutInputs()) {
    const shortcut = normalizeShortcut(input.value.trim());
    if (!shortcut) continue;

    const action = {
      type: input.dataset.actionType,
      group: groupId,
    };
    if (sites.length) action.sites = sites;
    entries.push({ shortcut, action });
  }
  return entries;
}

function getGroupFormSnapshot() {
  const groupId = getSelectedGroupId();
  if (!groupId) return "";
  const siteScope = readSiteScope();
  return JSON.stringify({
    groupId,
    entries: buildGroupShortcutEntries(),
    invalidSites: siteScope.invalid,
    sites: siteScope.sites,
  });
}

function readSiteScope() {
  const rawScope = document.getElementById("siteScopeInput")?.value.trim();
  if (!rawScope) return { sites: [], invalid: false };

  const sites = rawScope
    .split("\n")
    .map((site) => site.trim().toLowerCase())
    .filter(Boolean);
  return {
    sites: [...new Set(sites)],
    invalid: sites.some((site) => !siteHostnamePattern.test(site)),
  };
}

function gatherActionFromForm() {
  const action = buildSimpleActionFromForm();
  if (action) return action;

  if (readSiteScope().invalid) {
    alert(
      "Enter only hostnames in site restrictions, such as example.com or *.example.com."
    );
    return null;
  }

  if (actionTypeSelect.value === "open_url") {
    alert("Please enter at least one URL.");
  } else if (actionTypeSelect.value === "translate_selected_text") {
    alert("Please enter a target language code, such as en.");
  } else if (actionTypeSelect.value === "save_tab_session") {
    alert("Please enter a name for the saved tab session.");
  } else if (actionTypeSelect.value === "restore_tab_session") {
    alert("Please choose a saved tab session.");
  }
  return null;
}

async function saveGroupedShortcuts() {
  const groupId = getSelectedGroupId();
  const group = ACTION_GROUPS[groupId];
  if (!validateShortcutInputs()) {
    alert("Fix the invalid shortcut combinations before saving.");
    return;
  }
  if (readSiteScope().invalid) {
    alert(
      "Enter only hostnames in site restrictions, such as example.com or *.example.com."
    );
    return;
  }

  const entries = buildGroupShortcutEntries();
  if (!entries.length) {
    alert("Enter at least one shortcut combination for this group.");
    return;
  }
  const existingShortcuts = await loadShortcuts();
  const conflicts = entries.filter(
    ({ shortcut }) =>
      existingShortcuts[shortcut] &&
      getGroupIdForAction(existingShortcuts[shortcut]) !== groupId
  );
  if (
    conflicts.length &&
    !confirm(
      `The following shortcut(s) already exist and will be replaced: ${conflicts
        .map((entry) => entry.shortcut)
        .join(", ")}. Continue?`
    )
  ) {
    return;
  }

  const updatedShortcuts = { ...existingShortcuts };
  for (const [shortcut, action] of Object.entries(existingShortcuts)) {
    if (getGroupIdForAction(action) === groupId) {
      delete updatedShortcuts[shortcut];
    }
  }
  for (const { shortcut, action } of entries) {
    updatedShortcuts[shortcut] = action;
  }

  try {
    await browser.storage.local.set({ customShortcuts: updatedShortcuts });
    alert(`${group.label} shortcuts saved.`);
    resetEditor();
    await Promise.all([renderSavedShortcuts(), renderSavedTabSessions()]);
  } catch (error) {
    alert(`Failed to save ${group.label} shortcuts: ${error.message}`);
  }
}

async function saveSimpleShortcut() {
  const input = getShortcutInputs()[0];
  if (!input?.value.trim()) {
    alert("Please enter a shortcut.");
    return;
  }
  if (!validateShortcutInputs()) {
    alert("Fix the invalid shortcut combination before saving.");
    return;
  }

  const action = gatherActionFromForm();
  if (!action) return;
  const shortcut = normalizeShortcut(input.value.trim());
  const existingShortcuts = await loadShortcuts();
  if (
    existingShortcuts[shortcut] &&
    shortcut !== editingShortcut &&
    !confirm(
      `The shortcut "${shortcut}" already exists. Do you want to replace it?`
    )
  ) {
    return;
  }

  try {
    await saveShortcut(shortcut, action, editingShortcut);
    alert(
      editingShortcut
        ? "Shortcut updated successfully!"
        : "Shortcut saved successfully!"
    );
    resetEditor();
    await Promise.all([renderSavedShortcuts(), renderSavedTabSessions()]);
  } catch (error) {
    alert(`Failed to save shortcut: ${error.message}`);
  }
}

async function handleActionTypeChange() {
  const currentShortcut =
    getShortcutInputs().find((input) => input.value.trim())?.value || "";
  const groupId = getSelectedGroupId();
  if (groupId) {
    const shortcuts = await loadShortcuts();
    const entries = Object.entries(shortcuts).filter(
      ([, action]) => getGroupIdForAction(action) === groupId
    );
    if (entries.length) {
      startEditingGroup(groupId, entries);
      return;
    }

    editingShortcut = null;
    editingAction = null;
    editingGroupId = null;
    editingGroupSnapshot = null;
    actionTypeSelect.disabled = false;
    saveButtonLabel.textContent = "Save Shortcut";
    cancelEditButton.hidden = true;
    const firstAction = ACTION_GROUPS[groupId]?.actions[0];
    renderParamsForAction(actionTypeSelect.value, {
      shortcutByType:
        currentShortcut && firstAction
          ? { [firstAction.type]: currentShortcut }
          : {},
    });
    updateSaveButtonState();
    return;
  }

  const savedSites = readSiteScope().sites;
  editingGroupId = null;
  editingGroupSnapshot = null;
  renderParamsForAction(actionTypeSelect.value, {
    shortcut: currentShortcut,
    sites: savedSites,
  });
  updateSaveButtonState();
}

actionTypeSelect.addEventListener("change", () => {
  handleActionTypeChange().catch((error) =>
    alert(`Could not load shortcut settings: ${error.message}`)
  );
});

if (typeof browser !== "undefined" && browser.storage?.onChanged) {
  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.savedTabSessions) {
      const sessions = changes.savedTabSessions.newValue || {};
      renderSavedTabSessions();
      refreshRestoreSessionSelect(sessions);
    }
  });
}

shortcutFieldsContainer.addEventListener("keydown", (event) => {
  const input = event.target.closest(".shortcut-input");
  if (!input) return;
  event.preventDefault();

  const keys = [];
  if (event.ctrlKey) keys.push("Ctrl");
  if (event.shiftKey) keys.push("Shift");
  if (event.altKey) keys.push("Alt");
  if (event.metaKey) keys.push("Meta");
  if (!["Control", "Shift", "Alt", "Meta"].includes(event.key)) {
    keys.push(formatShortcutKey(event));
  }
  if (keys.length) {
    input.value = keys.join("+");
    scheduleShortcutValidation();
  }
});

shortcutForm.addEventListener("input", (event) => {
  if (event.target.matches(".shortcut-input")) {
    scheduleShortcutValidation();
  } else {
    updateSaveButtonState();
  }
});
shortcutForm.addEventListener("change", updateSaveButtonState);
cancelEditButton.addEventListener("click", resetEditor);

shortcutForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if ((editingShortcut || editingGroupId) && saveButton.disabled) return;

  clearTimeout(shortcutValidationTimer);
  shortcutValidationTimer = null;
  shortcutValidationPending = false;
  if (getSelectedGroupId()) {
    await saveGroupedShortcuts();
  } else {
    await saveSimpleShortcut();
  }
});

// Initialize on page load
document.addEventListener("DOMContentLoaded", async () => {
  renderParamsForAction(actionTypeSelect.value);
  await Promise.all([renderSavedShortcuts(), renderSavedTabSessions()]);
});

exportShortcutsButton.addEventListener("click", exportShortcuts);
importShortcutsButton.addEventListener("click", () => {
  importShortcutsFile.click();
});
importShortcutsFile.addEventListener("change", importShortcutsFromFile);

async function exportShortcuts() {
  try {
    const shortcuts = await loadShortcuts();
    const { savedTabSessions: storedSessions } =
      await browser.storage.local.get("savedTabSessions");
    const savedTabSessions =
      storedSessions &&
      typeof storedSessions === "object" &&
      !Array.isArray(storedSessions)
        ? storedSessions
        : {};
    const backup = {
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      customShortcuts: shortcuts,
      savedTabSessions,
    };
    const file = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });
    const fileUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = fileUrl;
    link.download = "advanced-custom-shortcuts.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
  } catch (error) {
    alert(`Could not export shortcuts: ${error.message}`);
  }
}

function isValidImportedAction(action) {
  if (
    !action ||
    typeof action !== "object" ||
    Array.isArray(action) ||
    !supportedActionTypes.has(action.type)
  ) {
    return false;
  }
  if (
    action.type === "open_url" &&
    !(
      (typeof action.url === "string" && action.url.trim()) ||
      (Array.isArray(action.url) &&
        action.url.length > 0 &&
        action.url.every((url) => typeof url === "string" && url.trim()))
    )
  ) {
    return false;
  }
  if (
    action.type === "translate_selected_text" &&
    (typeof action.targetLanguage !== "string" || !action.targetLanguage.trim())
  ) {
    return false;
  }
  if (
    ["save_tab_session", "restore_tab_session"].includes(action.type) &&
    (typeof action.sessionName !== "string" || !action.sessionName.trim())
  ) {
    return false;
  }
  return (
    action.sites === undefined ||
    (Array.isArray(action.sites) &&
      action.sites.every(
        (site) =>
          typeof site === "string" && siteHostnamePattern.test(site.trim())
      ))
  );
}

async function importShortcutsFromFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const parsed = JSON.parse(await file.text());
    const importedShortcuts =
      parsed?.customShortcuts ?? parsed?.shortcuts ?? parsed;
    const importedSessions = parsed?.savedTabSessions ?? {};
    if (
      !importedShortcuts ||
      typeof importedShortcuts !== "object" ||
      Array.isArray(importedShortcuts) ||
      !importedSessions ||
      typeof importedSessions !== "object" ||
      Array.isArray(importedSessions)
    ) {
      throw new Error("The file does not contain valid shortcuts or sessions.");
    }

    const normalizedShortcuts = {};
    for (const [shortcut, action] of Object.entries(importedShortcuts)) {
      const normalizedShortcut = normalizeShortcut(shortcut);
      if (
        !isShortcutFormatValid(normalizedShortcut) ||
        isReservedShortcut(normalizedShortcut) ||
        !isValidImportedAction(action)
      ) {
        throw new Error(`Invalid shortcut or action for "${shortcut}".`);
      }
      if (normalizedShortcuts[normalizedShortcut]) {
        throw new Error(
          `The file contains duplicate combinations for "${normalizedShortcut}".`
        );
      }
      normalizedShortcuts[normalizedShortcut] = action;
    }

    const currentShortcuts = await loadShortcuts();
    const { savedTabSessions: storedCurrentSessions } =
      await browser.storage.local.get("savedTabSessions");
    const currentSessions =
      storedCurrentSessions &&
      typeof storedCurrentSessions === "object" &&
      !Array.isArray(storedCurrentSessions)
        ? storedCurrentSessions
        : {};
    for (const [shortcut, action] of Object.entries(normalizedShortcuts)) {
      if (
        action.type === "restore_tab_session" &&
        !Object.prototype.hasOwnProperty.call(
          importedSessions,
          action.sessionName
        ) &&
        !Object.prototype.hasOwnProperty.call(
          currentSessions,
          action.sessionName
        )
      ) {
        throw new Error(
          `Shortcut "${shortcut}" references a tab session that is not in this backup or profile.`
        );
      }
    }

    for (const [name, session] of Object.entries(importedSessions)) {
      if (
        !name.trim() ||
        !session ||
        !Array.isArray(session.tabs) ||
        session.tabs.length === 0 ||
        !session.tabs.every(
          (tab) =>
            tab &&
            typeof tab.url === "string" &&
            /^https?:\/\//i.test(tab.url) &&
            (tab.title === undefined || typeof tab.title === "string")
        )
      ) {
        throw new Error(`Invalid saved tab session "${name}".`);
      }
    }

    const overwrittenShortcuts = Object.keys(normalizedShortcuts).filter(
      (shortcut) =>
        Object.prototype.hasOwnProperty.call(currentShortcuts, shortcut)
    );
    const overwrittenSessions = Object.keys(importedSessions).filter((name) =>
      Object.prototype.hasOwnProperty.call(currentSessions, name)
    );
    if (
      (overwrittenShortcuts.length || overwrittenSessions.length) &&
      !confirm(
        `Import ${Object.keys(normalizedShortcuts).length} shortcut(s) and ${Object.keys(importedSessions).length} session(s)? ${overwrittenShortcuts.length} shortcut(s) and ${overwrittenSessions.length} session(s) will be replaced.`
      )
    ) {
      return;
    }

    await browser.storage.local.set({
      customShortcuts: { ...currentShortcuts, ...normalizedShortcuts },
      savedTabSessions: { ...currentSessions, ...importedSessions },
    });
    await Promise.all([renderSavedShortcuts(), renderSavedTabSessions()]);
    await refreshRestoreSessionSelect({
      ...currentSessions,
      ...importedSessions,
    });
    alert(
      `Imported ${Object.keys(normalizedShortcuts).length} shortcut(s) and ${Object.keys(importedSessions).length} session(s).`
    );
  } catch (error) {
    alert(`Could not import shortcuts: ${error.message}`);
  } finally {
    importShortcutsFile.value = "";
  }
}
