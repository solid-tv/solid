# Phase 0: Baseline and the Store-Direct Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Measure `main` (arm M) against `v2`'s store-direct binding (arm V) for the first time, record size budgets, and confirm the store-direct choice or return it to the user.

**Architecture:** Each arm runs in its own checkout with its own copy of the bench harness as that harness's arm C, alternating on one machine with identical flags. A small script on the rewrite branch joins the two result sets by scenario id. Nothing in `src/` changes in this phase.

**Tech Stack:** Node 23, pnpm 10.33.4, Vite 8, Playwright 1.56.1 (headless Chromium under CDP throttling), `node:test` for the one new script.

**Spec:** `docs/superpowers/specs/2026-11-20-solidtv-2.0-multi-backend-design.md` (sections 7, 10, 12).

## Global Constraints

- No file under `src/` changes in this phase.
- Arm M is this repository's `main` at `8690e01` on its lockfile's `@solidtv/renderer` 2.0.7. Arm V is `origin/v2` at `449167c` on `@solidtv/renderer` 2.1.0-0 built from the renderer's `origin/v2`.
- Both harnesses run with `--arms C --throttle 6 --gpu metal` and their default scenario set. Do not run two series at once (`docs/perf/README.md`, "Noise").
- Raw result JSON is gitignored (`docs/perf/results/**/*.json`); only Markdown summaries and `size.json` files are committed.
- The arms differ in three things at once: binding (handle against store-direct), Solid (1.9 against 2.0.0-rc.1) and renderer (2.0.7 against 2.1.0-0). Every table in the results says so.
- Deviation from the spec, to be confirmed by the user at review: the spec's phase 0 names arm V "on TVs". Arm V has no app that runs on a TV (the demo app is on Solid 1.9 and `main`'s API), so the gate is decided on the headless bench and the TV series in this phase is arm M only.

## Review Focus

- A run whose page threw is left out of `summary.md` and the runner exits 1: the comparison must refuse to print a row for a scenario missing from either arm rather than show a blank. Test in Task 3.
- The two harnesses were edited apart (`bench/run.mjs`, `harness/analyze.mjs`, three scenario files): a scenario with the same id may not do the same work. Task 5 records the source diff next to the table.
- Count-mode hooks read 0 on arm V (the store is written without the hooked setters), so `node writes` cannot be compared. Task 3 leaves those columns out.
- Machine load skews one arm of a pass: each pass runs M then V back to back, and Task 5 records the load average per run and repeats a pass whose load exceeds 3.
- An arm prepared from the wrong ref measures the wrong code. Each result JSON carries `source`; Task 5 checks it against the pinned refs before any number is read.

---

### Task 1: The rewrite branch

**Files:**

- Create: branch `solid-2.0` from `main`
- Commit: `docs/superpowers/specs/2026-11-20-solidtv-2.0-multi-backend-design.md`, `docs/superpowers/plans/2026-11-20-phase-0-baseline.md`, `docs/superpowers/plans/2026-11-20-phase-1-solid-2-on-main.md`

**Interfaces:**

- Produces: branch `solid-2.0`, on which every later task of every phase commits.

- [ ] **Step 1: Create the branch**

```bash
git switch -c solid-2.0 main
```

- [ ] **Step 2: Commit the spec and the two plans**

```bash
git add docs/superpowers/specs/2026-11-20-solidtv-2.0-multi-backend-design.md docs/superpowers/plans/2026-11-20-phase-0-baseline.md docs/superpowers/plans/2026-11-20-phase-1-solid-2-on-main.md
git commit -m "docs: design and plans for SolidTV 2.0 on one core with build-time backends"
```

- [ ] **Step 3: Verify**

Run: `git status --short`
Expected: only the two untracked `.docx` files, which are not part of this work and are left alone.

---

### Task 2: `main`'s harness runs one arm

`bench/prepare-arms.mjs` on `main` prepares arms A and B on every run and rebuilds arm C's renderer in place. B is archived from a `../renderer-v2-solid` checkout that this machine does not have, and the installed renderer is an npm package with nothing to build, so no arm runs as the harness stands.

**Files:**

- Modify: `bench/prepare-arms.mjs`
- Modify: `bench/run.mjs:147-148`

**Interfaces:**

- Produces: `prepareArms(options?: { arms?: string[]; skipC?: boolean }): typeof ARMS`. `arms` defaults to `['A', 'B', 'C']`. An arm not listed is not archived, packed, installed or built.

- [ ] **Step 1: Confirm the failure**

Run: `node bench/run.mjs --arms C --scenarios smoke --runs 1 --quick --modes time --out bench/.results-tmp/smoke`
Expected: FAIL while preparing arm B (a `git archive` from `node_modules/@solidtv/renderer`, which is not a repository).

