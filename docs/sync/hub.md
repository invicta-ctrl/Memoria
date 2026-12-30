# The hub protocol (for Astral Brain)

A hub is a program on the owner's PC that exchanges **knowledge** with Memoria: notes, topics, links, "Not related" and the PC's heartbeat. Nothing else. All requests are HTTPS to Memoria's own address (a setting in the hub; locally `npm run preview` serves `http://127.0.0.1:8800`).

**Status: the server side is built (pairing, sync, heartbeat). A change to it is made here in the same commit.**

## Every request

- Send **no `Cookie` and no `Origin`** header: make the calls from native code (Rust), not from a web view. A request with a browser's `Origin` is refused (403).
- Send `X-Memoria-Client: hub`.
- Send JSON with `Content-Type: application/json` and a `Content-Length`.
- Do not follow redirects. Answers are JSON; an error is `{"message": "..."}` in plain words.

## 1. Pairing, once

The owner opens Core on a signed-in phone or PC, asks for a code and types it into the hub. The code is 12 letters and digits shown as `XXXX-XXXX-XXXX`, lasts **10 minutes**, works **once**, and asking for a new one ends the old one.

```
POST /api/session
{"pair": "K7MQ-2XHD-9PRT", "name": "Astral Brain"}
```

`pair`: with or without dashes, any case. `name`: 1 to 40 characters, shown in Core.

| Status | Body | Meaning |
|---|---|---|
| 200 | `{"token": "<43 characters>", "id": "<16 characters>"}` | Keep the token in Windows Credential Manager. It is not shown again; the server keeps only its hash. No cookie is set. |
| 401 | message | Wrong, used or expired code. |
| 409 | message | Five hubs are already paired, or there is no owner yet. |
| 429 | message, `Retry-After` seconds | Too many wrong tries (5 from one address in 15 minutes, 60 from everywhere in an hour). |
| 400, 403 | message | Unreadable request, or one that looks like a web page's. |

From then on send `Authorization: Bearer <token>`. It ends when the owner removes the hub in Core, when the hub is **not seen for 30 days** (no sync and no heartbeat, counted from pairing for one never used), or when the account is recovered with a new passphrase: every request then answers **401**; delete the token and ask to pair again. It opens **only** `POST /api/sync` and `POST /api/desktop/heartbeat`; every other route, the live socket included, refuses it.

## 2. Sync: `POST /api/sync`

One route both pulls and pushes. Poll it every 30 seconds or so; there is no live socket for a hub.

```json
{"device": "hub-4f9c1a2b7d", "epoch": null, "since": 0, "version": 10}
```

| Field | Rule |
|---|---|
| `device` | 8 to 64 of `A-Z a-z 0-9 -`. Make it once and keep it. |
| `epoch` | Which shared copy you have: `null` the first time, then the last answer's `epoch`. |
| `since` | Your cursor: 0 the first time, then the last answer's `cursor` (or `head` after a taken push). |
| `version` | The data version you understand: **10**. |
| `push` | Only when you have something to send: `{"seq": 7, "rows": [...]}`. **No `part`** (403). |

Answer, status 200:

```json
{"state": "ok", "epoch": "…", "head": 42, "version": 10, "applied": false, "fresh": false, "seen": 0,
 "rows": [{"c": "notes", "p": -3, "v": "{…}", "at": 1767110400000}], "cursor": 42, "more": false,
 "places": {"notes": [-12, 3], "topics": [0, 4], "noteLinks": [0, 9], "core.devices": null}}
```

- `rows`: the changes after `since`, oldest first. `v` is the record as a JSON string, or `null`: whatever you hold at `(c, p)` is gone. Fetch again with `since = cursor` while `more` is true (a page is at most 500 rows or about 512 KB).
- `fresh: true`: this is another copy than the one you had. Throw your rows away, keep your unsent ones, and use this answer's rows (it starts from 0).
- `applied`: your push was taken; `head` includes it. `rows` is then empty.
- `seen`: the highest `seq` the server ever took from your `device`.
- `refused` (only when above 0): that many pushed rows were left out and the rest was taken: rows that may not leave the PC, removals of notes (section 3), and rows at a place whose record the server cannot read. `refusedRows` names every one of them as `[[c, p], …]`. They count as seen: take them out of your outbox, show them to the person, and do not send them again unchanged. If `refused` is ever larger than the number of names, keep the whole push as unsent and say so.
- `places`: the smallest and largest `p` in use in each list a hub writes, `null` for an empty one, **counting rows you cannot see**. Use it to pick a free place.
- `{"state": "newer"}`: the copy was written by a newer app. Stop and ask for an update.
- `{"state": "full"}`: the day's write limit. Keep your changes, try again after midnight UTC.
- `head: 0`: no device has synced yet. You cannot push until one has.

### Errors

