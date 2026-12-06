# PulseGraph MCP

Local-first **AI agent project tracker & visual memory**: a proof-gated MCP server,
an append-only event log inside your repo, and a live dashboard that grows into a
neural-network view of everything your agent has done.

No database. No cloud. No accounts. Data lives in `<project>/.pulsegraph/` and is
safe to commit.

```
npx pulsegraph ui        # dashboard on http://127.0.0.1:4321
npx pulsegraph mcp       # stdio MCP server for Claude Code / OpenCode / Antigravity / FreeBuff
npx pulsegraph bootstrap # reconstruct history from git + code markers
npx pulsegraph export    # single-file, offline report.html
```

## Install

Requires **Node.js 20+** and (for bootstrapping) `git`.

Once the package is on the registry:

```bash
npm install -g pulsegraph    # or use without installing: npx pulsegraph ui
pulsegraph ui                # dashboard on http://127.0.0.1:4321
```

Nothing else is required: the dashboard bundle ships inside the package, and the
CLI is pre-bundled, so there is no build step and no TypeScript at runtime.

### From source

```bash
git clone https://github.com/KIOYAM/Ledger.git pulsegraph
cd pulsegraph
npm install        # the prepare script builds every package
node bin/pulsegraph.mjs ui
```

Installing straight from GitHub with `npm install -g github:KIOYAM/Ledger` is
not supported: npm refuses global installs of a workspace root. Publish through
`dist-package/` instead (below).

`npm run build` compiles the TypeScript packages, bundles the dashboard into a
single `packages/ui/dist/index.html` (~520 KB, also the template for the offline
report), and finally inlines the private `@pulsegraph/*` workspaces into
`packages/cli/dist/index.js` so the published package has no workspace deps.

### Building a release

```bash
npm run package                 # build + typecheck + tests + assemble dist-package/
npm publish ./dist-package      # from an account with publish rights
```

Verify the exact artifact a user would get:

```bash
npm pack ./dist-package
npm install -g ./pulsegraph-1.0.0.tgz
pulsegraph --help
pulsegraph ui --no-open --port 4399
```

