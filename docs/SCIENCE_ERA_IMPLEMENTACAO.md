# Science Era — Documentação Técnica e Balanceamento (`science-era-v1`)

> Branch isolada: `feature/science-era` (derivada de `feature/beta-v0-ui-polish` em `85d44f5`, com `origin/main` integrado antes do PR para manter `.nojekyll`, `CHANGELOG.md`, `CONTRIBUTING.md`, `docs/README.md` e `docs/classes-blueprint-archive.md`). A alteração local em `config/game-config.json` (`latePressureStartLevel: 9`, `latePressureFactor: 99`) foi preservada explicitamente.

## 1. Regras Vigentes vs. Histórico
- **Power Cells, Power Modules e Energy Overflow Decay:** removidos temporariamente na `science-era-v1` (UI, `component-registry.js`, `formulas.js`, `config/game-config.json`, simulação online e offline). A energia acumula sem teto artificial; gastos legítimos (Hard Disks e compras) permanecem ativos.
  - *Backlog (não implementado):* avaliar retorno futuro das Power Cells após `100e9 J`, com `100e9 J`/unidade e decay rápido no excedente visando ~2–3 SP em uma primeira run muito prolongada.
- **Overclocker (reserva e consumo gradual):** substitui o débito integral instantâneo. Em `t = 0`, reserva `T0` (subconjunto de `transistorAllocations[target]` e `transistorsPurchased`). Congela `target`, `T0`, `D`, `frozenMicroBase` (`root` + `s8`) e `frozenOverclockBonus` (`s6`). Consome `K = floor(T0 * clamp(t/D, 0, 1))`, forçando `K = T0` em `t >= D`. Delta que cruza `D` processa primeiro a fatia ativa e depois a normal.
- **Particle Synthesizer:** substitui o teaser *Coming Soon*. Limite de abertura: `100e9 J = 1e11 J`.
  - `Quarks = floor(E / 1e11)` (acumulados no saldo atual `Q`; `lifetimeQuarks` é apenas telemetria).
  - `R(S) = 10^((11000 + 600·S + 12·S²) / 1000) J` em `BigNum`, sem cap em 1 SP e sem soma de thresholds.
  - Permite síntese com `0` novos SP para farmar Quarks ou reconfigurar a build.
- **Science Tree canônica:** 45 nós declarativos em [science-tree.js](../js/science-tree.js), totalizando 97 SP (Central 2/10, Automation 14/25, Studies 12/25, Energy 12/26, Quantum 5/11).
  - *Backlog (não implementado):* melhorias futuras de velocidade de automação poderão migrar para *Challenges*. A origem do intervalo está isolada em `getAutomationIntervalSources()`.

## 2. Matriz de Resets

| Estado / Recurso | Machine Learning (ML) | Setup Optimization (SO) | Particle Synthesis |
|---|---|---|---|
| Stored Energy / Peak da run | Preserva | Zera | Zera |
| Algorithms (`AImp..ARed`) & Studies | Zera | Zera | Zera |
| Study Improves | Zera | Zera | Zera |
| Hard Disk buffer | Zera | Zera | Zera |
| Computer Level | +1 | Preserva | Reseta para 1 |
| Facility Optimizations (SO) | Preserva | +1 | Zera |
| Devices convencionais | Preserva | Zera | Zera |
| Overclocker ativo / reserva | **Preserva coerentemente** | Encerra sem reembolso / sem duplo débito | Encerra sem reembolso / sem duplo débito |
| Statistics Display (acesso) | Preserva | Preserva | **Preserva** |
| Science (SP, perks, histórico) | Preserva | Preserva | Atualiza atomicamente |
| Quarks (`Q` atual e `lifetime`) | Preserva | Preserva | Soma `floor(E/1e11)` |
| Automation & Presets | Preserva | Preserva | Preserva (desativa efeito de perk removido) |
| Narrativa vista / Configurações | Preserva | Preserva | Preserva |
| Milestone `1e62 J` / `particlesUnlocked` | Preserva | Preserva | **Permanente** |

