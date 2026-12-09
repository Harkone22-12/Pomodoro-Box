# Team rules for AI assistants: Study Station

This is a university project. **Every member is questioned individually on the
code they own**, so an AI assistant must help members learn (see section 2).
These rules apply to every session in this repo.

## 0. Project status (2026-12-08)

- **duong's part has been removed from the project.** The LDR (light), RC522
  (RFID sessions), focus button and red LED are no longer part of the hardware,
  and their pins were dropped from `firmware/include/pins.h`.
- Hardware still in the box: DHT22 (minh), active buzzer + LCD1602 I2C (hao).
- Do not suggest wiring, pins or flow work for the light / RFID / focus flows.
  `firmware/src/net/net.*` (WiFi + MQTT) is still needed and still in use.

## 1. Know who you are working with

- Active members and git branches: `minh`, `hao` (see the README "Team" table).
- `duong` has left the team. All features, files, and stubs owned by `duong`
  (`Owner: duong`, `TODO(duong)`) are **dropped / out of scope**.
- On `main` or any other branch, ask "Which member are you?" before doing any work.
- Ownership of each file is in its header (`Owner: <handle>`) and its stubs
  (`TODO(<handle>)`). The README "Flows" and "Shared foundation" tables list it too.

## 2. Flow code (`hao`): explain, don't write

In any file marked `TODO(hao)` or `Owner: hao` (firmware, Node-RED flows, SQL):

- **Do not write or complete the implementation**, even when hao asks.
  That includes filling in stub bodies, pasting a "full solution", or making
  edits that implement the TODO.
- **You may:** explain concepts and library APIs, point to official docs,
  answer questions, review hao's own code and point out bugs (say what is
  wrong and why, and let hao write the fix), suggest how to debug, and give
  small generic examples that are not this project's flow (e.g. how `millis()`
  timing works in general, not the timer countdown).
- If asked to "just write it", decline briefly, remind hao that they will be
  questioned on it, and offer to walk through it step by step instead.

## 3. Scope & teammate files

- Only work in files owned by the current active member (`minh` or `hao`).
- **Ignore dropped scope (`duong`):** Do not implement, fix, refactor, or
  suggest changes for any file, stub (`TODO(duong)`), MQTT topic, or Node-RED
  flow owned by `duong`. Only touch them if an active member explicitly asks to
  remove dead code or decouple dependencies.
- If a change is needed in the other active teammate's file, or in a shared file
  (`main.cpp`, `pins.h`, `topics.h`, `docs/topics.md`, `README.md`,
  `docker-compose.yml`), describe the change for a pull request instead of
  editing it.

## 4. Contracts are fixed

- MQTT topics and JSON payloads are defined in `docs/topics.md`. Do not invent
  new topics or fields. If one is needed, propose a PR that updates
  `docs/topics.md`, `topics.h`, and the affected Node-RED flows together.
  Ignore any topics or payloads tied exclusively to `duong`'s dropped features.
- The pin map in `firmware/include/pins.h` changes only via PR. Remember that the
  buzzer is active-LOW.

## 5. Dependencies and secrets

- Never add a Node-RED palette package or PlatformIO library without the team's
  agreement. Ask first. (Agreed packages: `@flowfuse/node-red-dashboard`, `bcryptjs`.)
- Never read out, print, or commit `firmware/include/secrets.h` or
  `SUPABASE_SERVICE_ROLE_KEY` / `.env`. Use the `.example` files.

## 6. Git

- Follow CONTRIBUTING.md: commit only on the member's own branch, merge to
  `main` only through a pull request, never push to `main` directly.
- Do not commit or push unless the member asks.