- [ ] **Step 2: Make `prepareArms` prepare only the listed arms**

In `bench/prepare-arms.mjs`, change the signature to `prepareArms({ arms = ['A', 'B', 'C'], skipC = false } = {})`. Guard arm A's two blocks with `arms.includes('A')` and arm B's two with `arms.includes('B')`. Build arm C's renderer only when `arms.includes('C') && !skipC` and its real path is outside any `node_modules` directory (a linked checkout); an installed package is used as it is. In `bench/run.mjs`, pass the parsed arm list: `prepareArms({ arms })`.

- [ ] **Step 3: Run the smoke scenario**

Run: `node bench/run.mjs --arms C --scenarios smoke --runs 1 --quick --modes time --out bench/.results-tmp/smoke`
Expected: exit 0, and `bench/.results-tmp/smoke/summary.md` lists arm C with Solid `8690e01` plus this task's change and renderer 2.0.7.

- [ ] **Step 4: Commit**

```bash
git add bench/prepare-arms.mjs bench/run.mjs
git commit -m "bench: prepare only the arms a run asks for"
```

---

### Task 3: `bench/compare.mjs`

**Files:**

- Create: `bench/compare.mjs`
- Test: `bench/compare.test.mjs`

**Interfaces:**

- Consumes: `readResults(dir)` from `bench/harness/analyze.mjs`, which returns the parsed result objects of a directory. Each has `scenario`, `arm`, `mode`, `run`, `stats`, `source`; time results carry `stats.total.mean`, `stats.handler.mean`, `stats.frame.mean`; alloc results carry `bytesPerOp` with a `total` and one entry per bucket in `BUCKETS` (the framework bucket is the one `chunkOf` returns for `framework.js`); count results carry the field the summary prints as `flex passes` (see `countStats`).
- Produces:
  - `compareArms(a: object[], b: object[]): Row[]`, where `Row` is `{ scenario: string; totalA: number; totalB: number; handlerA: number; handlerB: number; frameA: number; frameB: number; frameworkBytesA: number; frameworkBytesB: number; flexPassesA: number; flexPassesB: number }`. Each number is the median over that arm's runs of that scenario. Rows are sorted by scenario id.
  - `renderTable(rows: Row[], labels: [string, string]): string`, a Markdown table with one row per scenario. With labels `['M', 'V']` its columns are `scenario`, `M total ms`, `V total ms`, `M/V total`, `M/V handler`, `M/V frame`, `M framework B/op`, `V framework B/op`, `M flex`, `V flex`. A ratio above 1 means the second arm is faster.
  - CLI: `node bench/compare.mjs --a <dir>[,<dir>…] --b <dir>[,<dir>…] --labels <A>,<B> [--out <file.md>]`. It prints the table and writes it when `--out` is given. Phase 1 reuses it with other labels.

- [ ] **Step 1: Write the failing tests**

```js
// bench/compare.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareArms, renderTable } from './compare.mjs';

const time = (scenario, total, handler, frame) => ({
  scenario,
  arm: 'C',
  mode: 'time',
  stats: {
    total: { mean: total },
    handler: { mean: handler },
    frame: { mean: frame },
  },
});

test('a row is the median over runs, per arm', () => {
  const a = [
    time('rows-lr-auto', 0.6, 0.2, 0.3),
    time('rows-lr-auto', 0.4, 0.2, 0.3),
    time('rows-lr-auto', 0.5, 0.2, 0.3),
  ];
  const b = [time('rows-lr-auto', 0.25, 0.1, 0.1)];
  const [row] = compareArms(a, b);
  assert.equal(row.scenario, 'rows-lr-auto');
  assert.equal(row.totalA, 0.5);
  assert.equal(row.totalB, 0.25);
});

test('a scenario missing from one arm throws, naming the scenario and which arm', () => {
  assert.throws(
    () => compareArms([time('page-mount', 20, 1, 1)], []),
    /page-mount.*second/,
  );
});

test('rows are sorted by scenario id', () => {
  const a = [time('virtual-row', 1, 1, 1), time('page-mount', 1, 1, 1)];
  const b = [time('virtual-row', 1, 1, 1), time('page-mount', 1, 1, 1)];
  assert.deepEqual(
    compareArms(a, b).map((r) => r.scenario),
    ['page-mount', 'virtual-row'],
  );
});

test('the table is labelled and shows a ratio above 1 when the second arm is faster', () => {
  const rows = compareArms(
    [time('page-mount', 20, 1, 1)],
    [time('page-mount', 10, 1, 1)],
  );
  const table = renderTable(rows, ['M', 'V']);
  assert.match(
    table,
    /\| scenario \| M total ms \| V total ms \| M\/V total \|/,
  );
  assert.match(table, /\| page-mount \| 20\.000 \| 10\.000 \| 2\.00 \|/);
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `node --test bench/compare.test.mjs`
Expected: FAIL, `Cannot find module './compare.mjs'`.

- [ ] **Step 3: Implement `compareArms`, `renderTable` and the CLI in `bench/compare.mjs`**

A metric with no result in a mode (for example no alloc run) is `NaN` and renders as `n/a`; only a scenario absent from every mode of one arm throws. Times render with three decimals, ratios with two, bytes as integers.

- [ ] **Step 4: Run the tests**

Run: `node --test bench/compare.test.mjs`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add bench/compare.mjs bench/compare.test.mjs
git commit -m "bench: compare.mjs joins two arms' results by scenario"
```

