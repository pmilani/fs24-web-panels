(() => {
  const settingsKey = "desktopxr.simulation-rate.config";
  const hideWhen1x = document.getElementById("hide-when-1x");
  const hideWhenEngineOff = document.getElementById("hide-when-engine-off");
  const finalApproachSafety = document.getElementById("final-approach-safety");
  const warningSound = document.getElementById("warning-sound");
  const transparency = document.getElementById("transparency");
  const transparencyValue = document.getElementById("transparency-value");
  const saveStatus = document.getElementById("save-status");
  let warningSoundEdited = false;

  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) || "{}");
    hideWhen1x.checked = Boolean(saved.hideWhen1x);
    hideWhenEngineOff.checked = saved.hideWhenEngineOff ?? true;
    finalApproachSafety.checked = saved.finalApproachSafety ?? true;
    warningSound.checked = saved.warningSound ?? false;
    transparency.value = String(Math.min(95, Math.max(5, Number(saved.transparency ?? 5))));
  } catch {
    // Keep the markup defaults if stored settings are invalid.
  }
  function describeTransparency(value) {
    if (value < 23) return "Very visible";
    if (value < 41) return "Visible";
    if (value < 60) return "Balanced";
    if (value < 78) return "Faint";
    return "Very faint";
  }

  function updateTransparencyLabel() {
    const description = describeTransparency(Number(transparency.value));
    transparencyValue.value = description;
    transparency.setAttribute("aria-valuetext", description);
  }

  updateTransparencyLabel();

  function saveSettings() {
    const settings = {
      hideWhen1x: hideWhen1x.checked,
      hideWhenEngineOff: hideWhenEngineOff.checked,
      finalApproachSafety: finalApproachSafety.checked,
      warningSound: warningSound.checked,
      transparency: Number(transparency.value),
    };
    try {
      localStorage.setItem(settingsKey, JSON.stringify(settings));
      saveStatus.textContent = "Settings saved.";
    } catch {
      saveStatus.textContent = "Could not save settings in this browser.";
    }
  }

  async function sendWarningSoundAction(action, enabled) {
    const payload = { action };
    if (typeof enabled === "boolean") payload.enabled = enabled;
    const response = await fetch("/api/approach-warning-sound", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error("Warning sound request failed");
    return response.json();
  }

  async function syncWarningSoundSetting() {
    try {
      const response = await fetch("/api/approach-warning-sound", { cache: "no-store" });
      if (!response.ok) throw new Error("Warning sound setting unavailable");
      const serverSettings = await response.json();
      if (serverSettings.configured && !warningSoundEdited) {
        warningSound.checked = serverSettings.enabled;
        saveSettings();
      } else {
        await sendWarningSoundAction("configure", warningSound.checked);
      }
    } catch {
      saveStatus.textContent = "Could not sync the warning-sound setting with the overlay server.";
    }
  }

  hideWhen1x.addEventListener("change", saveSettings);
  hideWhenEngineOff.addEventListener("change", saveSettings);
  finalApproachSafety.addEventListener("change", saveSettings);
  warningSound.addEventListener("change", () => {
    warningSoundEdited = true;
    saveSettings();
    sendWarningSoundAction("configure", warningSound.checked)
      .then(() => {
        if (warningSound.checked) return sendWarningSoundAction("test");
        return null;
      })
      .then(() => {
        saveStatus.textContent = warningSound.checked
          ? "Settings saved. Windows test sound requested."
          : "Settings saved.";
      })
      .catch(() => {
        saveStatus.textContent = "Could not update or test the Windows warning sound.";
      });
  });
  transparency.addEventListener("input", () => {
    updateTransparencyLabel();
    saveSettings();
  });
  syncWarningSoundSetting();
})();
