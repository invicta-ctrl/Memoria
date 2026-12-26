# Plan

**Goal:** Memoria is Earl's second brain and daily cockpit on iPhone, iPad and PC. Opening it shows within seconds what matters today, and one tap acts on it.

This file holds the order of work and what done means. [CURRENT.md](CURRENT.md) holds the state of each branch, and [SPEC.md](../SPEC.md) how the app works.

## Order

| Stage | State | Done when |
|---|---|---|
| 1. Launcher | Built with sample data and merged, with redesign round two for everything but Body. Hosting on Cloudflare is being set up | Every task under "Tasks now" is done |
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
| 2026-12-26 | Memoria is hosted on Cloudflare behind a private sign-in, built and deployed from `main` automatically. This replaces serving it from the laptop |
| 2026-12-26 | Its own sign-in page with a username and password, and a guided first-time setup with a walkthrough and a profile that is already filled in. Cloudflare's lock stays until Earl says yes |
| 2026-12-26 | The Body specification change is accepted ([spec-change.md](looks/body/spec-change.md)); reading screenshots still waits for a server |
| 2026-12-26 | The profile looks like a character's profile in a game, with a photo, nickname and a bar for the share of life lived. The dashboard gets a full-body avatar and floating 3D pieces. Neat, few words, no technical details, and no thesis there for now. Pictures and rules: [direction.md](looks/player/direction.md) |

## Tasks now

Numbers are not reused. Task 1, finding notes again, task 2, the shell and Home dashboard, and task 3, the shared components and every area but Body, are merged. Task 6, serving from the laptop, is no longer needed.

| # | Task | Status and branch | Done when | Waits for Earl |
|---|---|---|---|---|
| 4 | Independent design audit with `impeccable` and `hallmark` | In progress, no branch: it only reports. Not published in the repository yet | A baseline of `main` and a report on tasks 2 and 3, each finding fixed or answered | Nothing |
| 5 | Body: Today, Train, Eat, Cook | In progress, the Body session, paused. The data foundation is merged (pull request 5) and the screens come next, on `Board` and the contract | The steps in [spec-change.md](looks/body/spec-change.md), one pull request each. Typed runs first | Yes to merge. Food targets, budget, training days, equipment, foods to avoid |
| 8 | Own sign-in and first-time setup | Built, `feat/own-login` | Earl has made the account on the live address and says yes to taking Cloudflare's lock off | Making the account; yes to the lock |
| 7 | Try it on a real iPhone and iPad | Memoria is live; waits for the go-ahead to add it to the Home Screen | Each item under "Not verified" in CURRENT.md is tried and written down | Trying it |
| 9 | Game-style profile and dashboard, after [Earl's three pictures](looks/player/direction.md) | In progress, `feat/player-look` (cloud) | Both screens follow direction.md on phone and PC, in the checks' three sizes | A look at pictures of both before it replaces today's Home |
| 7 | Try it on a real iPhone and iPad | Waits for the live address | Each item under "Not verified" in CURRENT.md is tried and written down | Trying it |

## Later

Known gaps in CURRENT.md are fixed with the area they belong to, or alone when Earl asks. Everything below needs an accepted specification first.

- **Reading run screenshots with AI.** It needs server code, which no accepted specification covers yet. The proposal uses Cloudflare.
- **Adding and editing a person** in Network. Home's profile card needs it to show real details.
- **Backend** (Phase 1 in SPEC.md): sync, transcription and remote MCP.
- **Brain, first slice:** a read-only search of Earl's notes that shows Earl's own words first. It is a proposal in the private `Plan/` folder.