---

### Task 4: Arm V's checkouts and the size script

**Files:**

- Create (outside the repository): `../phase0-arms/solid` (a worktree of this repository at `origin/v2`), `../phase0-arms/renderer` (a worktree of `../solid-renderer` at its `origin/v2`)
- Create: `bench/size.mjs` (from `origin/v2`)

**Interfaces:**

- Produces: `node bench/size.mjs --out <file.json>` in either checkout, writing `{ everyExport: { minified, gzip }, appSlice: { minified, gzip } }` byte counts as `v2`'s script does.

- [ ] **Step 1: Create the two worktrees side by side**

`v2`'s `package.json` links `@solidtv/renderer` to `../renderer`, so the two must be siblings.

```bash
git worktree add --detach ../phase0-arms/solid origin/v2
git -C ../solid-renderer worktree add --detach ../phase0-arms/renderer origin/v2
```

- [ ] **Step 2: Build the renderer, then install arm V**

```bash
pnpm --dir ../phase0-arms/renderer install --frozen-lockfile
pnpm --dir ../phase0-arms/renderer build
pnpm --dir ../phase0-arms/solid install --frozen-lockfile
```

Expected: `node -p "require('../phase0-arms/solid/node_modules/@solidtv/renderer/package.json').version"` prints `2.1.0-0`.

- [ ] **Step 3: Run arm V's smoke scenario**

Run, in `../phase0-arms/solid`: `node bench/run.mjs --arms C --scenarios smoke --runs 1 --quick --modes time --out bench/.results-tmp/smoke`
Expected: exit 0; the summary lists Solid `449167c` and renderer 2.1.0-0.

- [ ] **Step 4: Bring the size script to this branch**

```bash
git show origin/v2:bench/size.mjs > bench/size.mjs
```

Change only what `main` forces: the compiler options stay `generate: 'universal'`, `moduleName: '@solidtv/solid'`; drop `@solidjs/universal` from `external` if the build warns it is unused. Add `bench/.size` to `.gitignore` under the existing "benchmark arms and outputs" comment.

- [ ] **Step 5: Verify it runs on both arms**

Run: `node bench/size.mjs --out bench/.results-tmp/size-m.json` here, and `node bench/size.mjs --out bench/.results-tmp/size-v.json` in `../phase0-arms/solid`.
Expected: both exit 0 and write four positive byte counts each. Arm V's app slice is within 2% of 65,320 / 18,967 bytes, the figures `v2` recorded.

- [ ] **Step 6: Commit**

```bash
git add bench/size.mjs .gitignore
git commit -m "bench: size.mjs from v2, for the size budget"
```

---

### Task 5: The measured series and the gate

**Files:**

- Create: `docs/perf/results/2026-11-phase0/README.md`
- Create: `docs/perf/results/2026-11-phase0/compare.md`
- Create: `docs/perf/results/2026-11-phase0/size-m.json`, `size-v.json`
- Create: `docs/perf/results/2026-11-phase0/M/pass{1,2,3}/summary.md`, `V/pass{1,2,3}/summary.md`

**Interfaces:**

- Consumes: Task 2's harness, Task 3's `compare.mjs`, Task 4's arm V checkout and `size.mjs`.
- Produces: `README.md` with the gate's verdict, which phase 2 onward reads; `size-m.json`, whose `appSlice` is the WebGL size budget of spec section 7.

- [ ] **Step 1: Build both arms once, including the count build**

Run here and in `../phase0-arms/solid`: `node bench/run.mjs --arms C --modes time,alloc,count --runs 1 --quick --out bench/.results-tmp/warm`
Expected: exit 0 in both.

- [ ] **Step 2: Run three passes, M then V in each**

For `N` in 1, 2, 3, with `OUT=$(pwd)/docs/perf/results/2026-11-phase0`:

```bash
node bench/run.mjs --arms C --modes time,alloc,count --runs 1 --skip-build --out "$OUT/M/pass$N"
(cd ../phase0-arms/solid && node bench/run.mjs --arms C --modes time,alloc,count --runs 1 --skip-build --out "$OUT/V/pass$N")
```

