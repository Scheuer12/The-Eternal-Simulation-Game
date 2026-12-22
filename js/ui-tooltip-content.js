/**
 * ui-tooltip-content.js
 * Centralized, authoritative tooltip and popover content definitions for
 * Devices, Algorithm Studies, Energy Dynamics, and Mechanics.
 *
 * All numeric values and formula parameters are computed dynamically from
 * authoritative game configuration, state, and formula layers.
 * No balancing constants are hardcoded in strings.
 */

import { formatEnergy, formatRate, formatInteger, formatNumber, big } from "./numeric.js";
import { SCIENCE_NODE_MAP, hasSciencePerk } from "./science-tree.js";
import {
  calculateAlgorithmStrengths,
  calculateDeviceCost,
  calculateEffectiveStudySpeed,
  calculateEffectiveStudyDuration,
  calculateEffectiveConversionFactor,
  calculateOverclockPreview,
  calculateRamAImpBonus,
  calculateRamBonusCap,
  calculateRamExtraData,
  calculateRamMaxUsefulUnits,
  calculateRequiredDataForNextComputerLevel,
  calculateAvailableData,
  calculateEffectiveAvailableData,
  calculateTotalDeviceMultiplier,
  calculateFacilityOptimizationRequirement,
  calculateFacilityDeviceMultiplier,
  calculateProcessorDeviceMultiplier,
  calculateStudySpeedDeviceMultiplier,
  calculateCapacitorMultiplier,
  calculateCrcMultiplier,
  calculateMicroprocessorStudyMultiplier,
  calculateEffectiveMicroBase,
  calculateStudyImproveMilestone,
  calculateStudyImproveMultiplier,
  calculateBulkDeviceCost,
  calculateBackpropagatorDetails,
  calculateBackpropagatorARedCost,
  calculateBackpropagatorMultiplier,
} from "./formulas.js";

const INFO_FOOTER = `<div style="margin-top: 6px; font-size: 11px; color: var(--tes-text-tertiary); font-style: italic;">Read more on Info Section</div>`;

/**
 * Generates structured tooltip content for a given topic or device id.
 * @param {string} topic - Topic identifier (e.g. 'device-micro', 'aimp', 'energy-summary')
 * @param {object} context - Execution context { state, config, engine, statResolver }
 * @returns {{ title: string, body: string }}
 */
