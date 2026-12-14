# Node-RED Minh - Backend Beginner-Friendly Refactor Plan

> **For agentic workers:** Implementing inline per user approval.

**Goal:** Rewrite the JavaScript inside all 12 function nodes of tab `Minh - Backend` in `nodered/flows.json` into step-by-step, beginner-friendly Node-RED code with concise Vietnamese comments while keeping 100% identical behavior.

**Architecture:** Capture an exact input/output baseline snapshot from the current 12 function nodes across all project requirements (DHT22 basic, YC4, YC5, YC11, Timer & pageview routing), replace only the `func` strings of the 12 nodes in `nodered/flows.json`, and verify strict output equivalence + zero changes to `LaHao - Backend` or node wiring.

**Tech Stack:** Node-RED function nodes (JavaScript), Node.js (`vm.Script`, `assert/strict`), Python 3 (JSON transform).

**Spec:** `docs/superpowers/specs/2026-12-14-nodered-beginner-style-design.md`

## Global Constraints
- Touch ONLY the `func` property of the 12 function nodes in `tab_minh` (`Minh - Backend`).
- Leave `LaHao - Backend`, all node IDs, positions, labels, and `wires` 100% unchanged.
- Do not use `? :`, `??`, `=>`, `.filter()`, `.map()`, `Object.entries()`, `Object.values()`, `.padStart()`, `.slice().reverse()`, spread `{ ... }`, or shorthand object properties.
- Keep comments short, clear, and easy to understand.
- Leave `nodered/minh_logic.js` and `nodered/minh_logic.test.js` untouched.

## Review Focus
1. Session expiration boundary (`Date.parse(s.expiresAt) <= Date.now()` vs `>`): must block expired sessions in `fn_validate_dht`, `fn_prep_get_sessions`, and `fn_prep_insert_session`.
2. `fn_prep_insert_session` timer clamping (`1..targetMin`) and clearing `global.set("activeTimer", null)` only when `timer && timer.startedAt` exists.
3. `fn_ui_chart_24h` UTC+7 day boundary and reverse iteration order (Supabase returns `started_at.desc`, chart needs chronological ascending days).
4. `fn_analyze_optimal` cold start (`< 5` valid sessions), UTC+7 hour bucketing (`(utcHour + 7) % 24`), Bayesian average (`m = 3`), and tie-breaking (`avg > bestAvg`).
5. `fn_supa_prep` and `fn_supa_parse` error status codes (`500` missing env, `502` non-numeric statusCode, preserving `>= 400` codes) and header cleanup (`delete msg.headers; delete msg.prefer;`).

---

### Task 1: Baseline Snapshot & Requirement Test Suite
- Create scratch verifier `verify_minh_flows.mjs` covering all 12 nodes and 4 requirement flows (DHT22 basic, YC4, YC5, YC11) plus structural diff check vs `git show HEAD:nodered/flows.json`.
- Run in `--record` mode against current `nodered/flows.json` to save exact baseline outputs.

### Task 2: Rewrite 12 Function Nodes in `nodered/flows.json`
- Rewrite `func` of:
  - `fn_validate_dht`, `fn_ui_dht_live` (DHT22 basic)
  - `fn_save_timer`, `fn_prep_insert_session`, `fn_after_insert_session` (YC4)
  - `fn_filter_overview`, `fn_prep_get_sessions`, `fn_ui_chart_24h` (YC4, YC5)
  - `fn_analyze_optimal`, `fn_ui_insights` (YC11)
  - `fn_supa_prep`, `fn_supa_parse` (Supabase helper)

### Task 3: Full Verification
- Run `verify_minh_flows.mjs` (compare against baseline snapshot, assert zero shorthand, assert `LaHao - Backend` and all non-`func` fields unchanged, assert `vm.Script` syntax OK for all 22 function nodes).
- Run `node --test nodered/minh_logic.test.js`.
