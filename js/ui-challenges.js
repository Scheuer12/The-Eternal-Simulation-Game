/**
 * ui-challenges.js
 * Challenges Tab UI (Energy Challenges EC01–EC09), Start/Abandon/Terminal Modals,
 * Compact Persistent Active-Challenge Banner (timer strictly on EC09 only),
 * 5 Device Presets Panel (EC01 reward), and Automatic Study Levels Toggle (EC06 reward).
 *
 * 100% US English UI.
 */

import { formatNumber } from "./numeric.js";
import {
  CHALLENGE_TIERS,
  ENERGY_CHALLENGES,
  CHALLENGE_MAP,
  CHALLENGE_START_WARNING,
  getChallengeGoalText,
  getChallengeUnlockRequirementSp,
  getChallengeStatus,
  getActiveChallenge,
  getChallengeProgressInfo,
  formatChallengeClock,
} from "./challenges.js";
import {
  STUDY_TIE_BREAK,
  computePresetAllocation,
} from "./automation-controller.js";
import { hasSciencePerk } from "./science-tree.js";

function escapeChHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function createChallengesController(engine, rootContainer) {
  let pendingStartId = null;
  let abandonConfirmOpen = false;
  let bound = false;

  function openStartModal(challengeId) {
    if (getActiveChallenge(engine.state)) return;
    const def = CHALLENGE_MAP.get(challengeId);
    if (!def) return;
    pendingStartId = challengeId;
    abandonConfirmOpen = false;
    renderModals();
    // Initial focus strictly on Cancel button (spec requirement)
    const cancelBtn = rootContainer.querySelector("#ch-modal-cancel");
    if (cancelBtn) cancelBtn.focus();
  }

  function closeStartModal() {
    pendingStartId = null;
    abandonConfirmOpen = false;
    renderModals();
  }

  function openAbandonModal() {
    if (!getActiveChallenge(engine.state)) return;
    abandonConfirmOpen = true;
    pendingStartId = null;
    renderModals();
    const cancelBtn = rootContainer.querySelector("#ch-abandon-cancel");
    if (cancelBtn) cancelBtn.focus();
  }

  function renderActiveBanner() {
    const bannerEl = rootContainer.querySelector("#ch-active-banner");
    if (!bannerEl) return;
    const active = getActiveChallenge(engine.state);
    if (!active) {
      bannerEl.style.display = "none";
      bannerEl.innerHTML = "";
      return;
    }
    const info = getChallengeProgressInfo(engine.state, active, engine.config);
    const clockHtml = active.isTimed
      ? `<span class="ch-banner-clock tabular" data-ch-clock="1">Time left: ${formatChallengeClock(info.remainingSeconds ?? 0)}</span>`
      : "";
    const warnHtml = info.warning
      ? `<span class="ch-banner-warn">${escapeChHtml(info.warning)}</span>`
      : "";

    bannerEl.style.display = "flex";
    bannerEl.innerHTML = `
      <div class="ch-banner-main">
        <span class="ch-banner-badge">ACTIVE · ${escapeChHtml(active.code)}</span>
        <strong class="ch-banner-name">${escapeChHtml(active.name)}</strong>
        <span class="ch-banner-goal">${escapeChHtml(info.label)}</span>
        ${clockHtml}
        ${warnHtml}
      </div>
      <div class="ch-banner-actions">
        <button type="button" class="btn-utility btn-sm" data-action="set-tab" data-tab="challenges">Details</button>
        <button type="button" class="btn-utility btn-sm ch-btn-danger" data-ch-action="open-abandon">Abandon</button>
      </div>
    `;
  }

  function updateBannerClockOnly() {
    const active = getActiveChallenge(engine.state);
    if (!active || !active.isTimed) return;
    const clockEl = rootContainer.querySelector("[data-ch-clock='1']");
    if (!clockEl) return;
    const info = getChallengeProgressInfo(engine.state, active, engine.config);
    clockEl.textContent = `Time left: ${formatChallengeClock(info.remainingSeconds ?? 0)}`;
  }

  function renderTab() {
    const tabEl = rootContainer.querySelector("#tab-challenges");
    if (!tabEl) return;
    const state = engine.state;
    const config = engine.config;
    const activeCh = getActiveChallenge(state);
    const totalSp = Math.max(0, Math.floor(state.science?.totalSp ?? 0));

    const tierBlocks = CHALLENGE_TIERS.map((tier) => {
      const reqSp = getChallengeUnlockRequirementSp(ENERGY_CHALLENGES.find((c) => c.tier === tier.tier), config);
      const unlocked = totalSp >= reqSp;
      const cards = ENERGY_CHALLENGES.filter((c) => c.tier === tier.tier)
        .map((ch) => {
          const status = getChallengeStatus(state, ch, config);
          const goalText = getChallengeGoalText(ch, config);
          const stat = state.challenges?.stats?.[ch.id];
          const progress = status === "active" ? getChallengeProgressInfo(state, ch, config) : null;
          const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);

          let actionHtml = "";
          if (status === "active") {
            actionHtml = `<button type="button" class="btn-secondary btn-sm ch-btn-danger" data-ch-action="open-abandon">Abandon</button>`;
          } else if (status === "completed") {
            const perkLinkHtml = ch.perkLink
              ? `<button type="button" class="btn-utility btn-sm" data-ch-action="jump-perk" data-perk-id="${ch.perkLink}">View ${escapeChHtml(ch.perkLink)}</button>`
              : "";
            actionHtml = `
              <span class="ch-reward-badge">Reward Owned</span>
              ${perkLinkHtml}
            `;
          } else if (status === "available") {
            const disabledOther = Boolean(activeCh);
            actionHtml = `
              <button
                type="button"
                class="btn-primary btn-sm"
                data-ch-action="open-start"
                data-challenge-id="${ch.id}"
                ${disabledOther ? `disabled title="Finish or abandon ${escapeChHtml(activeCh.name)} first"` : ""}
              >Start Challenge</button>
            `;
          } else {
            actionHtml = `<span class="ch-lock-reason">Requires ${reqSp} historical SP (have ${totalSp})</span>`;
          }

          const progressHtml = progress
            ? `
              <div class="ch-card-progress tabular">
                <span>${escapeChHtml(progress.label)}</span>
                ${ch.isTimed ? `<span class="ch-card-clock" data-ch-clock="1">${formatChallengeClock(progress.remainingSeconds ?? 0)} left</span>` : ""}
              </div>
              ${progress.warning ? `<div class="ch-card-warning">${escapeChHtml(progress.warning)}</div>` : ""}
            `
            : "";

          const statLine = stat && (stat.attempts > 0 || stat.wins > 0)
            ? `<div class="ch-card-meta tabular">Attempts: ${stat.attempts} · Wins: ${stat.wins} · Fails: ${stat.fails}${stat.bestTime != null ? ` · Best: ${formatChallengeClock(stat.bestTime)}` : ""}</div>`
            : "";

          return `
            <article class="ch-card ch-card--${status}" data-challenge-card="${ch.id}">
              <div class="ch-card-top">
                <div class="ch-card-heading">
                  <span class="ch-card-code">${escapeChHtml(ch.code)}</span>
                  <h4 class="ch-card-title">${escapeChHtml(ch.name)}</h4>
                </div>
                <span class="ch-status-pill ch-status-pill--${status}">${statusLabel}</span>
              </div>
              <p class="ch-card-goal">${escapeChHtml(goalText)}</p>
              <p class="ch-card-restrictions"><strong>Restrictions:</strong> ${escapeChHtml(ch.restrictions)}</p>
              <p class="ch-card-reward"><strong>Reward:</strong> ${escapeChHtml(ch.rewardText)}</p>
              ${progressHtml}
              ${statLine}
              <div class="ch-card-actions">${actionHtml}</div>
            </article>
          `;
        })
        .join("");

      return `
        <section class="ch-tier-section">
          <div class="ch-tier-header">
            <h3>${escapeChHtml(tier.label)}</h3>
            <span class="ch-tier-gate ${unlocked ? "ch-tier-gate--open" : ""}">
              ${unlocked ? `Unlocked (${reqSp} SP)` : `Unlocks at ${reqSp} historical SP (${totalSp}/${reqSp})`}
            </span>
          </div>
          <div class="ch-grid">${cards}</div>
        </section>
      `;
    }).join("");

    tabEl.innerHTML = `
      <div class="ch-panel">
        <div class="ch-header">
          <div>
            <p class="eyebrow">CHALLENGES</p>
            <h2>Energy Challenges</h2>
            <p class="muted">Complete self-contained constraint runs to permanently unlock AutoCalculators, presets, and advanced Automation perks. Only one Challenge can be active at a time.</p>
          </div>
          <div class="ch-header-summary tabular">
            <div><span class="muted">Completed</span> <strong>${Object.keys(state.challenges?.completed ?? {}).length} / ${ENERGY_CHALLENGES.length}</strong></div>
            <div><span class="muted">Historical SP</span> <strong>${totalSp} SP</strong></div>
          </div>
        </div>
        ${activeCh ? `<div class="ch-active-callout"><strong>Active:</strong> ${escapeChHtml(activeCh.code)} ${escapeChHtml(activeCh.name)} — Particle Synthesis is disabled until you finish or abandon this attempt.</div>` : ""}
        ${tierBlocks}
      </div>
    `;
  }

  function renderModals() {
    const host = rootContainer.querySelector("#ch-modals-host");
    if (!host) return;
    const state = engine.state;
    const config = engine.config;

    // 1. Start Challenge Confirmation Modal
    if (pendingStartId) {
      const def = CHALLENGE_MAP.get(pendingStartId);
      if (def) {
        host.innerHTML = `
          <div class="ch-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ch-start-title">
            <div class="ch-modal">
              <p class="eyebrow">${escapeChHtml(def.code)} · TIER ${def.tier}</p>
              <h3 id="ch-start-title">${escapeChHtml(def.name)}</h3>
              <p><strong>Goal:</strong> ${escapeChHtml(getChallengeGoalText(def, config))}</p>
              <p><strong>Restrictions:</strong> ${escapeChHtml(def.restrictions)}</p>
              <p><strong>Reward:</strong> ${escapeChHtml(def.rewardText)}</p>
              <div class="ch-warning-box">${escapeChHtml(CHALLENGE_START_WARNING)}</div>
              <div class="ch-modal-actions">
                <button type="button" class="btn-secondary" id="ch-modal-cancel" data-ch-action="cancel-start">Cancel</button>
                <button type="button" class="btn-primary ch-btn-danger" id="ch-modal-confirm" data-ch-action="confirm-start" data-challenge-id="${def.id}">Reset &amp; Start</button>
              </div>
            </div>
          </div>
        `;
        return;
      }
    }

    // 2. Abandon Confirmation Modal
    if (abandonConfirmOpen) {
      const active = getActiveChallenge(state);
      if (active) {
        host.innerHTML = `
          <div class="ch-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ch-abandon-title">
            <div class="ch-modal">
              <p class="eyebrow">ABANDON CHALLENGE</p>
              <h3 id="ch-abandon-title">Abandon ${escapeChHtml(active.name)}?</h3>
              <p>Your current run, Energy, and devices will be preserved. No reward will be granted, and restrictions will be removed immediately.</p>
              <div class="ch-modal-actions">
                <button type="button" class="btn-secondary" id="ch-abandon-cancel" data-ch-action="cancel-abandon">Cancel</button>
                <button type="button" class="btn-primary ch-btn-danger" data-ch-action="confirm-abandon">Abandon Challenge</button>
              </div>
            </div>
          </div>
        `;
        return;
      }
    }

    // 3. Pending Terminal Result Modal (Challenge Complete / Challenge Failed)
    const pending = state.challenges?.pendingModals?.[0];
    if (pending) {
      const isWin = pending.type === "completed";
      host.innerHTML = `
        <div class="ch-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ch-result-title">
          <div class="ch-modal ch-modal--${isWin ? "win" : "fail"}">
            <p class="eyebrow">${escapeChHtml(pending.code)}</p>
            <h3 id="ch-result-title">${isWin ? "Challenge Complete" : "Challenge Failed"}: ${escapeChHtml(pending.name)}</h3>
            <p><strong>${isWin ? "Result" : "Cause"}:</strong> ${escapeChHtml(pending.cause || "")}</p>
            ${pending.observed ? `<p class="tabular"><strong>Observed:</strong> ${escapeChHtml(pending.observed)} · <strong>Target:</strong> ${escapeChHtml(pending.target || "")}</p>` : ""}
            ${isWin ? `<div class="ch-reward-box"><strong>Permanent Reward Granted:</strong> ${escapeChHtml(pending.rewardText || "")}</div>` : `<p class="muted">No reward granted. Your current run has been preserved and all restrictions have been lifted.</p>`}
            <div class="ch-modal-actions">
              <button type="button" class="btn-primary" data-ch-action="dismiss-result">Continue</button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    host.innerHTML = "";
  }

  let lastPresetsSig = "";

  function updateDevicePresetPreviewsOnly(host, state) {
    const presets = state.devicePresets ?? [];
    for (let i = 0; i < presets.length; i += 1) {
      const slot = host.querySelector(`[data-preset-slot="${i}"]`);
      if (!slot) continue;
      const previewEl = slot.querySelector(".ch-preset-preview");
      if (!previewEl) continue;
      const plan = computePresetAllocation(presets[i].weights, state);
      const previewStr = STUDY_TIE_BREAK.map((t) => `${t}: ${plan.preview[t] ?? 0}`).join(" · ");
      if (previewEl.textContent !== previewStr) {
        previewEl.textContent = previewStr;
      }
    }
  }

  function renderDevicePresetsSection(force = false) {
    const host = rootContainer.querySelector("#device-presets-panel");
    if (!host) return;
    const state = engine.state;
    const hasEC01 = Boolean(state.challenges?.completed?.ec01);
    const hasEC06 = Boolean(state.challenges?.completed?.ec06);
    const hasS12 = hasSciencePerk(state, "s12");
    if (!hasEC01 && !hasEC06) {
      if (lastPresetsSig !== "hidden") {
        host.style.display = "none";
        host.innerHTML = "";
        lastPresetsSig = "hidden";
      }
      return;
    }
    host.style.display = "block";
    const activeIdx = state.scienceAutomation?.activePresetIndex ?? 0;
    const presets = state.devicePresets ?? [];
    const sig = `${hasEC01 ? 1 : 0}:${hasEC06 ? 1 : 0}:${hasS12 ? 1 : 0}:${activeIdx}:${state.challenges?.autoStudyLevelsEnabled ? 1 : 0}:${JSON.stringify(presets)}`;

    // Never wipe DOM (or steal focus from inputs/selects) when unchanged or while editing
    const isEditingInside = Boolean(
      typeof document !== "undefined" &&
      document.activeElement &&
      host.contains(document.activeElement) &&
      ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName),
    );
    if (!force && (sig === lastPresetsSig || (isEditingInside && lastPresetsSig !== "" && lastPresetsSig !== "hidden"))) {
      updateDevicePresetPreviewsOnly(host, state);
      return;
    }
    lastPresetsSig = sig;

    const ec06Html = hasEC06
      ? `
        <div class="ch-reward-strip">
          <label class="ch-toggle-row">
            <input type="checkbox" data-ch-action="toggle-auto-study-levels" ${state.challenges?.autoStudyLevelsEnabled ? "checked" : ""} />
            <span><strong>Automatic Study Levels</strong> <span class="muted">(EC06 Reward — instantly claims eligible Study Levels on state changes, including offline)</span></span>
          </label>
        </div>
      `
      : "";

    const presetsHtml = hasEC01
      ? `
        <div class="ch-presets-header">
          <h4>Device Presets <span class="muted">(EC01 Reward — 5 persistent slots)</span></h4>
        </div>
        <div class="ch-presets-grid">
          ${presets.map((p, i) => {
            const plan = computePresetAllocation(p.weights, state);
            const previewStr = STUDY_TIE_BREAK.map((t) => `${t}: ${plan.preview[t] ?? 0}`).join(" · ");
            return `
              <div class="ch-preset-slot ${i === activeIdx ? "ch-preset-slot--active" : ""}" data-preset-slot="${i}">
                <div class="ch-preset-top">
                  <input type="text" class="ch-preset-name" data-preset-field="name" data-idx="${i}" value="${escapeChHtml(p.name)}" maxlength="32" aria-label="Preset ${i + 1} name" />
                  <button type="button" class="btn-primary btn-sm" data-ch-action="apply-device-preset" data-idx="${i}">Apply</button>
                </div>
                <div class="ch-preset-weights">
                  ${STUDY_TIE_BREAK.map((t) => `
                    <label>
                      <span>${t}%</span>
                      <input type="number" min="0" max="100" step="1" data-preset-field="w-${t}" data-idx="${i}" value="${p.weights[t] ?? 0}" />
                    </label>
                  `).join("")}
                </div>
                <div class="ch-preset-targets">
                  <label>
                    <span>Micro:</span>
                    <select data-preset-field="micro" data-idx="${i}">
                      ${STUDY_TIE_BREAK.map((t) => `<option value="${t}" ${p.microTarget === t ? "selected" : ""}>${t}</option>`).join("")}
                    </select>
                  </label>
                  ${hasS12 ? `
                    <label>
                      <span>2nd:</span>
                      <select data-preset-field="secondary" data-idx="${i}">
                        <option value="" ${!p.secondaryTarget ? "selected" : ""}>None</option>
                        ${STUDY_TIE_BREAK.map((t) => `<option value="${t}" ${p.secondaryTarget === t ? "selected" : ""}>${t}</option>`).join("")}
                      </select>
                    </label>
                  ` : ""}
                  <button type="button" class="btn-utility btn-sm" data-ch-action="save-device-preset" data-idx="${i}">Save</button>
                </div>
                <div class="ch-preset-preview tabular">${escapeChHtml(previewStr)}</div>
              </div>
            `;
          }).join("")}
        </div>
      `
      : "";

    host.innerHTML = `${ec06Html}${presetsHtml}`;
  }

  function bindEvents() {
    if (bound) return;
    bound = true;

    rootContainer.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ch-action]");
      if (!btn) return;
      const action = btn.dataset.chAction;

      if (action === "open-start") {
        openStartModal(btn.dataset.challengeId);
      } else if (action === "cancel-start") {
        closeStartModal();
      } else if (action === "confirm-start") {
        const chId = btn.dataset.challengeId;
        const res = engine.startChallenge(chId);
        pendingStartId = null;
        if (res.ok) {
          engine.state.ui.activeTab = "energy";
          window.__TES_RENDERER__?.render?.();
        }
        renderAll();
      } else if (action === "open-abandon") {
        openAbandonModal();
      } else if (action === "cancel-abandon") {
        closeStartModal();
      } else if (action === "confirm-abandon") {
        abandonConfirmOpen = false;
        engine.abandonChallenge();
        renderAll();
      } else if (action === "dismiss-result") {
        engine.dismissChallengeModal();
        renderAll();
      } else if (action === "jump-perk") {
        const perkId = btn.dataset.perkId;
        engine.state.ui.activeTab = "science";
        engine.state.ui.scienceSubtab = "perks";
        window.__TES_RENDERER__?.render?.();
        const sc = window.__TES_RENDERER__?.getScienceController?.();
        if (sc) {
          sc.render?.(true);
          if (perkId) {
            setTimeout(() => {
              const nodeEl = rootContainer.querySelector(`[data-node-id="${perkId}"]`);
              if (nodeEl) nodeEl.focus();
            }, 40);
          }
        }
      } else if (action === "save-device-preset") {
        const idx = Number(btn.dataset.idx);
        const slot = rootContainer.querySelector(`[data-preset-slot="${idx}"]`);
        if (!slot) return;
        const name = slot.querySelector('[data-preset-field="name"]')?.value ?? `Preset ${idx + 1}`;
        const weights = {
          AImp: Number(slot.querySelector('[data-preset-field="w-AImp"]')?.value ?? 0),
          AUpg: Number(slot.querySelector('[data-preset-field="w-AUpg"]')?.value ?? 0),
          ARec: Number(slot.querySelector('[data-preset-field="w-ARec"]')?.value ?? 0),
          ARed: Number(slot.querySelector('[data-preset-field="w-ARed"]')?.value ?? 0),
        };
        const microTarget = slot.querySelector('[data-preset-field="micro"]')?.value ?? "AImp";
        const secVal = slot.querySelector('[data-preset-field="secondary"]')?.value ?? "";
        engine.saveDevicePreset(idx, {
          name,
          weights,
          microTarget,
          secondaryTarget: secVal || null,
        });
        renderDevicePresetsSection(true);
      } else if (action === "apply-device-preset") {
        const idx = Number(btn.dataset.idx);
        engine.applyDevicePreset(idx);
        renderDevicePresetsSection(true);
      }
    });

    rootContainer.addEventListener("change", (e) => {
      const target = e.target;
      if (target?.dataset?.chAction === "toggle-auto-study-levels") {
        engine.setAutoStudyLevels(target.checked);
        renderDevicePresetsSection(true);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (pendingStartId || abandonConfirmOpen) {
          closeStartModal();
        }
      }
    });
  }

  function renderAll() {
    bindEvents();
    renderActiveBanner();
    if (engine.state.ui?.activeTab === "challenges") {
      renderTab();
    }
    if (engine.state.ui?.activeTab === "devices") {
      renderDevicePresetsSection();
    }
    renderModals();
  }

  return {
    bindEvents,
    renderAll,
    renderTab,
    renderActiveBanner,
    updateBannerClockOnly,
    renderModals,
    renderDevicePresetsSection,
    openStartModal,
    closeStartModal,
    hasOpenModal: () => Boolean(pendingStartId || abandonConfirmOpen || engine.state.challenges?.pendingModals?.length),
  };
}
