// popup.js

document.addEventListener("DOMContentLoaded", async () => {
  await loadShortcutCount();
  setupEventListeners();
});

async function loadShortcutCount() {
  try {
    const { customShortcuts } = await browser.storage.local.get(
      "customShortcuts"
    );
    const count = customShortcuts ? Object.keys(customShortcuts).length : 0;
    document.getElementById("shortcutCount").textContent = count;
  } catch (err) {
    console.error("Failed to load shortcuts count:", err);
    document.getElementById("shortcutCount").textContent = "?";
  }
}

function setupEventListeners() {
  document
    .getElementById("searchPlaylist")
    .addEventListener("click", async () => {
      const status = document.getElementById("popupStatus");
      status.hidden = false;
      status.textContent = "Opening Playlist Search…";

      try {
        const [tab] = await browser.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (tab?.id == null) {
          throw new Error("Could not find the active tab.");
        }

        const response = await browser.tabs.sendMessage(tab.id, {
          type: "run_content_action",
          action: "search_playlist",
        });
        if (response?.error || response?.success === false) {
          throw new Error(
            response.error || "Playlist Search is unavailable on this page."
          );
        }
        window.close();
      } catch (err) {
        status.textContent = err.message;
      }
    });

  // Open options page
  document.getElementById("openOptions").addEventListener("click", () => {
    browser.runtime.openOptionsPage();
    window.close();
  });

  // Refresh shortcuts (reload from storage)
  document
    .getElementById("refreshShortcuts")
    .addEventListener("click", async () => {
      await loadShortcutCount();

      // Send message to all content scripts to reload shortcuts
      try {
        const tabs = await browser.tabs.query({});
        for (const tab of tabs) {
          try {
            await browser.tabs.sendMessage(tab.id, {
              type: "reload_shortcuts",
            });
          } catch (err) {
            // Ignore errors for tabs that don't have content scripts
          }
        }
      } catch (err) {
        console.error("Failed to refresh shortcuts:", err);
      }

      // Show feedback
      const btn = document.getElementById("refreshShortcuts");
      const label = btn.querySelector(".button-label");
      const originalText = label.textContent;
      label.textContent = "Refreshed";
      setTimeout(() => {
        label.textContent = originalText;
      }, 1500);
    });
}
