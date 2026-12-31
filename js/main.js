import { GameEngine } from "./engine.js";
import {
  deleteAllStates,
  deleteState,
  listSaveSlots,
  loadState,
  saveState,
  importSaveJson,
  exportSaveCode,
  importSaveCode,
} from "./save-system.js";
import { serializeState, isDevicesUnlocked } from "./state.js";
import { getHotkeyAction } from "./hotkeys.js";
import { simulateOfflineProgressAsync } from "./offline-progress.js";
import { createTelemetryClient } from "./telemetry.js";
import { collectStartupAchievementNotifications, evaluateAchievements } from "./achievements.js";
import { createRenderer } from "./ui.js";
import { applyI18nAttributes, getLanguage, setLanguage, t, translateCopy, translateMessage } from "./i18n.js";

async function loadConfig() {
  if (globalThis.__TES_GAME_CONFIG__) {
    return globalThis.__TES_GAME_CONFIG__;
  }

  const response = await fetch("config/game-config.json");
  if (!response.ok) throw new Error("Game configuration could not be loaded.");
  return response.json();
}

function downloadFile(content, fileName, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function bindHotkeys(engine, renderer, isRecoveringOffline) {
  if (typeof window === "undefined") return;

  const isEditing = (target) => target?.matches?.("input, textarea, select") || target?.isContentEditable;
  document.addEventListener("focusin", (event) => {
    if (isEditing(event.target)) engine.clearAllHotkeys();
  });
  window.addEventListener("keydown", (event) => {
    if (isRecoveringOffline()) return;
    if (renderer?.isStoryOpen?.()) {
      renderer.handleStoryKey(event);
      return;
    }
    if (event.target?.id === "dev-password-input" && event.key === "Enter") {
      event.preventDefault();
      const input = event.target;
      const errEl = document.getElementById("dev-password-error");
      const res = engine.unlockDevMode(input.value ?? "");
      if (res?.ok) {
        if (renderer?.refreshDrawer) renderer.refreshDrawer();
        if (renderer?.render) renderer.render();
      } else if (errEl) {
        errEl.textContent = res?.reason || "Incorrect password.";
        errEl.style.display = "block";
      }
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (isEditing(event.target) || event.isComposing) {
      return;
    }

    if (renderer?.isNarrativeModalOpen?.()) {
      // Prevent held hotkeys or key repeat from accidentally dismissing a newly opened transmission
      const msSinceOpen = Date.now() - (renderer.getNarrativeOpenedAt?.() ?? 0);
      if (event.repeat || msSinceOpen < 350) {
        event.preventDefault();
        return;
      }
      if (event.key === "Escape") {
        const milestone = renderer.getActiveNarrativeMilestone?.();
        if (milestone !== "intro") {
          event.preventDefault();
          renderer.closeNarrativeModal?.(milestone);
          if (renderer?.render) renderer.render();
        }
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const primaryBtn = document.querySelector("#narrative-actions button");
        if (primaryBtn) {
          primaryBtn.click();
        }
        return;
      }
      return;
    }

    if (event.key === "Escape" && renderer?.isTutorialModalOpen?.()) {
      event.preventDefault();
      renderer.closeTutorialModal?.();
      return;
    }

    const action = getHotkeyAction(engine.state, event.key);
    if (action) {
      event.preventDefault();
      engine.setHotkeyState(action, true);
      if (renderer?.render) renderer.render();
    }
  });

  window.addEventListener("keyup", (event) => {
    if (isRecoveringOffline() || renderer?.isNarrativeModalOpen?.()) return;

    const action = getHotkeyAction(engine.state, event.key);
    if (action) {
      engine.setHotkeyState(action, false);
      if (renderer?.render) renderer.render();
    }
  });

  window.addEventListener("blur", () => {
    engine.clearAllHotkeys();
    document.querySelectorAll(".tes-mobile-hotkey-btn--held").forEach((b) => {
      b.classList.remove("tes-mobile-hotkey-btn--held");
    });
    if (!isRecoveringOffline() && renderer?.render) renderer.render();
  });

  // Mobile floating bottom hotkey bar (hold-to-repeat via pointer events)
  const appRoot = document.querySelector("#app");
  if (appRoot) {
    const releaseHotkeyBtn = (btn) => {
      if (!btn) return;
      const key = (btn.dataset.hotkey || "").toUpperCase();
      if (!key) return;
      if (btn.classList.contains("tes-mobile-hotkey-btn--held")) {
        btn.classList.remove("tes-mobile-hotkey-btn--held");
        engine.setHotkeyState(key, false, "mobile-hotkey");
        if (renderer?.render) renderer.render();
      }
    };

    // Press-and-hold Study buttons (desktop mouse + mobile touch, reusing continuousStudyTargets)
    const activeStudyHolds = new Map(); // pointerId -> { btn, target, timer, startedContinuous }
    const suppressedStudyClicks = new WeakMap(); // btn -> timestamp

    const stopStudyPointerHold = (pointerId) => {
      const hold = activeStudyHolds.get(pointerId);
      if (!hold) return;
      activeStudyHolds.delete(pointerId);
      if (hold.timer) clearTimeout(hold.timer);
      hold.btn?.classList?.remove("tes-study-btn--held");
      if (hold.startedContinuous) {
        engine.stopContinuousStudy(hold.target, "pointer");
      }
      if (renderer?.render) renderer.render();
    };

    const stopAllStudyPointerHolds = () => {
      for (const pointerId of Array.from(activeStudyHolds.keys())) {
        stopStudyPointerHold(pointerId);
      }
    };

    if (renderer) {
      renderer.stopStudyPointerHolds = stopAllStudyPointerHolds;
    }

    const isAnyBlockingModalOpen = () => Boolean(
      renderer?.isNarrativeModalOpen?.() ||
      renderer?.isStoryOpen?.() ||
      renderer?.isTutorialModalOpen?.() ||
      renderer?.getActiveDrawer?.() ||
      renderer?.getScienceController?.()?.isPlanning?.() ||
      renderer?.getChallengesController?.()?.hasOpenModal?.() ||
      globalThis.__TES_TELEMETRY__?.isModalOpen?.() ||
      document.querySelector("dialog[open]")
    );

    appRoot.addEventListener("pointerdown", (event) => {
      const mobileBtn = event.target.closest?.(".tes-mobile-hotkey-btn");
      if (mobileBtn) {
        if (mobileBtn.disabled) return;
        const key = (mobileBtn.dataset.hotkey || "").toUpperCase();
        if (!["A", "U", "R", "G", "T", "M"].includes(key)) return;
        if (typeof mobileBtn.setPointerCapture === "function") {
          try { mobileBtn.setPointerCapture(event.pointerId); } catch {}
        }
        mobileBtn.classList.add("tes-mobile-hotkey-btn--held");
        engine.setHotkeyState(key, true, "mobile-hotkey");
        if (renderer?.render) renderer.render();
        return;
      }

      const studyBtn = event.target.closest?.('[data-action="study-feature"]');
      if (!studyBtn || studyBtn.disabled) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (isAnyBlockingModalOpen()) return;
      const target = studyBtn.dataset.target;
      if (!["AImp", "AUpg", "ARec", "ARed"].includes(target)) return;
      if (target !== "AImp" && !engine.state.unlocks?.[target]) return;

      if (typeof studyBtn.setPointerCapture === "function") {
        try { studyBtn.setPointerCapture(event.pointerId); } catch {}
      }
      // Mark this button so the trailing click from pointerup won't enqueue a duplicate Study
      suppressedStudyClicks.set(studyBtn, Date.now());
      studyBtn.classList.add("tes-study-btn--held");

      // Immediately start the first Study once
      const started = engine.startManualStudy(target, 1, { source: "button" });
      if (!started) {
        studyBtn.classList.remove("tes-study-btn--held");
        return;
      }

      const holdState = { btn: studyBtn, target, timer: null, startedContinuous: false };
      holdState.timer = setTimeout(() => {
        holdState.timer = null;
        if (!activeStudyHolds.has(event.pointerId)) return;
        if (document.hidden || isAnyBlockingModalOpen() || (engine.state.ui?.activeTab || "energy") !== "energy" || (target !== "AImp" && !engine.state.unlocks?.[target])) {
          stopStudyPointerHold(event.pointerId);
          return;
        }
        holdState.startedContinuous = true;
        engine.startContinuousStudy(target, "pointer");
      }, 250);
      activeStudyHolds.set(event.pointerId, holdState);
      if (renderer?.render) renderer.render();
    });

    appRoot.addEventListener("pointerup", (event) => {
      releaseHotkeyBtn(event.target.closest?.(".tes-mobile-hotkey-btn"));
      stopStudyPointerHold(event.pointerId);
    });
    appRoot.addEventListener("pointercancel", (event) => {
      releaseHotkeyBtn(event.target.closest?.(".tes-mobile-hotkey-btn"));
      stopStudyPointerHold(event.pointerId);
    });
    appRoot.addEventListener("lostpointercapture", (event) => {
      releaseHotkeyBtn(event.target.closest?.(".tes-mobile-hotkey-btn"));
      stopStudyPointerHold(event.pointerId);
    });
    appRoot.addEventListener("contextmenu", (event) => {
      if (event.target.closest?.(".tes-mobile-hotkey-btn") || event.target.closest?.('[data-action="study-feature"]')) {
        event.preventDefault();
      }
    });

    window.addEventListener("pointerup", (event) => {
      stopStudyPointerHold(event.pointerId);
    });
    window.addEventListener("pointercancel", (event) => {
      stopStudyPointerHold(event.pointerId);
    });
    window.addEventListener("blur", () => {
      stopAllStudyPointerHolds();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stopAllStudyPointerHolds();
        engine.clearAllHotkeys();
      }
    });

    // Expose click-suppression check to bindActions
    appRoot.__tesConsumeSuppressedStudyClick = (btn) => {
      const ts = suppressedStudyClicks.get(btn);
      if (!ts) return false;
      suppressedStudyClicks.delete(btn);
      return Date.now() - ts < 10000;
    };
  }
}

function bindActions(app, engine, saveActions, config, renderer) {
  // Handle click actions
  app.addEventListener("click", (event) => {
    if (event.target && event.target.id === "narrative-overlay") {
      const msSinceOpen = Date.now() - (renderer?.getNarrativeOpenedAt?.() ?? 0);
      const milestone = renderer?.getActiveNarrativeMilestone?.();
      if (milestone && milestone !== "intro" && msSinceOpen >= 350) {
        if (renderer?.closeNarrativeModal) renderer.closeNarrativeModal(milestone);
        if (renderer?.render) renderer.render();
        return;
      }
    }

    const tutBtn = event.target.closest?.("[data-tut-action]");
    if (tutBtn) {
      const tAction = tutBtn.dataset.tutAction;
      if (tAction === "got-it" || tAction === "close") {
        renderer?.closeTutorialModal?.();
      } else if (tAction === "backdrop" && event.target === tutBtn) {
        renderer?.closeTutorialModal?.();
      } else if (tAction === "toggle-auto-open-tutorials") {
        return; // handled by change event below
      }
      return;
    }

    const mechBtn = event.target.closest?.("[data-mech-action]");
    if (mechBtn) {
      const mAction = mechBtn.dataset.mechAction;
      if (mAction === "select") {
        renderer?.selectMechanicsArticle?.(mechBtn.dataset.article);
      } else if (mAction === "toggle-sidebar") {
        renderer?.toggleMechanicsSidebar?.();
      } else if (mAction === "got-it") {
        renderer?.closeDrawer?.();
      } else if (mAction === "toggle-auto-open-tutorials") {
        return; // handled by change event below
      }
      return;
    }

    const target = event.target.closest("[data-action]");
    if (!target || target.disabled) return;

    const action = target.dataset.action;

    switch (action) {
      case "open-story":
        renderer?.openStory();
        break;
      case "close-story":
        if (target.id !== "story-overlay" || event.target === target) renderer?.closeStory();
        break;
      case "select-story":
        renderer?.selectStory(target.dataset.storyId);
        break;
      case "story-previous":
        renderer?.changeStoryPage(-1);
        break;
      case "story-next":
        renderer?.changeStoryPage(1);
        break;
      // 1. Navigation / Tabs
      case "set-tab": {
        const tab = target.dataset.tab || "energy";
        if (tab === "devices" && !isDevicesUnlocked(engine.state) && !engine.state.devMode) {
          break;
        }
        if (engine.state.ui.activeTab !== tab) {
          renderer?.stopStudyPointerHolds?.();
          engine.state.ui.activeTab = tab;
          if (tab === "devices") {
            if (engine.state.discovery && !engine.state.discovery.devicesVisited) {
              engine.state.discovery.devicesVisited = true;
              engine.state.discovery.devicesUnlocked = true;
              engine.save?.();
            }
            engine._emitMilestone?.("first_devices_visit", {});
          }
          try {
            renderer.render();
          } catch (err) {
            console.error("[Main] Error during tab switch render:", err);
          }
        }
        break;
      }

      // 1B. Mechanics Info Encyclopedia & Hint Controls
      case "open-mechanics": {
        const articleId = target.dataset.article || null;
        if (renderer?.openMechanics) renderer.openMechanics(articleId);
        window.__TES_TELEMETRY__?.track?.("drawer_open", { drawer: "mechanics", article: articleId || "" });
        break;
      }
      case "dismiss-hotkey-hint": {
        renderer?.dismissHotkeyHint?.();
        break;
      }
      case "toggle-guidance": {
        engine.toggleGuidanceExpanded();
        break;
      }
      case "toggle-milestones": {
        engine.toggleMilestonesExpanded?.();
        break;
      }

      // 2. Drawer & Modal Management
      case "open-drawer": {
        const drawer = target.dataset.drawer;
        if (drawer === "stats") {
          const isOwned = (((engine.state.devices?.statisticsDisplay?.owned ?? engine.state.devices?.statisticsDisplay) ?? 0) >= 1);
          const hasStats = Boolean(isOwned || engine.state.devMode);
          if (!hasStats) {
            return;
          }
        }
        if (renderer?.openDrawer) renderer.openDrawer(drawer);
        if (drawer) window.__TES_TELEMETRY__?.track?.("drawer_open", { drawer });
        break;
      }
      case "close-drawer": {
        if (target.classList.contains("tes-modal-overlay") && event.target !== target) break;
        if (renderer?.closeDrawer) renderer.closeDrawer();
        break;
      }
      case "open-modal": {
        if (renderer?.openDrawer) renderer.openDrawer(target.dataset.modal);
        break;
      }
      case "close-modal": {
        if (target.classList.contains("tes-modal-overlay") && event.target !== target) break;
        if (renderer?.closeDrawer) renderer.closeDrawer();
        break;
      }

      // Narrative Milestones
      case "advance-narrative":
        renderer?.advanceNarrativePage();
        break;
      case "close-narrative": {
        const milestone = target.dataset.milestone;
        if (renderer?.closeNarrativeModal) renderer.closeNarrativeModal(milestone);
        if (renderer?.render) renderer.render();
        break;
      }
      case "transition-narrative-coming-soon": {
        if (renderer?.transitionNarrativeComingSoon) renderer.transitionNarrativeComingSoon();
        break;
      }
      case "preview-narrative": {
        const milestone = target.dataset.milestone;
        if (milestone && renderer?.showNarrativeModal) {
          renderer.showNarrativeModal(milestone, true);
        }
        break;
      }
      case "preview-telemetry-modal": {
        window.__TES_TELEMETRY__?.openConsentModal?.({ isPreview: true, startStep: "dev-message" });
        break;
      }
      case "review-telemetry-details": {
        window.__TES_TELEMETRY__?.openConsentModal?.({ isPreview: false, startStep: "formal-consent" });
        break;
      }
      case "toggle-telemetry": {
        const tel = window.__TES_TELEMETRY__;
        if (!tel) break;
        if (tel.isEnabled()) {
          tel.revoke();
          if (renderer?.refreshDrawer) renderer.refreshDrawer();
        } else {
          tel.openConsentModal({ isPreview: false, startStep: "dev-message" });
        }
        break;
      }
      case "activate-synth-teaser": {
        if (renderer?.openSynthesisPlanning) {
          renderer.openSynthesisPlanning();
        }
        break;
      }
      case "open-synthesis-from-modal": {
        if (renderer?.closeNarrativeModal) renderer.closeNarrativeModal("energy100e9");
        if (renderer?.openSynthesisPlanning) renderer.openSynthesisPlanning();
        if (renderer?.render) renderer.render();
        break;
      }

      // 3. News Carousel Navigation
      case "news-prev": {
        if (renderer?.prevNews) renderer.prevNews();
        break;
      }
      case "news-next": {
        if (renderer?.nextNews) renderer.nextNews();
        break;
      }

      // 4. Info Popovers
      case "scroll-to-ml": {
        if ((engine.state.ui?.activeTab || "energy") !== "energy") {
          engine.state.ui.activeTab = "energy";
          if (renderer?.render) renderer.render();
        }
        const mlCard = document.querySelector("#ml-card") || document.querySelector(".tes-ml-card");
        if (mlCard?.scrollIntoView) {
          const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
          mlCard.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
        }
        break;
      }
      case "show-info": {
        if (renderer?.showInfo) renderer.showInfo(target.dataset.topic, target);
        break;
      }

      // 5. Algorithm Studies & Automation Toggles
      case "study-feature": {
        if (app.__tesConsumeSuppressedStudyClick?.(target)) {
          break;
        }
        const feat = target.dataset.target;
        const count = parseInt(target.dataset.count || "1", 10);
        const started = engine.startManualStudy(feat, count, { source: event.isTrusted !== false ? "button" : null });
        if (started && event.isTrusted !== false) {
          renderer?.recordManualStudyClick?.(feat);
        }
        break;
      }
      case "toggle-auto-study": {
        const feat = target.dataset.target;
        if (feat && engine.toggleAutoStudy) {
          engine.toggleAutoStudy(feat);
        }
        break;
      }
      case "claim-study-improve": {
        const feat = target.dataset.target;
        if (feat && engine.claimStudyImprove) {
          const success = engine.claimStudyImprove(feat);
          if (success) {
            const row = document.querySelector(`#study-row-${feat.toLowerCase()}`);
            if (row) {
              row.classList.remove("tes-study-row--improved");
              void row.offsetWidth;
              row.classList.add("tes-study-row--improved");
            }
            if (renderer?.render) renderer.render();
          }
        }
        break;
      }
      case "install-transistor": {
        const feat = target.dataset.target;
        if (feat && engine.installTransistor) {
          const success = engine.installTransistor(feat);
          if (success && renderer?.render) {
            renderer.render();
          }
        }
        break;
      }

      // 6. Device Category Filters
      case "set-device-filter": {
        const filter = target.dataset.filter || "all";
        engine.state.ui.deviceCategoryFilter = filter;
        engine.notify();
        break;
      }

      // 7. Element Purchases (General)
      case "buy-element": {
        const elementId = target.dataset.elementId;
        const count = parseInt(target.dataset.count || "1", 10);
        const success = engine.purchaseElement(elementId, count);
        if (!success) {
          const evalResult = engine.evaluateElement(elementId, count);
          if (evalResult?.reasons?.length > 0) {
            console.warn(`[UI] Purchase blocked for '${elementId}':`, evalResult.reasons.join(". "));
          }
        }
        break;
      }

      // 8. Machine Learning (Soft Reset)
      case "run-machine-learning": {
        engine.runMachineLearning();
        break;
      }

      // 9. Chips Reassignment
      case "reassign-chip": {
        const from = target.dataset.from;
        const to = target.dataset.to;
        const count = parseInt(target.dataset.count || "1", 10);
        engine.reassignChip(from, to, count);
        break;
      }

      // 10. Transistors Reassignment & Bulk Move Mode
      case "set-transistor-move-mode": {
        const rawMode = target.dataset.mode;
        const mode = rawMode === "max" ? "max" : Number(rawMode) === 10 ? 10 : 1;
        if (engine.setTransistorMoveMode) engine.setTransistorMoveMode(mode);
        if (renderer?.refreshDrawer) renderer.refreshDrawer();
        break;
      }
      case "reassign-transistor": {
        const from = target.dataset.from;
        const to = target.dataset.to;
        const rawCount = target.dataset.count || "1";
        const count = rawCount === "max" ? "max" : parseInt(rawCount, 10);
        engine.reassignTransistors(from, to, count);
        break;
      }

      // 11. Microprocessor Target
      case "rebalance-transistors": {
        if (engine.rebalanceTransistors) engine.rebalanceTransistors();
        break;
      }
      case "set-micro-target": {
        const microTarget = target.dataset.target;
        engine.setMicroprocessorTarget(microTarget);
        break;
      }

      // 12. Overclocker Activation
      case "activate-overclock": {
        engine.activateOverclocker(target.dataset.target || null);
        if (renderer?.refreshDrawer) renderer.refreshDrawer();
        break;
      }

      // 13. Power Cells & Migration Actions
      case "buy-power-cells": {
        const count = Number(target.dataset.count || 1);
        engine.purchasePowerCells(count);
        renderer?.render?.();
        break;
      }
      case "buy-max-power-cells": {
        engine.purchaseMaxPowerCells();
        renderer?.render?.();
        break;
      }
      case "dismiss-migration-notice": {
        engine.dismissMigrationNotice();
        document.getElementById("tes-migration-banner")?.remove();
        renderer?.render?.();
        break;
      }
      case "export-pre-migration-save": {
        const raw = engine.getPreMigrationBackupRaw();
        if (raw && typeof Blob !== "undefined" && typeof URL !== "undefined") {
          const blob = new Blob([raw], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "tes-pre-migration-backup.json";
          a.click();
          URL.revokeObjectURL(url);
        }
        break;
      }
      case "export-current-save": {
        const raw = serializeState(engine.state);
        if (raw && typeof Blob !== "undefined" && typeof URL !== "undefined") {
          const blob = new Blob([raw], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `tes-save-v${engine.state.saveVersion}.json`;
          a.click();
          URL.revokeObjectURL(url);
        }
        break;
      }
      case "trigger-import-save": {
        const inp = document.getElementById("tes-import-save-input");
        if (inp) {
          inp.value = "";
          inp.onchange = async () => {
            const file = inp.files?.[0];
            const statusEl = document.getElementById("tes-import-save-status");
            if (!file) return;
            try {
              const text = await file.text();
              const res = importSaveJson(text, engine.config, engine.developmentMode);
              if (!res.ok) {
                if (statusEl) {
                  statusEl.textContent = translateCopy`Import failed: ${translateMessage(res.error)}`;
                  statusEl.style.color = "var(--tes-danger)";
                  statusEl.style.display = "block";
                }
                return;
              }
              renderer?.resetStudySpeedFeedback();
              engine.state = res.state;
              engine.achievementNotifications.push(...evaluateAchievements(engine.state));
              engine.save();
              engine.chipTimers = {
                AImp: Number(res.state.devices?.chips?.timers?.AImp ?? 0),
                AUpg: Number(res.state.devices?.chips?.timers?.AUpg ?? 0),
                ARec: Number(res.state.devices?.chips?.timers?.ARec ?? 0),
                ARed: Number(res.state.devices?.chips?.timers?.ARed ?? 0),
              };
              engine.statResolver.invalidateCache();
              engine.notify();
              if (renderer?.closeDrawer) renderer.closeDrawer();
              if (renderer?.render) renderer.render();
            } catch (err) {
              if (statusEl) {
                statusEl.textContent = translateCopy`Import error: ${translateMessage(err?.message || err)}`;
                statusEl.style.color = "var(--tes-danger)";
                statusEl.style.display = "block";
              }
            }
          };
          inp.click();
        }
        break;
      }

      // 14. Facility Optimization / Setup Optimization (Hard Reset)
      case "perform-facility-optimization": {
        const success = engine.performFacilityOptimization();
        if (success) {
          if (renderer?.closeDrawer) renderer.closeDrawer();
          if (renderer?.render) renderer.render();
        }
        break;
      }

      // 15. Dev Mode Password Gate, Cheats & Live Config Editor
      case "unlock-dev-mode": {
        const input = document.getElementById("dev-password-input");
        const errEl = document.getElementById("dev-password-error");
        const res = engine.unlockDevMode(input?.value ?? "");
        if (res?.ok) {
          if (renderer?.refreshDrawer) renderer.refreshDrawer();
          if (renderer?.render) renderer.render();
        } else if (errEl) {
          errEl.textContent = res?.reason || "Incorrect password.";
          errEl.style.display = "block";
        }
        break;
      }
      case "lock-dev-mode": {
        engine.lockDevMode();
        if (renderer?.refreshDrawer) renderer.refreshDrawer();
        if (renderer?.render) renderer.render();
        break;
      }
      case "toggle-dev-mode": {
        engine.toggleDevMode();
        break;
      }
      case "apply-dev-config": {
        const drawerEl = document.getElementById("tes-drawers-container");
        const inputs = drawerEl ? drawerEl.querySelectorAll("[data-dev-cfg-path]") : [];
        const patch = {};
        for (const inp of inputs) {
          const pathStr = inp.dataset.devCfgPath;
          if (!pathStr) continue;
          if (inp.type === "checkbox") {
            patch[pathStr] = inp.checked;
          } else {
            const v = Number(inp.value);
            if (Number.isFinite(v)) patch[pathStr] = v;
          }
        }
        const res = engine.applyDevConfigOverrides(patch);
        const statusEl = document.getElementById("dev-cfg-status");
        if (statusEl) {
          statusEl.textContent = res.ok
            ? `Applied (${res.count} override${res.count === 1 ? "" : "s"} active).`
            : (res.reason || "Failed.");
          statusEl.style.color = res.ok ? "var(--tes-teal)" : "var(--tes-danger)";
        }
        if (res.ok && renderer?.render) renderer.render();
        break;
      }
      case "reset-dev-config": {
        const res = engine.resetDevConfigOverrides();
        if (res.ok) {
          if (renderer?.refreshDrawer) renderer.refreshDrawer();
          if (renderer?.render) renderer.render();
        }
        break;
      }
      case "copy-dev-config-json": {
        const payload = JSON.stringify({ devices: engine.config.devices, science: { perks: { s8NeuralBasePer10Transistors: engine.config.science?.perks?.s8NeuralBasePer10Transistors }, powerCells: { decayRate: engine.config.science?.powerCells?.decayRate } }, dataXP: { machineLearning: { latePressureFactor: engine.config.dataXP?.machineLearning?.latePressureFactor } } }, null, 2);
        navigator.clipboard?.writeText?.(payload);
        const statusEl = document.getElementById("dev-cfg-status");
        if (statusEl) {
          statusEl.textContent = "Config JSON copied to clipboard.";
          statusEl.style.color = "var(--tes-cyan)";
        }
        break;
      }
      case "add-energy": {
        const amount = parseFloat(target.dataset.amount || "1e-9");
        engine.addEnergy(amount);
        break;
      }
      case "zero-energy": {
        engine.setEnergy(0);
        break;
      }
      case "add-afeature": {
        const feat = target.dataset.target;
        const count = parseInt(target.dataset.count || "12", 10);
        engine.addAFeature(feat, count);
        break;
      }
      case "add-comp-level": {
        engine.addComputerLevel(1);
        break;
      }
      case "set-speed": {
        const speed = parseFloat(target.dataset.speed || "1");
        engine.setGameSpeed(speed);
        break;
      }
      case "move-to-synthesis": {
        if (engine.moveToNearSynthesis && engine.moveToNearSynthesis()) {
          if (renderer?.render) renderer.render();
        }
        break;
      }
      case "quicksave": {
        engine.quicksave();
        break;
      }
      case "restore-quicksave": {
        renderer?.resetStudySpeedFeedback();
        engine.restoreQuicksave();
        break;
      }
      case "set-autosave-interval": {
        const rawVal = target.value !== "" && target.value != null ? target.value : target.dataset.seconds;
        const sec = parseInt(rawVal ?? "5", 10);
        if (engine.setAutosaveInterval && engine.setAutosaveInterval(sec)) {
          if (renderer?.refreshDrawer) renderer.refreshDrawer();
        }
        break;
      }
      case "copy-save-code": {
        const statusEl = document.getElementById("tes-import-save-status");
        const codeInput = document.getElementById("tes-save-code-input");
        try {
          const code = exportSaveCode(engine.state);
          if (codeInput) codeInput.value = code;
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(code).then(() => {
              if (statusEl) {
                statusEl.textContent = translateCopy`Save code copied (${(code.length / 1024).toFixed(1)} KB).`;
                statusEl.style.color = "var(--tes-teal)";
                statusEl.style.display = "block";
              }
            }).catch(() => {
              if (codeInput) { codeInput.focus(); codeInput.select(); }
              if (statusEl) {
                statusEl.textContent = translateCopy("Save code generated in the box below — press Ctrl+C to copy.");
                statusEl.style.color = "var(--tes-cyan)";
                statusEl.style.display = "block";
              }
            });
          } else {
            if (codeInput) { codeInput.focus(); codeInput.select(); }
            if (statusEl) {
              statusEl.textContent = translateCopy("Save code generated in the box below — press Ctrl+C to copy.");
              statusEl.style.color = "var(--tes-cyan)";
              statusEl.style.display = "block";
            }
          }
        } catch (err) {
          if (statusEl) {
            statusEl.textContent = translateCopy`Save code export failed: ${translateMessage(err?.message || err)}`;
            statusEl.style.color = "var(--tes-danger)";
            statusEl.style.display = "block";
          }
        }
        break;
      }
      case "import-save-code": {
        const statusEl = document.getElementById("tes-import-save-status");
        const codeInput = document.getElementById("tes-save-code-input");
        const rawCode = codeInput?.value ?? "";
        const res = importSaveCode(rawCode, config, engine.developmentMode);
        if (!res.ok) {
          if (statusEl) {
            statusEl.textContent = translateCopy`Import failed: ${translateMessage(res.error)}`;
            statusEl.style.color = "var(--tes-danger)";
            statusEl.style.display = "block";
          }
          break;
        }
        renderer?.resetStudySpeedFeedback();
        engine.state = res.state;
        engine.achievementNotifications.push(...evaluateAchievements(engine.state));
        engine.save();
        engine.chipTimers = {
          AImp: Number(res.state.devices?.chips?.timers?.AImp ?? 0),
          AUpg: Number(res.state.devices?.chips?.timers?.AUpg ?? 0),
          ARec: Number(res.state.devices?.chips?.timers?.ARec ?? 0),
          ARed: Number(res.state.devices?.chips?.timers?.ARed ?? 0),
        };
        engine.statResolver.invalidateCache();
        engine.notify();
        if (renderer?.closeDrawer) renderer.closeDrawer();
        if (renderer?.render) renderer.render();
        break;
      }
      case "set-notation": {
        const notation = target.dataset.notation || target.value;
        if (notation && engine.getNotation?.() !== notation) {
          engine.setNotation(notation);
          if (renderer?.refreshDrawer) renderer.refreshDrawer();
          renderer.render();
        }
        break;
      }
      case "set-theme": {
        const theme = target.dataset.theme || target.value;
        if (theme && engine.setTheme && engine.setTheme(theme)) {
          applyDocumentTheme(theme);
          if (renderer?.refreshDrawer) renderer.refreshDrawer();
        }
        break;
      }
      case "reset-all": {
        const confirmed = window.confirm(
          translateCopy("Delete all simulation progress? This cannot be undone.")
        );
        if (confirmed) {
          renderer?.stopStudyPointerHolds?.();
          const result = engine.resetAllProgress();
          if (!result?.ok) {
            window.alert(translateCopy`Could not wipe progress: ${translateMessage(result?.error) || "storage error"}`);
          } else if (renderer?.closeDrawer) renderer.closeDrawer();
        }
        break;
      }

      // 16. Audit Log Data Export
      case "export-csv": {
        const csv = engine.exportAuditLogsCSV();
        downloadFile(csv, `tes-audit-${Date.now()}.csv`, "text/csv");
        break;
      }
      case "export-json": {
        const json = engine.exportAuditLogsJSON();
        downloadFile(json, `tes-audit-${Date.now()}.json`, "application/json");
        break;
      }
      case "clear-audit": {
        engine.state.auditLogs = [];
        if (renderer?.refreshDrawer) renderer.refreshDrawer();
        engine.notify();
        break;
      }
    }
  });

  // Handle live search input inside Mechanics Info encyclopedia
  app.addEventListener("input", (event) => {
    if (event.target?.id === "mech-search-input") {
      renderer?.setMechanicsSearch?.(event.target.value ?? "");
    }
  });

  // Handle change actions (checkboxes & selects)
  app.addEventListener("change", (event) => {
    const tutToggle = event.target.closest?.('[data-tut-action="toggle-auto-open-tutorials"]');
    if (tutToggle) {
      renderer?.setAutoOpenTutorials?.(!tutToggle.checked);
      return;
    }
    const mechToggle = event.target.closest?.('[data-mech-action="toggle-auto-open-tutorials"]');
    if (mechToggle) {
      renderer?.setAutoOpenTutorials?.(!mechToggle.checked);
      return;
    }
    const target = event.target.closest("[data-action]");
    if (!target) return;

    const action = target.dataset.action;
    if (action === "toggle-filter-added") {
      engine.state.ui.showAdded = target.checked;
      engine.notify();
    } else if (action === "toggle-filter-unavailable") {
      engine.state.ui.showUnavailable = target.checked;
      engine.notify();
    } else if (action === "set-language") {
      const lang = target.value;
      if (lang && renderer?.setLanguage) {
        renderer.setLanguage(lang);
      }
    } else if (action === "toggle-auto-open-tutorials") {
      renderer?.setAutoOpenTutorials?.(Boolean(target.checked));
    } else if (action === "set-notation") {
      const notation = target.value;
      if (notation && engine.getNotation?.() !== notation) {
        engine.setNotation(notation);
        if (renderer?.refreshDrawer) renderer.refreshDrawer();
        renderer.render();
      }
    } else if (action === "set-overclock-target") {
      if (engine.setMicroprocessorTarget(target.value)) renderer.refreshDrawer();
    } else if (action === "set-hotkey-layout") {
      if (engine.setHotkeyLayout(target.value)) renderer.refreshDrawer();
    } else if (action === "remap-hotkey") {
      const accepted = engine.remapHotkey(target.dataset.hotkeyAction, target.value.trim().toUpperCase());
      if (accepted) renderer.refreshDrawer();
      else {
        target.value = engine.state.settings.hotkeys.custom[target.dataset.hotkeyAction];
        const status = app.querySelector("#hotkey-settings-status");
        if (status) status.textContent = t("hotkeys.invalid", null, "Choose an unused letter from A to Z.");
      }
    } else if (action === "set-offline-accuracy") {
      engine.setOfflineAccuracy(target.value);
    } else if (action === "set-theme") {
      const theme = target.value;
      if (theme && engine.setTheme && engine.setTheme(theme)) {
        applyDocumentTheme(theme);
        if (renderer?.refreshDrawer) renderer.refreshDrawer();
      }
    } else if (action === "toggle-mobile-hotkeys") {
      if (engine.setShowMobileHotkeys) {
        engine.setShowMobileHotkeys(Boolean(target.checked));
        if (renderer?.refreshDrawer) renderer.refreshDrawer();
        if (renderer?.render) renderer.render();
      }
    }
  });
}

function applyDocumentTheme(theme) {
  if (typeof document === "undefined" || !document.documentElement) return;
  const safe = ["default", "obsidian", "matrix"].includes(theme) ? theme : "default";
  if (safe === "default") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", safe);
  }
}

async function recoverOfflineState(state, config, options) {
  const started = performance.now();
  const percentFormat = new Intl.NumberFormat(getLanguage(), { style: "percent" });
  let dialog;
  let bar;
  let label;
  let shownPercent = -1;
  try {
    return await simulateOfflineProgressAsync(state, config, {
      ...options,
      onProgress(fraction) {
        if (!dialog) {
          if (performance.now() - started < 150) return;
          dialog = document.createElement("dialog");
          dialog.className = "tes-modal tes-offline-progress";
          dialog.setAttribute("aria-labelledby", "offline-progress-title");
          dialog.innerHTML = `
            <h2 id="offline-progress-title" class="tes-modal-title">${t("offline.progress", null, "Simulating offline progression…")}</h2>
            <progress aria-labelledby="offline-progress-title" max="1"></progress>
            <span class="muted tabular" aria-hidden="true"></span>
          `;
          dialog.addEventListener("cancel", (event) => event.preventDefault());
          document.body.append(dialog);
          bar = dialog.querySelector("progress");
          label = dialog.querySelector("span");
          dialog.showModal();
        }
        const percent = Math.floor(fraction * 100);
        if (shownPercent !== percent) {
          shownPercent = percent;
          bar.value = percent / 100;
          label.textContent = percentFormat.format(bar.value);
        }
      },
    });
  } finally {
    dialog?.remove();
  }
}

async function start() {
  const app = document.querySelector("#app");
  const query = new URLSearchParams(window.location.search);
  const developmentMode = query.get("dev") === "1";
  const initialTab = query.get("tab");
  const initialDrawer = query.get("drawer");

  function showLoadFailure(error) {
    window.clearTimeout(window.__TES_BOOT_TIMEOUT__);
    console.error(error);
    if (!app) return;
    app.innerHTML = `
      <section class="screen screen--centered">
        <div class="panel panel--narrative">
          <p class="eyebrow eyebrow--warning">${translateCopy("BOOT FAILURE")}</p>
          <h1>${translateCopy("The facility did not respond.")}</h1>
          <p>${translateMessage(error.message) || translateCopy("An error occurred while loading the game.")}</p>
          <pre></pre>
        </div>
      </section>
    `;
    app.querySelector("pre").textContent = error.stack || "";
  }

  function applyBootLanguage(language) {
    setLanguage(language);
    applyI18nAttributes(app);
    window.__TES_BOOT_DELAY_MESSAGE__ = translateCopy(
      "Boot is taking longer than expected. Verify that all project files are present, then reload.",
    );
  }
  applyBootLanguage(getLanguage());

  try {
    const config = await loadConfig();
    const state = loadState(config, developmentMode, { fallbackLanguage: getLanguage() });
    applyBootLanguage(state.settings.language);
    if (initialTab && ["energy", "devices", "science", "particles"].includes(initialTab)) {
      state.ui.activeTab = initialTab;
    }

    let saveSuppressed = false;
    if (query.get("demo") === "1") {
      saveSuppressed = true;
      state.energy = big("125.4e-6");
      state.peakEnergy = big("125.4e-6");
      state.computerLevel = 3;
      state.algorithms.AImp = { owned: 48, produced: 120 };
      state.algorithms.AUpg = { owned: 4, produced: 6 };
      state.devices.capacitors = 2;
      state.devices.chips.owned = 1;
      state.devices.chips.allocations = { AImp: 1, AUpg: 0, ARec: 0 };
      state.devices.chips.enabled = { AImp: true, AUpg: true, ARec: true };
      state.devices.microprocessor.owned = 0;
      state.devices.crcGadget.owned = 1;
      state.devices.transistorBoard.owned = true;
      state.devices.transistorsPurchased = 4;
      state.devices.transistorAllocations = { AImp: 2, AUpg: 2, ARec: 0 };
      state.devices.overclocker.owned = 1;
      state.unlocks.chips = true;
      state.unlocks.transistorBoard = true;
      state.unlocks.crcGadget = true;
      state.unlocks.microprocessor = true;
      state.unlocks.overclocker = true;
      state.unlocks.capacitor = true;
      if (query.get("skipIntro") === "1") {
        state.narrative.introCompleted = true;
      }

      // Study Improves initial demo state
      state.studyImproves = {
        AImp: { completions: 40, claimed: 0 },
        AUpg: { completions: 0, claimed: 0 },
        ARec: { completions: 0, claimed: 0 },
        ARed: { completions: 0, claimed: 0 },
      };

      const scenario = query.get("scenario");
      if (scenario === "improve-unavailable") {
        state.algorithms.AImp.owned = 10;
        state.studyImproves.AImp = { completions: 10, claimed: 0 };
      } else if (scenario === "transistor-disabled") {
        state.energy = big("0");
      } else if (scenario === "data-cap") {
        state.algorithms.AImp = { owned: 10000, produced: 10000 };
        state.devices.ram = { owned: 5 };
        state.unlocks.ram = true;
      } else if (scenario === "energy-advanced") {
        state.energy = big("50e9");
        state.peakEnergy = big("50e9");
      } else if (scenario === "so-card") {
        state.computerLevel = 6;
      } else if (scenario === "so-modal") {
        state.computerLevel = 6;
        setTimeout(() => {
          if (renderer?.openDrawer) renderer.openDrawer("fo-confirm");
        }, 80);
      } else if (scenario === "synth-ready") {
        state.narrative.introCompleted = true;
        state.narrative.energy100e9Completed = true;
        state.narrative.synthTeaserUnlocked = true;
        state.narrative.iAmSpeedNotified = true;
        state.science.records.devTaintedRun = true;
        state.energy = big("5e13");
        state.peakEnergy = big("5e13");
      } else if (scenario === "science-readonly") {
        state.narrative.introCompleted = true;
        state.narrative.energy100e9Completed = true;
        state.narrative.synthTeaserUnlocked = true;
        state.science.unlocked = true;
        state.science.totalSp = 15;
        state.science.synthesisCount = 3;
        state.science.quarks = big("2500");
        state.science.lifetimeQuarks = big("2500");
        state.science.activePerks = ["root", "a1", "a2", "a3", "s1", "s2", "e1", "e2", "q1", "q2"];
        state.ui.activeTab = "science";
      } else if (scenario === "science-planning") {
        state.narrative.introCompleted = true;
        state.narrative.energy100e9Completed = true;
        state.narrative.synthTeaserUnlocked = true;
        state.narrative.iAmSpeedNotified = true;
        state.science.records.devTaintedRun = true;
        state.energy = big("1e22");
        state.peakEnergy = big("1e22");
        state.science.unlocked = true;
        state.science.totalSp = 10;
        state.science.synthesisCount = 2;
        state.science.quarks = big("500");
        state.science.lifetimeQuarks = big("500");
        state.science.activePerks = ["root", "s1", "e1", "a1"];
        setTimeout(() => {
          renderer?.openSynthesisPlanning?.();
        }, 80);
      } else if (scenario === "science-automation") {
        state.narrative.introCompleted = true;
        state.science.unlocked = true;
        state.science.totalSp = 25;
        state.science.synthesisCount = 4;
        state.science.quarks = big("1e8");
        state.science.lifetimeQuarks = big("1e8");
        state.science.activePerks = ["root", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "a10", "a11", "a12", "s12"];
        state.devices.transistorsPurchased = 10;
        state.devices.transistorAllocations = { AImp: 4, AUpg: 3, ARec: 2, ARed: 1 };
        state.unlocks.ARec = true;
        state.unlocks.ARed = true;
        state.ui.activeTab = "science";
        setTimeout(() => {
          renderer?.getScienceController?.()?.setSubtab("automation");
        }, 80);
      } else if (scenario === "overclock-active") {
        state.narrative.introCompleted = true;
        state.devices.microprocessor.owned = 1;
        state.devices.overclocker.owned = 1;
        state.devices.transistorsPurchased = 10;
        state.devices.transistorAllocations = { AImp: 10, AUpg: 0, ARec: 0, ARed: 0 };
        setTimeout(() => {
          engine.activateOverclocker("AImp");
          engine.tick(1.5);
          renderer?.openDrawer?.("overclock");
        }, 80);
      } else if (scenario === "stats-science") {
        state.narrative.introCompleted = true;
        state.devices.statisticsDisplay.owned = 1;
        state.science.unlocked = true;
        state.science.totalSp = 25;
        state.science.synthesisCount = 2;
        state.science.quarks = big("1.2e12");
        state.science.lifetimeQuarks = big("1.5e12");
        state.science.activePerks = ["root", "a1", "s1", "e1", "q1", "q2"];
        state.science.history = [
          {
            id: "syn-2",
            atGameTime: 420,
            duration: 185,
            timeTo100e9: 12.4,
            finalEnergy: "5e18",
            peakEnergy: "6e18",
            mlCount: 14,
            soCount: 4,
            spGained: 12,
            quarksGained: "5e7",
            previousBuild: ["root", "s1", "e1"],
            newBuild: ["root", "a1", "s1", "e1", "q1", "q2"],
            rulesetVersion: "science-era-v1",
          },
        ];
        state.stats.automation.cyclesExecuted = 412;
        state.stats.automation.autoBuyActions = 58;
        state.stats.automation.autoBuyUnits = 114;
        state.stats.overclocker.totalActivations = 3;
        state.stats.overclocker.totalActiveSeconds = 22.5;
        state.stats.overclocker.totalTransistorsConsumed = 24;
        setTimeout(() => {
          renderer?.openDrawer?.("stats");
        }, 80);
      } else if (scenario === "particles-unlocked") {
        state.narrative.introCompleted = true;
        state.science.unlocked = true;
        state.science.totalSp = 45;
        state.science.synthesisCount = 6;
        state.science.milestone1e62Reached = true;
        state.science.milestone1e62Time = 1840;
        state.science.particlesUnlocked = true;
        state.science.activePerks = ["root", "q1", "q2", "gen"];
        state.ui.activeTab = "particles";
      }
    }

    window.clearTimeout(window.__TES_BOOT_TIMEOUT__);

    const previouslyUnlockedAchievements = new Set(Object.keys(state.achievements ?? {}));
    applyDocumentTheme(state.settings.theme);
    const offlineSummary = await recoverOfflineState(state, config, { developmentMode });
    if (offlineSummary.simulatedSeconds > 0 && !saveSuppressed) saveState(state, developmentMode);
    const engine = new GameEngine({ state, config, developmentMode });
    engine.achievementNotifications = collectStartupAchievementNotifications(
      previouslyUnlockedAchievements, engine.state.achievements, engine.achievementNotifications,
    );
    const renderer = createRenderer(app, engine);
    const telemetry = createTelemetryClient(engine, config);
    if (typeof window !== "undefined") {
      window.__TES_ENGINE__ = engine;
      window.__TES_RENDERER__ = renderer;
      window.__TES_TELEMETRY__ = telemetry;
    }
    telemetry.init();

    bindActions(
      app,
      engine,
      {
        saveNow: () => engine.save(),
        resetAll: () => engine.resetAllProgress(),
      },
      config,
      renderer
    );

    let recoveringOffline = false;
    let recoveryFailed = false;
    bindHotkeys(engine, renderer, () => recoveringOffline || recoveryFailed);

    engine.subscribe(() => {
      try {
        applyDocumentTheme(engine.getTheme?.() ?? "default");
        renderer.render();
      } catch (err) {
        console.error("[Main] Error in engine subscription render:", err);
      }
    });
    try {
      applyDocumentTheme(engine.getTheme?.() ?? "default");
      renderer.render();
    } catch (err) {
      console.error("[Main] Error during initial render:", err);
    }

    const minOfflineModalSeconds = Number(config.offlineProgress?.minModalSeconds ?? 90);
    if (initialDrawer && renderer?.openDrawer) {
      renderer.openDrawer(initialDrawer);
    } else if (offlineSummary && offlineSummary.simulatedSeconds >= minOfflineModalSeconds && renderer?.openDrawer) {
      renderer.openDrawer("offline");
    }

    let previousTime = performance.now();
    let previousRender = previousTime;
    let previousSave = previousTime;
    let lastActiveAt = Date.now();

    async function recoverInSession(now) {
      if (recoveringOffline || recoveryFailed) return;
      recoveringOffline = true;
      app.inert = true;
      try {
        const previousAchievements = new Set(Object.keys(engine.state.achievements ?? {}));
        engine.syncChipTimers();
        const summary = await recoverOfflineState(engine.state, config, { developmentMode, now, since: lastActiveAt });
        engine.chipTimers = { ...engine.state.devices.chips.timers };
        engine.achievementNotifications = collectStartupAchievementNotifications(
          previousAchievements, engine.state.achievements, engine.achievementNotifications,
        );
        engine.statResolver.invalidateCache();
        renderer.resetStudySpeedFeedback();
        if (summary.simulatedSeconds >= minOfflineModalSeconds && !renderer.getActiveDrawer?.()) {
          renderer.openDrawer("offline");
        }
        if (!saveSuppressed) engine.save();
        renderer.render();
        lastActiveAt = Date.now();
        previousTime = previousRender = previousSave = performance.now();
      } catch (error) {
        recoveryFailed = true;
        showLoadFailure(error);
      } finally {
        recoveringOffline = false;
        app.inert = false;
      }
    }

    function frame(now) {
      if (recoveryFailed) return;
      if (recoveringOffline || document.hidden) {
        window.requestAnimationFrame(frame);
        return;
      }
      if (renderer?.isNarrativeModalOpen?.()) {
        previousTime = now;
        lastActiveAt = Date.now();
        if (now - previousRender >= (config.timing?.renderIntervalMs ?? 50)) {
          try {
            renderer.render();
          } catch (err) {
            console.error("[Main] Error during narrative modal render:", err);
          }
          previousRender = now;
        }
        window.requestAnimationFrame(frame);
        return;
      }

      const rawDelta = (now - previousTime) / 1000;
      previousTime = now;

      if (rawDelta > 3.0) {
        void recoverInSession(Date.now());
        window.requestAnimationFrame(frame);
        return;
      }
      const deltaSeconds = Math.min(rawDelta, config.timing?.maximumTickSeconds ?? 1.0);
      engine.tick(deltaSeconds);
      lastActiveAt = Date.now();

      if (now - previousRender >= (config.timing?.renderIntervalMs ?? 50)) {
        try {
          renderer.render();
          telemetry.trackStateChanges(engine.state);
          // Show 2-step telemetry opt-in ONCE after player finishes Intro (never during narrative modals)
          if (
            !saveSuppressed &&
            engine.state.narrative?.introCompleted &&
            !renderer.isNarrativeModalOpen?.() &&
            !renderer.isStoryOpen?.() &&
            !renderer.isTutorialModalOpen?.() &&
            !renderer.getActiveDrawer?.() &&
            !renderer.getScienceController?.()?.isPlanning() &&
            !renderer.getChallengesController?.()?.hasOpenModal() &&
            !telemetry.isModalOpen() &&
            telemetry.getConsentStatus() === "undecided"
          ) {
            telemetry.openConsentModal({ isPreview: false, startStep: "dev-message" });
          }
        } catch (err) {
          console.error("[Main] Error during tick render:", err);
        }
        previousRender = now;
      }

      const autosaveSec = engine.getAutosaveInterval ? engine.getAutosaveInterval() : (engine.state.settings?.autosaveIntervalSeconds ?? 5);
      if (autosaveSec > 0 && now - previousSave >= autosaveSec * 1000) {
        if (!saveSuppressed) {
          engine.save();
        }
        previousSave = now;
      }

      window.requestAnimationFrame(frame);
    }

    function saveBeforeLeaving() {
      if (saveSuppressed || recoveringOffline || recoveryFailed || Date.now() - lastActiveAt >= 3000) return;
      engine.save();
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        saveBeforeLeaving();
      } else if (!recoveringOffline && !recoveryFailed) {
        const now = Date.now();
        if (now - lastActiveAt >= 3000) {
          void recoverInSession(now);
        } else {
          lastActiveAt = now;
          previousTime = performance.now();
        }
      }
    });

    window.addEventListener("pagehide", saveBeforeLeaving);
    window.addEventListener("beforeunload", saveBeforeLeaving);

    window.requestAnimationFrame(frame);
  } catch (error) {
    showLoadFailure(error);
  }
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  start();
}