## 3. Migração de Saves (`SAVE_VERSION = 5`)
Implementada de forma idempotente em [state.js](../js/state.js):
- Campos obsoletos (`powerCells`, `powerCellCharge`, `unlocks.powerCell`, `unlocks.powerModules`) são descartados **sem reembolso de energia nem concessão de SP**.
- Saves que já viram o teaser *Coming Soon* preservam a narrativa sem receber SP ou Quarks gratuitos.
- Saves antigos com Overclocker ativo pré-debitado são marcados com `legacyPreDebited: true`, preservando o tempo restante sem debitar Transistors novamente.
- Saves com `energy` / `peakEnergy` >= `1e62 J` marcam `milestone1e62Reached = true`.

## 4. Simulações Longas e Sofisticadas (Engine Real)
Executadas via `node simulation/science-sim.mjs` (concluídas em **22.20 s**), com heurística de conversão inteligente (`surplus >= 2× custo`), compra prioritária de Devices, `Study Improves`, `Overclocker bursts` pós-SO2, `Hard Disk` ativo e controle estratégico de ML/SO. Para runs macro de 6h–24h com `a13/a14`, o intervalo de automação é limitado a 1 s enquanto um benchmark dedicado de 60 s valida o sub-tick exato de `10 ms`.

| Build | Horizonte | `peakE` | `peakProd` | ML / SO | Caps / Procs / BP | `t100e9` | `spGain` | `qPerMin` | `m62` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 0 SP Baseline (active) | 1h | `1.29e-6` | `2.40e-8` | 6 / 1 | 5 / 0 / 0 | — | 0 | `0.00e+0` | false |
| 1 SP `root` (active) | 1h | `1.05e-5` | `9.03e-8` | 6 / 1 | 8 / 0 / 0 | — | 0 | `0.00e+0` | false |
| 3 SP `root+e1+s1` (active) | 1h | `7.81e-5` | `3.88e-7` | 6 / 1 | 10 / 1 / 0 | — | 0 | `0.00e+0` | false |
| 5 SP Auto (`a1+a2+e1+s1`) | 1h | `2.04e-4` | `9.66e-7` | 7 / 1 | 11 / 1 / 0 | — | 0 | `0.00e+0` | false |
| 10 SP Flyback+Studies | 1h | `9.24e-5` | `5.19e-7` | 6 / 1 | 9 / 1 / 0 | — | 0 | `0.00e+0` | false |
| 15 SP Auto+Flyback | 1h | `3.64e-4` | `1.63e-6` | 7 / 1 | 10 / 1 / 0 | — | 0 | `0.00e+0` | false |
| 25 SP Resonance | 1h | `1.52e-3` | `5.10e-6` | 7 / 1 | 13 / 2 / 0 | — | 0 | `0.00e+0` | false |
| 25 SP Cap. Overload | 1h | `2.77e-1` | `6.95e-4` | 7 / 1 | 16 / 3 / 0 | — | 0 | `0.00e+0` | false |
| 35 SP Pre-Gen Push | 1h | `4.16e+1` | `1.69e-1` | 8 / 1 | 21 / 5 / 0 | — | 0 | `0.00e+0` | false |
| 45 SP Speedrunner (auto) | 1h | `1.14e+1` | `7.79e-2` | 7 / 1 | 20 / 4 / 0 | — | 0 | `0.00e+0` | false |
| 45 SP Idle (`AImp` only) | 1h | `2.70e-5` | `1.50e-8` | 1 / 0 | 0 / 0 / 0 | — | 0 | `0.00e+0` | false |
| 0 SP Baseline (active) | 6h | `1.27e-3` | `9.16e-7` | 8 / 1 | 12 / 2 / 0 | — | 0 | `0.00e+0` | false |
| 5 SP Auto (`a1+a2+e1+s1`) | 6h | `1.10e+0` | `1.07e-3` | 10 / 2 | 19 / 4 / 0 | — | 0 | `0.00e+0` | false |
| 15 SP Auto+Flyback | 6h | `2.43e+1` | `1.87e-2` | 10 / 2 | 21 / 4 / 0 | — | 0 | `0.00e+0` | false |
| 25 SP Resonance | 6h | `5.35e+0` | `3.28e-3` | 10 / 2 | 21 / 4 / 0 | — | 0 | `0.00e+0` | false |
| 25 SP Cap. Overload | 6h | `2.03e+5` | `9.91e+1` | 10 / 2 | 28 / 7 / 0 | — | 0 | `0.00e+0` | false |
| 35 SP Pre-Gen Push | 6h | `6.52e+8` | `3.74e+5` | 10 / 2 | 36 / 10 / 0 | — | 0 | `0.00e+0` | false |
| 45 SP Speedrunner (auto) | 6h | `1.25e+8` | `8.31e+4` | 10 / 2 | 34 / 9 / 0 | — | 0 | `0.00e+0` | false |
| 25 SP Resonance | 24h | `4.31e+2` | `3.48e-2` | 10 / 2 | 25 / 5 / 0 | — | 0 | `0.00e+0` | false |
| 25 SP Cap. Overload | 24h | `8.85e+7` | `9.20e+3` | 10 / 2 | 34 / 9 / 0 | — | 0 | `0.00e+0` | false |
| **35 SP Pre-Gen Push** | **24h** | **`1.67e+11`** | **`1.42e+7`** | **10 / 2** | **41 / 11 / 0** | **`78059.9s`** | **0** | **`6.94e-4`** | false |
| 45 SP Speedrunner (auto) | 24h | `4.05e+10` | `6.10e+6` | 10 / 2 | 40 / 11 / 0 | — | 0 | `0.00e+0` | false |

