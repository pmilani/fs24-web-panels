(() => {
  const rateElement = document.getElementById("rate");
  const approachLabel = document.getElementById("approach-label");
  const settingsKey = "desktopxr.simulation-rate.config";
  let soundLoopActive = false;
  let lastSoundDiagnostic = "";

  function sendSoundAction(action, details) {
    const payload = { action };
    if (details) payload.details = details;
    return fetch("/api/approach-warning-sound", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((response) => {
      if (!response.ok) throw new Error(`Sound API returned HTTP ${response.status}`);
      return response.json();
    }).catch((error) => {
      console.warn(`[Simulation Rate] Could not send sound action "${action}".`, error);
    });
  }

  function updateSoundLoop(active) {
    if (active) {
      if (!soundLoopActive) console.debug("[Simulation Rate] High-rate approach sound condition active.");
      // Refresh this lease while the alert is active; the server stops audio if
      // the overlay disappears without sending an explicit stop request.
      sendSoundAction("loop");
      soundLoopActive = true;
    } else if (soundLoopActive) {
      console.debug("[Simulation Rate] High-rate approach sound condition ended.");
      sendSoundAction("stop");
      soundLoopActive = false;
    }
  }

  function reportSoundDecision(state, isFinalApproach, rateIsAbove1x) {
    const details = {
      enabled: state.warning_sound_enabled === true,
      final_approach: isFinalApproach,
      rate_above_1x: rateIsAbove1x,
      rate: state.rate,
      altitude_agl_ft: state.altitude_agl_ft,
      runway_distance_nm: state.runway_distance_nm,
    };
    const decisionKey = JSON.stringify([
      details.enabled,
      details.final_approach,
      details.rate_above_1x,
    ]);
    if (decisionKey !== lastSoundDiagnostic) {
      lastSoundDiagnostic = decisionKey;
      sendSoundAction("diagnostic", details);
    }
  }

  window.addEventListener("pagehide", () => {
    if (!soundLoopActive) return;
    const body = new Blob([JSON.stringify({ action: "stop" })], { type: "application/json" });
    navigator.sendBeacon("/api/approach-warning-sound", body);
  });

  function getSettings() {
    const defaults = {
      hideWhen1x: false,
      hideWhenEngineOff: true,
      finalApproachSafety: true,
      warningSound: false,
      transparency: 5,
    };
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem(settingsKey) || "{}") };
    } catch {
      return defaults;
    }
  }

  function formatRate(value) {
    const rate = Number(value);
    if (!Number.isFinite(rate) || rate <= 0) return "—";
    if (Math.abs(rate - 1) < 0.001) return "1×";

    if (rate < 1) {
      const reciprocal = 1 / rate;
      if (Math.abs(reciprocal - Math.round(reciprocal)) < 0.01) {
        return `1/${Math.round(reciprocal)}×`;
      }
    }

    const rounded = Math.round(rate);
    const displayRate = Math.abs(rate - rounded) < 0.01
      ? String(rounded)
      : rate.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    return `${displayRate}×`;
  }

  async function refresh() {
    try {
      const response = await fetch("/api/simulation-rate", { cache: "no-store" });
      if (!response.ok) throw new Error("Telemetry unavailable");
      const state = await response.json();
      const settings = getSettings();
      const rateIs1x = Number.isFinite(Number(state.rate)) && Math.abs(Number(state.rate) - 1) < 0.001;
      const engineIsOffOrUnknown = state.connected && state.engine_off !== false;
      const rateIsAbove1x = Number.isFinite(Number(state.rate)) && Number(state.rate) > 1;
      const altitudeAgl = Number(state.altitude_agl_ft);
      const runwayDistance = Number(state.runway_distance_nm);
      const hasApproachData = state.altitude_agl_ft !== null && state.altitude_agl_ft !== undefined
        && state.runway_distance_nm !== null && state.runway_distance_nm !== undefined;
      const isFinalApproach = settings.finalApproachSafety === true
        && state.connected
        && hasApproachData
        && Number.isFinite(altitudeAgl) && altitudeAgl <= 2500
        && Number.isFinite(runwayDistance) && runwayDistance >= 0 && runwayDistance <= 8
        && altitudeAgl > 50;
      const shouldFlashWarning = isFinalApproach && rateIsAbove1x;
      reportSoundDecision(state, isFinalApproach, rateIsAbove1x);
      updateSoundLoop(shouldFlashWarning && state.warning_sound_enabled === true);
      const shouldHide = !shouldFlashWarning && ((settings.hideWhen1x && rateIs1x)
        || (settings.hideWhenEngineOff && engineIsOffOrUnknown));
      rateElement.classList.toggle("final-approach-warning", shouldFlashWarning);
      approachLabel.classList.toggle("is-active", isFinalApproach);
      approachLabel.style.opacity = isFinalApproach ? "1" : "0";
      approachLabel.setAttribute("aria-hidden", String(!isFinalApproach));
      const transparency = Math.min(95, Math.max(5, Number(settings.transparency) || 5));
      rateElement.textContent = state.connected && state.rate !== null
        ? formatRate(state.rate)
        : "—";
      // Keep the high-rate approach warning fully opaque, regardless of panel transparency.
      rateElement.style.opacity = shouldFlashWarning ? "1" : shouldHide ? "0" : String(1 - transparency / 100);
      rateElement.setAttribute("aria-hidden", String(shouldHide));
    } catch {
      updateSoundLoop(false);
      rateElement.textContent = "—";
      rateElement.classList.remove("final-approach-warning");
      approachLabel.classList.remove("is-active");
      approachLabel.style.opacity = "0";
      approachLabel.setAttribute("aria-hidden", "true");
      const transparency = Math.min(95, Math.max(5, Number(getSettings().transparency) || 5));
      rateElement.style.opacity = String(1 - transparency / 100);
      rateElement.setAttribute("aria-hidden", "false");
    }
  }

  refresh();
  window.setInterval(refresh, 1000);
})();
