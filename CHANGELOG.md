# Changelog

All notable changes to The Eternal Simulation are documented here. This project follows the structure of Keep a Changelog; version numbers are assigned when a release is approved.

## [Unreleased]

### Added

- Playable **Science Era (`science-era-v1`)**:
  - Real **Particle Synthesizer** (`>= 100e9 J`), monotonic `BigNum` multi-SP threshold scaling, and current-balance **Quarks**.
  - Canonical **45-node Science Tree** (`97 SP`) with AND/OR prerequisites, reveal gates (`Quantum` at 5 SP, `Particle Generator` at `1e62 J`), navigable SVG/DOM graph, zoom/pan/fit, read-only inspection, and synthesis planning mode with undo and cascade removal confirmation.
  - Cycle-based **Science Automation** (`a1`–`a14`: `2000 → 1000 → 500 → 100 → 10 ms`), bulk/max/reserve/parallel auto-buying, Auto ML/SO, Auto Routing, and 3 largest-remainder **Transistor Presets**.
  - Expanded **Simulation Statistics** drawer (Energy Era, Science & Quarks, Overclocker, Automation, Records, **I Am Speed**, and last-20 Synthesis History).
  - **Particles Era** unlock presentation and explicit end-of-era boundary after activating **Particle Generator**.
  - Automated test suite `simulation/tests/science-era.test.js` (`§SCI.1`–`§SCI.15`) and multi-horizon simulator `simulation/science-sim.mjs`.
- Public BETA repository documentation and contribution guidance.
- GitHub Pages Jekyll bypass through `.nojekyll`.
- Portable, repository-local screenshot output for release QA.

### Changed

- Temporarily removed **Power Cells**, **Power Modules**, and **Energy Overflow Decay** (save migration v5 drops legacy fields without refunding energy or awarding SP).
- Rebuilt **Overclocker** around gradual transistor reservation and cumulative consumption (`K = floor(T0 × clamp(t / D, 0, 1))`) with exact event splitting, ML reservation preservation, and legacy pre-debited save support.
- Classified design documentation as current, historical, or forward-looking.
- Renamed the temporary classes blueprint as a preserved historical archive.
- Excluded local Obsidian workspace state and generated QA output from version control.

### Release note

- Preserves existing local balance calibration (`latePressureStartLevel: 9`, `latePressureFactor: 99`) and documents the `ML 10 / SO 2` bottleneck and *I Am Speed* floor analysis in `docs/SCIENCE_ERA_IMPLEMENTACAO.md`.