Expected: each command exits 0 and writes a `summary.md` covering all 18 scenarios. If a summary records a 1-minute load average above 3, delete that pass's two directories and run the pass again.

- [ ] **Step 3: Check each arm measured the pinned code**

Run: `grep -h "solid\|renderer" docs/perf/results/2026-11-phase0/*/pass1/summary.md | sort -u`
Expected: arm M lists this branch's `HEAD` with no `+dirty` and renderer 2.0.7; arm V lists `449167c` and 2.1.0-0.

- [ ] **Step 4: Join the arms**

```bash
node bench/compare.mjs --a docs/perf/results/2026-11-phase0/M/pass1,docs/perf/results/2026-11-phase0/M/pass2,docs/perf/results/2026-11-phase0/M/pass3 --b docs/perf/results/2026-11-phase0/V/pass1,docs/perf/results/2026-11-phase0/V/pass2,docs/perf/results/2026-11-phase0/V/pass3 --labels M,V --out docs/perf/results/2026-11-phase0/compare.md
```

Expected: a table of 18 rows.

- [ ] **Step 5: Record the sizes**

Copy `bench/.results-tmp/size-m.json` and `size-v.json` from Task 4 into `docs/perf/results/2026-11-phase0/`.

- [ ] **Step 6: Write `README.md`**

It contains, in this order:

1. The environment: both arms' Solid, Solid-JS and renderer versions, the Chromium version, the flags, the load averages.
2. The three differences between the arms (Global Constraints) and how to read around them: `framework B/op` and the handler column are the binding's; `total` also carries Solid's own cost.
3. The output of `git diff origin/main origin/v2 --stat -- bench/src/scenarios bench/harness` and one line per changed scenario file saying whether the work it does differs.
4. `compare.md`'s table.
5. Spec section 7's rows, each with M, V and whether V is at or better than M: steady-state garbage (framework bytes per op), press cost (`total`), node creation (`poster-mount`, `text-flex-mount-new`, `text-flex-mount-same`: `total` and framework bytes), layout (flex passes).
6. Sizes: M and V, minified and gzip, for the app slice and for every export; and the budget, which is M's app slice.
7. **The gate.** Store-direct is _confirmed_ when V's `total` is at or below M's in at least 12 of the 18 scenarios and V's framework bytes per op are at or below M's in every `rows-*` scenario and in `virtual-row`. Otherwise it is _returned to the user_. State which, and list the scenarios on the wrong side.

- [ ] **Step 7: Commit**

```bash
git add docs/perf/results/2026-11-phase0
git commit -m "perf: phase 0 results, main against v2's store-direct binding"
git tag phase0-arm-m
```

The tag marks the code arm M measured (`main` plus this phase's harness commits). Phase 1 builds arm M from it again.

- [ ] **Step 8: Stop for the user**

Report the verdict and the table. Phase 2 does not start on a _returned_ verdict, and on a _confirmed_ one only after the user has seen it. Phase 1 does not depend on this result.

---

### Task 6: Arm M on the TVs (operator)

This task needs the devices of `../solid-demo-app/BENCHMARKING.md` (LGWhite, LGNew, Samsung M70A) on the local network and is run by the user or with them.

**Files:**

- Create: `docs/perf/results/2026-11-phase0/devices.md`

**Interfaces:**

- Produces: `devices.md`, the per-device baseline that spec section 7's "Device" and "Startup" rows compare against in phases 3 and 4.

- [ ] **Step 1: Point the demo app at this checkout**

In `../solid-demo-app` on `main`, set `"@solidtv/solid": "link:../solid"` in `package.json`, run `pnpm install`, and build this repository with `pnpm build` first (the link consumes `dist`).

- [ ] **Step 2: Run the demo's benchmark on LGWhite and on one of LGNew or the Samsung**

Follow `BENCHMARKING.md`: clear `localStorage.benchmarkRuns`, inject the boot hash with `displaySize=20&posterScale=0.5&arm=M`, five runs per device in one session.

- [ ] **Step 3: Record**

`devices.md` lists per device: anim FPS (pooled mean), p95 frame time, `animMaxFrameTimeMs`, key presses, uploaded textures, and on LGWhite the time at which the bundle starts running and the time the first screen completes, measured as the 2026-10-16 study did. It also records the demo commit and this repository's commit.

- [ ] **Step 4: Restore the demo's dependency and commit here**

```bash
git -C ../solid-demo-app checkout -- package.json pnpm-lock.yaml
git add docs/perf/results/2026-11-phase0/devices.md
git commit -m "perf: phase 0 device baseline for main"
```