- **Benchmark exato `10 ms` (`a14` Singularity, 60 s):** `peakE = 2.61e-9 J`, `peakProd = 3.17e-10 J/s` — execução determinística sem erro ou travamento.
- **Verificação matemática de *I Am Speed* (`45 SP Speedrunner`, `Q = 1e32`, `t = 0.999 s`):** `energy = 2.617e-13 J` (vs. `1.000e+11 J` exigidos), `2` `AImp` concluídos (`unlocked: false`).

## 5. Gargalo Principal e Propostas de Tuning (sem alteração silenciosa)
1. **Parede de `ML 10 / SO 2` (impede desbloqueio de `SO 3` e `Backpropagator`):**
   - Com a configuração local preservada (`latePressureStartLevel: 9`, `latePressureFactor: 99`), o custo de Data (XP) salta `99×` no L10 e `9.801×` no L11. Em 24 h, **nenhuma** build alcançou `SO 3` (L12) nem comprou o Backpropagator — travando `Resonance` (`e7/e9/q4`) e impedindo o salto de `1e11 J` até `1e62 J`.
   - *Proposta:* testar `latePressureStartLevel: 12` (valor anterior do repositório) ou reduzir `latePressureFactor` (ex.: `5`–`15`) e/ou reforçar `s9` (`Reinforcement`) para que builds de 25–35 SP cheguem a `SO 3–5` e acionem o loop `ARed + Backpropagator + Flyback`.
2. **Alcançabilidade de *I Am Speed* (`t < 1.000 s` para `1e11 J`):**
   - Ainda **não comprovada como alcançável legitimamente** a partir de `E = 0` e 0 algoritmos.
   - *Proposta:* avaliar bônus de velocidade/energia inicial por SP histórico (`e10`/`q2` mais agressivos) ou ajustar a meta da conquista após calibrar a parede de `SO 3`.
3. **Economia de `35–45 SP` no early game:**
   - A build `25 SP Cap. Overload` supera fortemente `25 SP Resonance` antes de `SO 3` porque Flyback (`e2/e6/e8`) escala sem depender do Backpropagator. Ao liberar `SO 3`, `Resonance` entra na curva exponencial de `ARed` e volta a competir.
