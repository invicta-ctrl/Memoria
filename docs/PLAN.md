# Plan

**Goal:** Memoria is Earl's second brain and daily cockpit on iPhone, iPad and PC. Opening it shows within seconds what matters today, and one tap acts on it.

This file holds the order of work and what done means. [CURRENT.md](CURRENT.md) holds the state of each branch, and [SPEC.md](../SPEC.md) how the app works.

## Order

| Stage | State | Done when |
|---|---|---|
| 1. Launcher | Built with sample data and merged. Redesign round two is under way | Every task under "Tasks now" is done |
| 2. Hardening | Not started | Every check in SPEC.md passes in CI. It installs and opens offline on Earl's iPhone, and an update never loses data. Saved data survives a schema change and can be exported and restored. A security review of headers, storage and dependencies has no open finding |
| 3. Brain | Not started, and no specification is accepted. Do not build it | Earl accepts a specification after stage 2 |

## Settled by Earl

| Date | Decision |
|---|---|
| 2026-12-25 | The name is Memoria on phone and PC |
| 2026-12-25 | It works without AI; AI only adds to it. AI tools may read, suggest links and add notes, never edit or delete |
| 2026-12-26 | On iPhone it stays a web app for now |
| 2026-12-26 | The [first redesign](looks/home-pulse/decisions.md) is approved, with shadcn/ui under the shared controls |
| 2026-12-26 | Look: "a video game dashboard but a blend of professionalism". Mobile first |
| 2026-12-26 | Home is a dashboard: the profile and general information about every area. Pressing a box opens its place, with no "Open in Pulse" button |
| 2026-12-26 | Body's Today screen is "Day as a timeline" |
| 2026-12-26 | Runs are a log: read by AI from Runna or Strava screenshots, or typed in |
| 2026-12-26 | No Cloudflare for now. The laptop serves Memoria on the home network while it is on |
| 2026-12-26 | Mind map: "the mindmap should look like mindcorpus or obsidian". Then: "Keep the 3D brain in Mind too, as a second view next to the new Obsidian-style graph, instead of removing it." |

## Tasks now

Numbers are not reused. Task 1, finding notes again, is merged.

| # | Task | Status and branch | Done when | Waits for Earl |
|---|---|---|---|---|
| 2 | Shell and Home dashboard | In progress, `feat/shell-redesign` | Home follows `docs/redesign/contract.md` on that branch, task 4 has audited it, and Earl has seen before and after at iPhone and iPad size, light and dark | Yes to merge |
| 3 | Shared components, then the areas, in waves | Paused for usage, still that session's, `feat/components-rebuild`. `Board` comes first because Home needs it, and the shell branch merges that commit. Body belongs to task 5 | As task 2, for each wave | Yes to merge |
| 4 | Independent design audit with `impeccable` and `hallmark` | In progress, no branch: it only reports. Not published in the repository yet | A baseline of `main` and a report on tasks 2 and 3, each finding fixed or answered | Nothing |
| 5 | Body: Today, Train, Eat, Cook | In progress, `claude/project-thread-24vs2y`. The data foundation is built, pull request 5; the screens wait for `Board` and the contract | The steps in `docs/looks/body/spec-change.md` on that branch, one pull request each. Typed runs first | Yes to merge. Accepting the rest of that specification change: only the look and the runs are settled, and the data foundation was built before that answer. Also food targets, budget, training days, equipment, foods to avoid |
| 6 | Serve Memoria on the home network from the laptop | Not started | A phone on the same Wi-Fi opens it, and nothing outside that network can | Yes to one firewall rule and to starting at sign-in |
| 7 | Try it on a real iPhone and iPad | After task 6 | Each item under "Not verified" in CURRENT.md is tried and written down | Trying it |

For task 6: `npm run preview` listens on this PC only, and ports 8788, 8790 and 8791 are taken. Over plain `http` an iPhone gives no offline use, microphone or in-app update, so those parts of task 7 need `https` later.

## Later

Known gaps in CURRENT.md are fixed with the area they belong to, or alone when Earl asks. Everything below needs an accepted specification first.

- **Reading run screenshots with AI.** It needs a server. The proposal uses Cloudflare, which is off for now.
- **Adding and editing a person** in Network. Home's profile card needs it to show real details.
- **Backend** (Phase 1 in SPEC.md): sign-in, sync, transcription and remote MCP.
- **Brain, first slice:** a read-only search of Earl's notes that shows Earl's own words first. It is a proposal in the private `Plan/` folder.