Publishing goes through `dist-package/` because npm refuses global installs for
a manifest that declares `workspaces` ("Workspaces not supported for global
packages"). The assembled manifest drops the workspaces and ships only `bin/`,
the bundled CLI and `packages/ui/dist`. Runtime dependencies are `express`,
`zod` and `@modelcontextprotocol/sdk`; every workspace is inlined.

## Quick start

1. **Start the dashboard** — `node bin/pulsegraph.mjs ui --project /path/to/your/project`
   (or run it inside the project with no `--project`). It opens
   `http://127.0.0.1:4321`.
2. **Connectors & Projects** — PulseGraph detects Claude Code, OpenCode,
   Antigravity and FreeBuff, shows you a **preview of every file it will touch**,
   and only writes after you approve. It:
   - backs up each existing config to `<file>.pulsegraph-backup-<timestamp>`,
   - merges the `pulsegraph` MCP server entry into the tool's JSON config,
   - injects `PULSEGRAPH_SKILL.md` into the tool's skills folder,
   - appends a marked rules block to `CLAUDE.md` / `AGENTS.md`.
3. **Bootstrap or work.** Click *Bootstrap existing project* for an instant
   historical baseline, or let the agent record tasks through MCP — the graph
   updates live over SSE.

## How the memory works

```
<project>/.pulsegraph/
├── events.jsonl   append-only log (one JSON event per line, merge-friendly)
├── graph.json     materialized state, always rebuilt by folding the log
└── report.html    standalone dashboard snapshot, regenerated on every write
```

`graph.json` is never authoritative: it is derived from `events.jsonl` by a pure
reducer, so a stale or hand-edited snapshot is repaired on the next read.

Events: `PROJECT_ATTACHED`, `TASK_STARTED`, `TASK_COMPLETED`, `TASK_SUGGESTED`,
`TASK_PROOF_REJECTED`, `BASELINE_BOOTSTRAPPED`. Each carries the fully materialized
node(s) it produced, which is what makes replay byte-for-byte deterministic.

## The proof gate

`complete_task` refuses to mark work complete without evidence:

- `proof.rawEvidence` must be at least **15 characters** of real output,
- filler (`ok`, `done`, `passed`, `n/a`, repeated characters) is rejected,
- `proof.verified` must be `true`.

A rejected completion moves the node to `awaiting_proof` and returns instructions
to run tests/build/`git diff` and resubmit. On success the node is completed and
every `suggestedNextTasks` entry becomes a connected pending node
(`origin: ai_suggestion`, relation `suggested_next`).

## MCP tools

| Tool | Purpose |
| --- | --- |
| `get_project_context` | Scope, open tasks, recent milestones, impact warnings for `focusFiles`. Call first. |
| `start_task` | Creates an `in_progress` node with real start time, optionally branching from `parentNodeId`. |
| `complete_task` | Hard proof gate, then completion + auto-branching of suggested next tasks. |
| `query_impact` | Graph traversal: everything completed/open that touches files or modules you are about to edit. |
| `scan_existing_project` | Deterministic archaeology: git log, tree, manifests, README, TODO/FIXME. No model, no guessing. |
| `seed_baseline_graph` | One-time mid-project baseline (historical completed nodes require proof). |

## Mid-project adoption

`scan_existing_project` produces a digest of the last 80 commits (with file stats),
directory structure, manifests, README and code markers. The agent interprets that
digest and calls `seed_baseline_graph` once; the CLI does the same deterministically
with `pulsegraph bootstrap`. Either way, historical nodes carry `git_commit` proof,
and future `start_task` calls branch from them.

## Dashboard

- **Neural Flow** — React Flow + dagre mind-map (LR/TB), colour-coded by category
  (bug fix red, enhancement blue, mixed purple, pending dashed amber, bootstrapped
  slate) with a detail drawer showing reason, work done, proof evidence, impact
  areas, files and timestamps.
- **Kanban** — Pending/Suggested → In Progress → Awaiting Proof → Completed, with
  category filter and search.
- **Daily Timeline** — start → complete → push per day, duration, agent badge,
  jump-to-node.
- **Connectors & Projects** — attach/switch folders, bootstrap, preview + approve
  connector changes, download `report.html`.

## Dashboard passphrase (optional)

The dashboard binds to `127.0.0.1` only and rejects foreign origins, but anyone
who can use this computer can open it. To require a passphrase:

```bash
pulsegraph passphrase set      # prompts (or --file ./secret.txt)
pulsegraph passphrase status
pulsegraph passphrase remove
pulsegraph ui                  # now serves a lock screen first
```

- Stored as a **scrypt** hash (N=16384, r=8, p=1, random 16-byte salt) in
  `~/.pulsegraph/auth.json` — no plaintext, never inside the project folder.
- Sessions live in memory only (`HttpOnly`, `SameSite=Strict`, 12 h). Restarting
  the server, or `POST /api/lock`, requires unlocking again.
- Eight failed attempts per minute are allowed, then `429`.
- One-off passphrase without storing one: `PULSEGRAPH_PASSPHRASE=... pulsegraph ui`.
  (`--passphrase` works too, but command-line values land in shell history.)
- Only the unlock screen is served until a valid session exists: every `/api/*`
  route returns `401 LOCKED`, and `/api/health` reports `{ "locked": true }`
  without leaking the project path.

### What a local passphrase can and cannot protect

It protects **the dashboard and its data** — another account on a shared machine,
a browser tab left open, a colleague on the same network session.

It does **not** protect the source code. Code that runs on a user's machine is
readable by that user: the JavaScript is plain text, `tsc` output is readable, and
native binaries can be decompiled. Minifying or obfuscating raises the effort
slightly and is not security. Real source protection requires the code to stay on
a machine you control (hosted API, clients hold only a token). That is a product
decision, not a flag.

## Repository layout

```
bin/pulsegraph.mjs      launcher
packages/core           schemas, storage (events+graph), scanner, report compiler, registry
packages/mcp-server     stdio MCP server (6 tools)
packages/connectors     OS-aware detection, safe config merging, skill/rules injection
packages/server         node:http + SSE dashboard API
packages/ui             React + Tailwind + React Flow, bundled to one file
packages/cli            command implementations
scripts/smoke.ts        end-to-end test of the whole agent workflow
scripts/demo.ts         seeded demo dashboard (no real repo needed)
.claude/skills          agent skills: refero-design, gsap, lenis, react-bits (+ graphify)
AGENTS.md               cross-tool agent instructions (skills + UI craft workflow)
```

## Development

```bash
npm run build      # core → connectors → mcp → server → cli → ui
npm test           # 62 unit/integration tests (vitest)
npm run smoke      # end-to-end: scan → seed → proof gate → SSE → report
npm run typecheck  # strict tsc across packages
npm run demo       # sample graph in the OS temp folder on :4321 (no real repo needed)
```

Tests cover log replay determinism, the proof gate (rejection and acceptance), the
report compiler, git scanning, connector merging/backups/idempotency, every MCP
tool, the SSE server and the passphrase gate.