export function getTooltipContent(topic, context = {}) {
  const { state = {}, config = {}, engine = null, statResolver = null } = context;

  const resolver = statResolver || engine?.statResolver || null;
  const compLevel = state.computerLevel ?? 1;
  const baseStrength = config.economy?.algorithmBaseStrength ?? 1e-15;
  const conversionFactor = calculateEffectiveConversionFactor(state, config);
  const deviceMult = resolver
    ? resolver.resolve("devices.globalMultiplier", { state, config })
    : calculateTotalDeviceMultiplier(state, config);

  const studySpeedMult = resolver
    ? resolver.resolve("devices.studySpeedMultiplier", { state, config })
    : calculateStudySpeedDeviceMultiplier(state, config);

  const foMult = calculateFacilityDeviceMultiplier(state.facilityOptimizations ?? 0, config);
  const procMult = calculateProcessorDeviceMultiplier(state.devices?.processors ?? 0, config);

  const caps = state.devices?.capacitors ?? 0;
  const capBonusPerUnit = config.devices?.capacitor?.bonusPerUnit ?? 0.5;
  const capacitorMult = resolver
    ? resolver.resolve("algorithms.AImp.capacitorMultiplier", { state, config })
    : calculateCapacitorMultiplier(caps, config, deviceMult, state);

  const strengths = calculateAlgorithmStrengths(compLevel, config, capacitorMult);
  const baseStrengths = calculateAlgorithmStrengths(compLevel, config, 1.0);

  switch (topic) {
    // ------------------------------------------------------------------------
    // 1. Energy Summary & Mechanics
    // ------------------------------------------------------------------------
    case "energy-summary":
    case "stored_energy": {
      const decayActive = Boolean(state.science?.decayActive);
      return {
        title: "Energy Dynamics",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; line-height: 1.45;">
            <div><strong style="color: var(--tes-cyan);">⚡ Gross Production:</strong> Cosmic radiation condensed into Energy per second.</div>
            <div><strong style="color: #60a5fa;">📊 Net Production:</strong> Gross Production − Overflow Decay.</div>
            ${decayActive ? `
              <div><strong style="color: var(--tes-danger);">⚠ Overflow Decay:</strong> Active in the Science Era. Excess above protected Power Cell capacity decays at 1%/s. Manage Power Cells in the Science tab.</div>
            ` : `
              <div><strong style="color: var(--tes-teal);">∞ First Energy Era:</strong> Stored Energy accumulates without decay until your first Particle Synthesis.</div>
            `}
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 2. Cosmic Radiation Condenser (CRC)
    // ------------------------------------------------------------------------
    case "crc":
    case "crc_production": {
      const hasGadget = (state.devices?.crcGadget?.owned ?? 0) > 0;
      const baseMult = config.devices?.crcGadget?.productionMultiplier ?? 2.0;
      const crcMult = calculateCrcMultiplier(state, config, deviceMult);
      const hasPrestigeBonus = deviceMult > 1.0001;

      return {
        title: "Cosmic Radiation Condenser",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Harvests background cosmic radiation, converting Algorithm Performance (AP) directly into Energy.</div>
            <div><strong>Active AP:</strong> Sum of owned algorithm feature contributions.</div>
            <div><strong>Production Multiplier:</strong> ${hasGadget ? `${crcMult.toFixed(2)}x (CRC Gadget active${hasPrestigeBonus ? ` · ${deviceMult.toFixed(2)}x SO bonus` : ""})` : "1.00x (Standard)"}</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 3. Algorithm Features (AImp, AUpg, ARec, ARed)
    // ------------------------------------------------------------------------
    case "aimp":
    case "algorithmImprovement":
    case "aimp_study": {
      const owned = state.algorithms?.AImp?.owned ?? 0;
      const unitStrength = strengths.AImp;
      const totalContrib = big(unitStrength).mul(owned);

      return {
        title: "Algorithm Improvement (A.Imp)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>First-tier computational study generating baseline Energy and Data. Free to study.</div>
            <div><strong>Unit Strength:</strong> ${formatEnergy(unitStrength)}/s per unit (Base: ${formatEnergy(baseStrengths.AImp)}/s)</div>
            ${caps > 0 ? `<div><strong>Capacitor Bonus:</strong> +${((big(capacitorMult).sub(1).mul(100)).toNumber()).toFixed(foMult > 1.0001 ? 1 : 0)}% (${formatNumber(capacitorMult, 2)}x${foMult > 1.0001 ? ` · ${foMult.toFixed(2)}x SO bonus` : ""})</div>` : ""}
            <div><strong>Owned Units:</strong> ${formatInteger(owned)} (${formatEnergy(totalContrib)}/s · 1 Data/unit)</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    case "aupg":
    case "algorithmUpgrade":
    case "aupg_study": {
      const owned = state.algorithms?.AUpg?.owned ?? 0;
      const unitStrength = strengths.AUpg;
      const conversionRatio = compLevel + 1;
      const totalContrib = big(unitStrength).mul(owned);

      return {
        title: "Algorithm Upgrade (A.Upg)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Second-tier study converting lower-order algorithms into higher efficiency.</div>
            <div><strong>Conversion Cost:</strong> Consumes ${conversionFactor} A.Imp units per study.</div>
            <div><strong>Unit Strength:</strong> ${formatEnergy(unitStrength)}/s (${conversionRatio}x conversion efficiency)</div>
            ${caps > 0 ? `<div><strong>Capacitor Cascade:</strong> +${((big(capacitorMult).sub(1).mul(100)).toNumber()).toFixed(foMult > 1.0001 ? 1 : 0)}% (${formatNumber(capacitorMult, 2)}x inherited${foMult > 1.0001 ? ` · ${foMult.toFixed(2)}x SO bonus` : ""})</div>` : ""}
            <div><strong>Owned Units:</strong> ${formatInteger(owned)} (${formatEnergy(totalContrib)}/s · 9 Data/unit)</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    case "arec":
    case "algorithmRecalculation":
    case "arec_study": {
      const owned = state.algorithms?.ARec?.owned ?? 0;
      const unitStrength = strengths.ARec;
      const conversionRatio = compLevel + 1;
      const totalContrib = big(unitStrength).mul(owned);

      return {
        title: "Algorithm Recalculation (A.Rec)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Third-tier masterwork computation unlocked in Setup Optimization 1.</div>
            <div><strong>Conversion Cost:</strong> Consumes ${conversionFactor} A.Upg units per study.</div>
            <div><strong>Unit Strength:</strong> ${formatEnergy(unitStrength)}/s (${conversionRatio}x conversion efficiency)</div>
            ${caps > 0 ? `<div><strong>Capacitor Cascade:</strong> +${((big(capacitorMult).sub(1).mul(100)).toNumber()).toFixed(foMult > 1.0001 ? 1 : 0)}% (${formatNumber(capacitorMult, 2)}x inherited${foMult > 1.0001 ? ` · ${foMult.toFixed(2)}x SO bonus` : ""})</div>` : ""}
            <div><strong>Owned Units:</strong> ${formatInteger(owned)} (${formatEnergy(totalContrib)}/s · 81 Data/unit)</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    case "ared":
    case "algorithmRedesign":
    case "ared_study": {
      const owned = state.algorithms?.ARed?.owned ?? 0;
      const unitStrength = strengths.ARed ?? 0;
      const conversionRatio = compLevel + 1;
      const totalContrib = big(unitStrength).mul(owned);

      return {
        title: "Algorithm Redesign (A.Red)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Fourth-tier masterwork computation unlocked in Setup Optimization 2.</div>
            <div><strong>Conversion Cost:</strong> Consumes ${conversionFactor} A.Rec units per study.</div>
            <div><strong>Unit Strength:</strong> ${formatEnergy(unitStrength)}/s (${conversionRatio}x conversion efficiency)</div>
            ${caps > 0 ? `<div><strong>Capacitor Cascade:</strong> +${((big(capacitorMult).sub(1).mul(100)).toNumber()).toFixed(foMult > 1.0001 ? 1 : 0)}% (${formatNumber(capacitorMult, 2)}x inherited${foMult > 1.0001 ? ` · ${foMult.toFixed(2)}x SO bonus` : ""})</div>` : ""}
            <div><strong>Owned Units:</strong> ${formatInteger(owned)} (${formatEnergy(totalContrib)}/s · ${config.dataXP?.aRedData ?? 729} Data/unit)</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 4. Machine Learning (Soft Reset)
    // ------------------------------------------------------------------------
    case "ml":
    case "machineLearning":
    case "machine_learning": {
      const currentData = calculateEffectiveAvailableData(state, config);
      const reqData = calculateRequiredDataForNextComputerLevel(compLevel, config, state);

      return {
        title: "Machine Learning (Soft Reset)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Advances Computer Level to increase algorithmic strength and conversion efficiency.</div>
            <div><strong>Progress:</strong> ${formatInteger(currentData)} / ${formatInteger(reqData)} Available Data (XP)</div>
            <div><strong>Conversion Yield:</strong> Scales conversion yield to ${(compLevel + 2)}x per tier.</div>
            <div><strong>Preservation:</strong> Retains all hardware devices, Stored Energy, Science, and Quarks.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 4B. Facility Optimization / Setup Optimization Tooltip
    // ------------------------------------------------------------------------
    case "fo":
    case "facilityOptimization":
    case "setupOptimization":
    case "facility_level": {
      const foCount = state.facilityOptimizations ?? 0;
      const reqLevel = calculateFacilityOptimizationRequirement(foCount, config);
      const curBonus = calculateFacilityDeviceMultiplier(foCount, config);
      const nextBonus = calculateFacilityDeviceMultiplier(foCount + 1, config);
      const curLevel = state.computerLevel ?? 1;
      const isEligible = curLevel >= reqLevel;

      return {
        title: "Setup Optimization (Facility Restructure)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px; line-height: 1.4;">
            <div>High-order prestige restructuring the facility for scalable throughput.</div>
            <div><strong>Requirement:</strong> Computer Level ${reqLevel} (Current: Level ${curLevel} · ${isEligible ? "<span style='color: #c084fc; font-weight: bold;'>Ready</span>" : "Locked"})</div>
            <div><strong>Logarithmic SO Bonus:</strong> ${curBonus.toFixed(2)}× &rarr; Next: <strong style="color: #c084fc;">${nextBonus.toFixed(2)}×</strong> on eligible devices.</div>
            <div><strong>Preserves:</strong> Computer Level, Science, Quarks, and Permanent Multipliers.</div>
            <div><strong>Milestone Unlocks:</strong> SO1 &rarr; A.Rec · SO2 &rarr; A.Red · 3,000 A.Red &rarr; Backpropagator (Study).</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 4C. Study Improve Tooltips
    // ------------------------------------------------------------------------
    case "study-improve-aimp":
    case "study-improve-aupg":
    case "study-improve-arec":
    case "study-improve-ared": {
      const featureId = topic.endsWith("aimp") ? "AImp" : topic.endsWith("aupg") ? "AUpg" : topic.endsWith("arec") ? "ARec" : "ARed";
      const name = featureId === "AImp" ? "Algorithm Improvement" : featureId === "AUpg" ? "Algorithm Upgrade" : featureId === "ARec" ? "Algorithm Recalculation" : "Algorithm Redesign";
      const cur = state.studyImproves?.[featureId] ?? { completions: 0, claimed: 0 };
      const curLevel = cur.claimed;
      const curMult = calculateStudyImproveMultiplier(curLevel, config);
      const nextMilestone = calculateStudyImproveMilestone(curLevel, config);
      const nextMult = calculateStudyImproveMultiplier(curLevel + 1, config);
      const isEligible = cur.completions >= nextMilestone;

      return {
        title: `Study Improve — ${name}`,
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Milestone study completions grant cumulative speed multipliers to ${name}.</div>
            <div><strong>Level:</strong> Level ${curLevel} (${curMult.toFixed(3)}x speed multiplier)</div>
            <div><strong>Progress:</strong> ${formatInteger(cur.completions)} / ${formatInteger(nextMilestone)} completions ${isEligible ? "(<span style='color: var(--tes-cyan); font-weight: bold;'>Ready to claim!</span>)" : ""}</div>
            <div><strong>Next Tier:</strong> ${nextMult.toFixed(3)}x speed multiplier (free to claim).</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 4D. Install Transistor Tooltips
    // ------------------------------------------------------------------------
    case "install-transistor-aimp":
    case "install-transistor-aupg":
    case "install-transistor-arec":
    case "install-transistor-ared": {
      const featureId = topic.endsWith("aimp") ? "AImp" : topic.endsWith("aupg") ? "AUpg" : topic.endsWith("arec") ? "ARec" : "ARed";
      const name = featureId === "AImp" ? "Algorithm Improvement" : featureId === "AUpg" ? "Algorithm Upgrade" : featureId === "ARec" ? "Algorithm Recalculation" : "Algorithm Redesign";
      const totalT = state.devices?.transistorsPurchased ?? 0;
      const allocatedT = state.devices?.transistorAllocations?.[featureId] ?? 0;
      const cost = calculateBulkDeviceCost("transistor", totalT, 1, config, state);
      const speedMult = calculateEffectiveStudySpeed(featureId, state, config, resolver);

      return {
        title: `Install Transistor — ${name}`,
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Purchases and allocates one Transistor directly to ${name}.</div>
            <div><strong>Unit Cost:</strong> ${formatEnergy(cost)} (shared global pricing)</div>
            <div><strong>Allocated on ${name}:</strong> ${formatInteger(allocatedT)} units (Speed: ${speedMult.toFixed(2)}x)</div>
            <div><strong>Global Total:</strong> ${formatInteger(totalT)} purchased across all studies.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 5. Automation: AutoCalculators
    // ------------------------------------------------------------------------
    case "device-chip-aimp":
    case "autoCalculator_AImp": {
      const dur = calculateEffectiveStudyDuration("AImp", state, config, resolver);
      return {
        title: "AutoCalculator — Improvements",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Automates Algorithm Improvement studies continuously in parallel.</div>
            <div><strong>Cycle Duration:</strong> ${dur.toFixed(2)}s per cycle</div>
            <div><strong>Output:</strong> Produces 1 A.Imp unit upon each completion.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    case "device-chip-aupg":
    case "autoCalculator_AUpg": {
      const dur = calculateEffectiveStudyDuration("AUpg", state, config, resolver);
      return {
        title: "AutoCalculator — Upgrades",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Automates Algorithm Upgrade studies continuously in parallel.</div>
            <div><strong>Cycle Duration:</strong> ${dur.toFixed(2)}s per cycle</div>
            <div><strong>Conversion:</strong> Consumes ${conversionFactor} A.Imp &rarr; Produces 1 A.Upg.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    case "device-chip-arec":
    case "autoCalculator_ARec": {
      const dur = calculateEffectiveStudyDuration("ARec", state, config, resolver);
      return {
        title: "AutoCalculator — Recalculations",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Automates Algorithm Recalculation studies continuously in parallel.</div>
            <div><strong>Cycle Duration:</strong> ${dur.toFixed(2)}s per cycle</div>
            <div><strong>Conversion:</strong> Consumes ${conversionFactor} A.Upg &rarr; Produces 1 A.Rec.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    case "device-chip-ared":
    case "autoCalculator_ARed": {
      const dur = calculateEffectiveStudyDuration("ARed", state, config, resolver);
      return {
        title: "AutoCalculator — Redesigns",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Automates Algorithm Redesign studies continuously in parallel.</div>
            <div><strong>Cycle Duration:</strong> ${dur.toFixed(2)}s per cycle</div>
            <div><strong>Conversion:</strong> Consumes ${conversionFactor} A.Rec &rarr; Produces 1 A.Red.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    case "chip": {
      return {
        title: "AutoCalculator Chip",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Dedicated parallel calculation worker for algorithm studies.</div>
            <div><strong>Automation:</strong> Conducts hands-free study cycles in the background.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 6. Computation Devices: Transistor Board, Transistors
    // ------------------------------------------------------------------------
    case "device-board":
    case "transistorBoard":
    case "transistor_board":
    case "transistor": {
      const totalT = state.devices?.transistorsPurchased ?? 0;
      const baseBonusPercent = (config.devices?.transistor?.speedBonusPerUnit ?? 0.05) * 100;
      const effectiveBonusPercent = baseBonusPercent * studySpeedMult;
      const nextCost = calculateDeviceCost("transistor", totalT, config, state);
      const hasPrestigeBonus = studySpeedMult > 1.0001;

      return {
        title: "Transistor Board",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Manages and distributes computational Transistors across study targets.</div>
            <div><strong>Purchased Transistors:</strong> ${formatInteger(totalT)} total units</div>
            ${hasPrestigeBonus ? `
              <div><strong>Effective Speed Bonus:</strong> +${effectiveBonusPercent.toFixed(2)}% per Transistor (+${baseBonusPercent.toFixed(1)}% base × ${studySpeedMult.toFixed(2)}x prestige bonus)</div>
            ` : `
              <div><strong>Base Speed Bonus:</strong> +${baseBonusPercent.toFixed(1)}% Study Speed per allocated Transistor</div>
            `}
            <div><strong>Next Transistor Cost:</strong> ${formatEnergy(nextCost)}</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 7. Microprocessor (Single-Purchase Unique Device)
    // ------------------------------------------------------------------------
    case "device-micro":
    case "microprocessor": {
      const target = state.devices?.microprocessor?.target ?? "AImp";
      const isOwned = (state.devices?.microprocessor?.owned ?? 0) >= 1;
      const cost = calculateDeviceCost("microprocessor", 0, config, state);
      const allocatedT = state.devices?.transistorAllocations?.[target] ?? 0;
      const multiplierBase = calculateEffectiveMicroBase(allocatedT, state, config);
      const baseFmt = Math.abs(multiplierBase * 100 - Math.round(multiplierBase * 100)) < 1e-9
        ? multiplierBase.toFixed(2)
        : multiplierBase.toFixed(3);
      const speedMult = calculateEffectiveStudySpeed(target, state, config, resolver);
      const rawMult = (multiplierBase ** allocatedT);
      const effectiveMicroMult = calculateMicroprocessorStudyMultiplier(
        allocatedT,
        config,
        studySpeedMult,
        isOwned ? 1 : 0,
        state,
      );
      const hasPrestigeBonus = studySpeedMult > 1.0001;

      return {
        title: "Microprocessor (Unique Device)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Unique hardware providing exponential speed scaling on the targeted study.</div>
            <div><strong>Status:</strong> ${isOwned ? `<span style="color: var(--tes-teal); font-weight: 600;">Installed (1 of 1)</span>` : `Uninstalled (Cost: ${formatEnergy(cost)})`}</div>
            <div><strong>Selected Target:</strong> ${target} (${formatInteger(allocatedT)} Transistors)</div>
            ${isOwned ? (hasPrestigeBonus ? `
              <div><strong>Base Multiplier:</strong> ${rawMult.toFixed(2)}x (${baseFmt}<sup>${allocatedT}</sup>)</div>
              <div><strong>Prestige Multiplier:</strong> ${studySpeedMult.toFixed(2)}x (${foMult > 1.0001 ? `${foMult.toFixed(2)}x SO` : ""}${foMult > 1.0001 && procMult > 1.0001 ? " × " : ""}${procMult > 1.0001 ? `${procMult.toFixed(2)}x Processor` : ""})</div>
              <div><strong>Effective Microprocessor Multiplier:</strong> <span style="color: var(--tes-teal); font-weight: 600;">${effectiveMicroMult.toFixed(2)}x</span></div>
            ` : `
              <div><strong>Speed Multiplier:</strong> ${rawMult.toFixed(2)}x (${baseFmt}<sup>${allocatedT}</sup>)</div>
              <div style="margin-top: 2px; font-family: monospace; font-size: 11px;">Multiplier = (${baseFmt})<sup>T</sup></div>
            `) : `
              <div><strong>Speed Multiplier:</strong> Inactive (Requires Installation)</div>
            `}
            <div><strong>Effective Target Study Speed:</strong> ${speedMult.toFixed(2)}x</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 8. Processor
    // ------------------------------------------------------------------------
    case "device-processor":
    case "processor": {
      const owned = state.devices?.processors ?? 0;
      const bonusPerUnit = (config.devices?.processor?.bonusPerUnit ?? 0.05) * 100;
      const totalBonus = (owned * bonusPerUnit);
      const procMult = calculateProcessorDeviceMultiplier(owned, config);

      return {
        title: "Processor",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>High-tier hardware revealed at 1 µJ, accelerating all study speed-efficiency devices.</div>
            <div><strong>Owned Units:</strong> ${formatInteger(owned)}</div>
            <div><strong>Study Speed-Efficiency Bonus:</strong> +${bonusPerUnit.toFixed(1)}% per unit (+${totalBonus.toFixed(1)}% total · ${procMult.toFixed(2)}x multiplier)</div>
            <div><strong>Affects:</strong> Transistors, Microprocessor, and Overclocker.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 9. Overclocker
    // ------------------------------------------------------------------------
    case "device-overclocker":
    case "overclocker": {
      const isOwned = (state.devices?.overclocker?.owned ?? 0) >= 1;
      const target = state.devices?.microprocessor?.target ?? "AImp";
      const prev = calculateOverclockPreview(target, state, config);
      const oc = state.devices?.overclocker;

      return {
        title: "Overclocker (Unique Device)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Temporarily supercharges the Microprocessor target by reserving and gradually consuming its allocated Transistors (T0).</div>
            <div><strong>Status:</strong> ${oc?.active ? `Active on ${oc.target} (${oc.consumedTransistors}/${oc.initialTransistors} consumed)` : isOwned ? "Installed" : "Uninstalled"}</div>
            <div><strong>Requirement:</strong> ≥ ${prev.minT} Transistors on target (currently ${formatInteger(prev.T0)} T on ${target}).</div>
            <div><strong>Preview:</strong> ${prev.eligible || prev.T0 >= prev.minT ? `${prev.bonusMult.toFixed(2)}x OC bonus for ${prev.duration.toFixed(2)}s${prev.hasOverdrive ? " (Overdrive)" : ""}` : "Needs more Transistors"}</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 10. CRC Gadget
    // ------------------------------------------------------------------------
    case "device-crc-gadget":
    case "crcGadget":
    case "crc_gadget": {
      const isOwned = (state.devices?.crcGadget?.owned ?? 0) >= 1;
      const baseMult = config.devices?.crcGadget?.productionMultiplier ?? 2.0;
      const crcMult = calculateCrcMultiplier(state, config, deviceMult);
      const hasPrestigeBonus = deviceMult > 1.0001;

      return {
        title: "CRC Gadget (Unique Device)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Unique device permanently amplifying Cosmic Radiation Condenser output.</div>
            <div><strong>Status:</strong> ${isOwned ? "Installed" : "Available"}</div>
            ${hasPrestigeBonus ? `
              <div><strong>Production Multiplier:</strong> ${crcMult.toFixed(2)}x (${baseMult.toFixed(2)}x base × ${deviceMult.toFixed(2)}x SO bonus)</div>
            ` : `
              <div><strong>Production Multiplier:</strong> ${baseMult.toFixed(2)}x global energy production boost.</div>
            `}
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 10b. Backpropagator (ARed-paid Study below A.Red)
    // ------------------------------------------------------------------------
    case "device-backpropagator":
    case "backpropagator": {
      const bp = calculateBackpropagatorDetails(state, config, resolver);
      const revealARed = Math.max(0, Math.floor(Number(config.devices?.backpropagator?.revealARedThreshold ?? 3000) || 3000));
      const nextCostARed = calculateBackpropagatorARedCost(bp.level, config);
      const capStatus = bp.level <= 0
        ? "Not built (Lv. 0)"
        : bp.isCapped
          ? `<span style="color: #fbbf24; font-weight: 600;">CAPPED at ${formatNumber(bp.capMult, 0)}x (Lv. ${bp.level})</span>`
          : `<span style="color: var(--tes-teal); font-weight: 600;">Lv. ${bp.level} (Cap: ${formatNumber(bp.capMult, 0)}x)</span>`;

      return {
        title: "Backpropagation (Study)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Study revealed at <strong>${formatInteger(revealARed)} A.Red</strong>. Each level raises the resonance capacity cap of your <strong>A.Redesigns</strong>: <code>M = min(${bp.resonanceBase}^&radic;R_eff, ${bp.capBase}^N)</code></div>
            <div><strong>Status:</strong> ${capStatus}</div>
            <div><strong>Next Level Cost:</strong> ${formatInteger(nextCostARed)} A.Red (Cap &rarr; ${formatNumber(bp.nextCapMult, 0)}x)</div>
            <div><strong>R = max(0, A.Red &minus; ${formatInteger(bp.offset)}):</strong> ${formatInteger(bp.rawR)} (A.Red: ${formatInteger(bp.aRed)}${bp.rawR > bp.softcapStart ? `, R_eff: ${bp.effectiveR.toFixed(1)}` : ""})</div>
            <div><strong>Uncapped Potential:</strong> ${formatNumber(bp.uncappedMult, 2)}x</div>
            <div><strong>Active Multiplier:</strong> <span style="color: var(--tes-teal); font-weight: 600;">${bp.level > 0 ? `${formatNumber(bp.activeMult, 2)}x` : "1.00x (Build Lv. 1)"}</span></div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 11. Capacitor
    // ------------------------------------------------------------------------
    case "device-capacitor":
    case "capacitor": {
      const owned = state.devices?.capacitors ?? 0;
      const hasFlyback = hasSciencePerk(state, "e2");
      const hasInduction = hasSciencePerk(state, "e6");
      const hasSupercaps = hasSciencePerk(state, "e8");
      const hasPrestigeBonus = deviceMult > 1.0001;
      const effectivePerUnit = capBonusPerUnit * deviceMult * 100;
      const basePerUnit = capBonusPerUnit * 100;
      const totalBonusPct = formatNumber(big(capacitorMult).sub(1).mul(100), hasPrestigeBonus || hasFlyback ? 1 : 0);
      const fbBase = hasSupercaps
        ? Number(config.science?.perks?.e8SupercapacitorBase ?? 1.32)
        : Number(config.science?.perks?.e2FlybackBase ?? 1.25);
      const procs = Math.max(0, Math.floor(state.devices?.processors ?? 0));
      const indMult = hasInduction ? (Number(config.science?.perks?.e6InductionBase ?? 1.05) ** procs) : 1;

      return {
        title: hasFlyback ? "Capacitor (Flyback)" : "Capacitor",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Amplifies Algorithm Improvement energy strength, cascading across all tiers.</div>
            <div><strong>Owned Units:</strong> ${formatInteger(owned)}</div>
            ${hasFlyback ? `
              <div><strong>Scaling Mode:</strong> Exponential Flyback (base <strong>${fbBase.toFixed(2)}</strong>${hasSupercaps ? " · Supercapacitors" : ""})${hasPrestigeBonus ? ` · ${deviceMult.toFixed(2)}x SO bonus` : ""}</div>
              ${hasInduction ? `<div><strong>Induction Bonus:</strong> ×${indMult.toFixed(2)} on bonus portion (${formatInteger(procs)} Processor${procs === 1 ? "" : "s"})</div>` : ""}
            ` : hasPrestigeBonus ? `
              <div><strong>Unit Cascade Bonus:</strong> +${effectivePerUnit.toFixed(1)}% per unit (+${basePerUnit.toFixed(0)}% base × ${deviceMult.toFixed(2)}x SO bonus)</div>
            ` : `
              <div><strong>Unit Cascade Bonus:</strong> +${basePerUnit.toFixed(0)}% per unit</div>
            `}
            <div><strong>Effective Multiplier:</strong> ${formatNumber(capacitorMult, 2)}x (+${totalBonusPct}% total cascade bonus across all tiers)</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 13. RAM (replaces Hard Disk)
    // ------------------------------------------------------------------------
    case "device-ram":
    case "device-harddisk":
    case "ram":
    case "hardDisk":
    case "hard_disk": {
      const owned = Math.max(0, Math.floor(state.devices?.ram?.owned ?? 0));
      const maxUseful = calculateRamMaxUsefulUnits(state, config);
      const bonus = calculateRamAImpBonus(state, config);
      const cap = calculateRamBonusCap(state, config);
      const extraData = calculateRamExtraData(state, config);
      const perUnit = (config.devices?.ram?.bonusPerUnit ?? 0.09) * foMult;
      const nextCost = calculateDeviceCost("ram", owned, config, state);

      return {
        title: "RAM",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Passively multiplies <strong>AImp Data</strong> contribution (no Energy drain).</div>
            <div><strong>Owned:</strong> ${formatInteger(owned)} / ${formatInteger(maxUseful)} useful ${owned >= maxUseful && maxUseful > 0 ? "(MAX)" : ""}</div>
            <div><strong>Current Bonus:</strong> +${(bonus * 100).toFixed(1)}% (cap +${Math.round(cap * 100)}%, ×${Math.round((1 + cap) * 10) / 10} total)</div>
            <div><strong>Per Unit (×SO):</strong> +${(perUnit * 100).toFixed(1)}% AImp Data</div>
            <div><strong>Extra AImp Data:</strong> +${formatNumber(extraData, 1)} Data</div>
            <div><strong>Next Unit Cost:</strong> ${owned >= maxUseful && maxUseful > 0 ? "MAXED" : formatEnergy(nextCost)}</div>
            <div style="font-size: 11px; color: var(--tes-text-tertiary);">Persists across Machine Learning. Resets on Setup Optimization and Synthesis.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // ------------------------------------------------------------------------
    // 12. Statistics Display
    // ------------------------------------------------------------------------
    case "device-statistics-display":
    case "statisticsDisplay":
    case "statistics_display": {
      const isOwned = (state.devices?.statisticsDisplay?.owned ?? 0) >= 1;
      return {
        title: "Statistics Display",
        body: `
          <div style="display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; line-height: 1.45;">
            <div><strong style="color: var(--tes-cyan);">📊 Facility Telemetry:</strong> Unlocks advanced facility statistics and energy records.</div>
            <div><strong style="color: var(--tes-teal);">🔒 Status:</strong> ${isOwned ? "Installed (Access granted via Stats button)" : "Available for installation"}</div>
            <div><strong style="color: #a78bfa;">⚡ Persistence:</strong> Permanent unlock; preserved across Machine Learning and Setup Optimization.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }

    // Default fallback
        case "science-sp": {
      const total = state.science?.totalSp ?? 0;
      const used = (state.science?.activePerks ?? []).reduce((s, id) => {
        const n = typeof SCIENCE_NODE_MAP !== "undefined" ? SCIENCE_NODE_MAP.get(id) : null;
        return s + (n?.cost ?? 0);
      }, 0);
      const free = Math.max(0, total - used);
      return {
        title: "Science Points (SP)",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Earned through Particle Synthesis. Reallocate freely inside the synthesis planning window.</div>
            <div><strong>Available:</strong> ${free} SP · <strong>Invested:</strong> ${used} SP · <strong>Historical Total:</strong> ${total} SP</div>
            <div><strong>Note:</strong> Edit perks only during Particle Synthesis.</div>
          </div>
        `,
      };
    }
    case "science-quarks": {
      const q = big(state.science?.quarks ?? 0);
      const life = big(state.science?.lifetimeQuarks ?? 0);
      return {
        title: "Quarks",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Condensed on Particle Synthesis at floor(Stored Energy / 100 GJ).</div>
            <div><strong>Current Balance:</strong> ${formatNumber(q, 2)} (used by all Quantum perks)</div>
            <div><strong>Lifetime Earned:</strong> ${formatNumber(life, 2)} (statistics only)</div>
          </div>
        `,
      };
    }
    default: {
      return {
        title: "Telemetry Information",
        body: `
          <div style="display: flex; flex-direction: column; gap: 5px; font-size: 12px;">
            <div>Operational metrics and status overview for ${topic}.</div>
            ${INFO_FOOTER}
          </div>
        `,
      };
    }
  }
}