| Status | Meaning | What to do |
|---|---|---|
| 400 | Unreadable, body over 4 MB, a record over 1,500,000 characters or bytes, more than 1000 rows, or a row that must never be sent (a person, a device's own Mind row) | A bug or a record too large: keep it on the PC and say so; do not retry as it is |
| 401 | Not paired, or removed | Forget the token, pair again |
| 403 | The whole push is refused: a list that is not knowledge; over or instead of a record you cannot see; a note whose earlier block is missing or changed; another record at a place that is taken; a second record under a taken id; a `part`; or a browser's `Origin` | Pull, rebuild the row from what you were given; if it is refused again it is a bug |
| 500 | Server fault; nothing was written | Retry with the same body, waiting longer each time |

## 3. Records

A row is `{"c": list, "p": position, "v": JSON string or null, "at": ms}`. **The place `(c, p)` is the row's key, not the record's id.** Keep `p` with every record. A record can move (`v: null` at the old place, the record at a new one), so apply rows in order.

- **A new record** gets a `p` nobody holds: take it from `places` of your last answer, one less than the smallest for `notes` and `topics` (newest first), one more than the largest for `noteLinks` (0 for an empty list, and count your own unsent rows too). Pick it once and keep it through every retry; if a push comes back `applied: false`, pick again after pulling.
- **An edit** goes to the same `p`, with the same `id`, and every listed field you were given. **What you were not given you cannot lose:** the server keeps every other field of the stored record. A listed field you leave out is removed.
- **A note's blocks are only added.** Every block it has must still be there, unchanged in every field (`by` included: an AI's words never become the person's). The server refuses the push otherwise.
- **A removal** is `v: null` at its `p`, for topics, links and heartbeats. **A hub removes no note:** such a row is left out and counted in `refused`. Delete notes on a phone or in Memoria.
- "Not related" is not a removal: write the link with `state: "dismissed"`.
- `at` (optional): when the person made the change, in milliseconds.

A hub is given, and may write, only these fields. Of `core.devices` it is given its own row alone; another device's comes as `v: null`. All listed without `?` are needed, or other devices set the row aside as unreadable.

| `c` | Record |
|---|---|
| `notes` | `id` (any unique text, e.g. `note-<random>`), `createdAt` (ISO time), `date` (`YYYY-MM-DD`, the PC's own day), `source` (`text` or `voice`), `durationSec?`, `blocks` (at least one of `{"id","kind":"original"\|"thought"\|"derived","by":"me"\|"ai"\|"other","text","at"}`), `tags` (`[]`), `links` (names written as `[[Name]]`, `[]`), `handles` (`[]`) |
| `topics` | `id`, `name`, `also` (other names, `[]`), `createdAt` |
| `noteLinks` | `id` (`link:<a>~<b>` for two notes, ids sorted; else `link:<noteId>><to>`), `noteId`, `to` (`note:<id>`, `topic:<id>` or `tag:<tag>`), `state` (`linked` or `dismissed`), `by` (`rule`), `why` (you get and send `""`), `at` (ISO time) |
| `core.devices` | `id`, `name`, `kind`, `lastSeen`, `batteryPct?`. Only the hub's own row: its `id` is the `id` you got at pairing (403 for any other). Not needed for the heartbeat below. |

Words that are the person's are `by: "me"`; anything a model wrote is `by: "ai"`.

**Never leaves the PC.** Do not send people, a link to a person, a record marked `private` or `redacted`, one whose `author_role` is anyone but `self` or `ai`, or words that hold or may hold a key or password. The server looks through every row a hub sends, whatever its fields, and leaves such rows out (counted in `refused`); people refuse the whole request.

## 4. The conflict rule

The server never merges. **A push is taken only when `since` equals `head`**, so only from a hub that has seen everything.

1. Pull to the head.
2. Where a record you changed also changed elsewhere, merge it yourself: note blocks, tags and links are the union by id; otherwise the later `at` wins.
3. Push with `since = head`, `epoch` and `version` from the last answer, and a `seq` one higher than your last.
4. `applied: false` means something arrived in between: take the answer's rows and go to 2.
5. **Lost answer:** pull again. If `seen >= seq`, it was taken: drop it from your outbox. Otherwise push again with the same `p` and ids. Sending the same rows twice leaves one record.

## 5. Heartbeat: `POST /api/desktop/heartbeat`

Every 2 minutes while the PC is on. With `cortexReady: true` it turns the phone's "Set up your PC first" into connected, for 10 minutes; `false` ends that at once.

```json
{"platform": "windows", "appVersion": "0.1.0", "cortexReady": true}
```

200: `{"connected": true, "platform": "windows", "appVersion": "0.1.0", "cortexReady": true, "lastSeenAt": "…"}`. `appVersion` is required and must be a version like `1.2.3`, or the answer is 400. 401 as above.
