// background.js

// Listen for messages from content scripts
browser.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  if (message.type === "triggerShortcut") {
    const { customShortcuts } = await browser.storage.local.get(
      "customShortcuts"
    );
    const action = customShortcuts?.[message.combo];

    if (action) {
      try {
        await handleAction(action);
        return { success: true };
      } catch (err) {
        console.error("Error executing shortcut:", err);
        if (action.type === "toggle_reader_mode" && sender.tab?.id != null) {
          try {
            await browser.tabs.sendMessage(sender.tab.id, {
              type: "reader_mode_error",
              message: err.message,
            });
          } catch (notificationError) {
            console.warn(
              "Could not display Reader View error:",
              notificationError
            );
          }
        }
        return { error: err.message };
      }
    }
    return { error: "No action found for shortcut" };
  }

  if (message.type === "get_selected_text") {
    // This will be handled in content script
    return true;
  }
});

// Handle extension installation
browser.runtime.onInstalled.addListener(() => {
  console.log("Advanced Custom Shortcuts extension installed");
});
