# Start over, set up from the PC, link the phone (contract)

2026-12-31. **Written before the code**, so that Astral Brain can be built against it. A change is made here first. Sync itself is [hub.md](hub.md); nothing there changes except `"state": "erased"` below.

## Requests from the PC (native code, not a web view)

As in hub.md: no `Cookie`, no `Origin`, JSON with `Content-Type: application/json`, no redirects. Errors are `{"message": "..."}`. Send `X-Memoria-Client: desktop` on every request made **as the owner's session** (below), and `X-Memoria-Client: hub` on those made as the paired hub.

## 1. What there is to set up

`GET /api/account`

```json
{"setUp": false, "claimNeeded": true, "emailOn": true, "salt": null, "signedIn": false, "username": null, "email": null, "pcReady": false}
```

- `setUp: false`: make the account (2). `true`: sign in (3).
- `claimNeeded: true` (only while there is no account): the owner erased Memoria, and only the **claim code** shown then can make the next account. Ask for it.

## 2. Make the account

The passphrase never leaves the PC: send `key`, made from it (below).

1. `POST /api/email/code` `{"email": "a@b.c", "use": "create", "claim": "…"}` → `{"state": "SENT", "again": 60}`
2. `POST /api/email/verify` `{"email", "code": "123456", "use": "create"}` → `{"ticket": "…"}`
3. `POST /api/account` `{"email", "ticket", "key", "salt", "claim", "device": {"kind": "pc", "name": "Astral Brain"}}` → `{"recovery": "…", "token": "…"}`

Where `emailOn` is false, **or `claimNeeded` is true and the owner goes on without email**, skip 1 and 2 and send `username` (3 to 32 of `a-z 0-9 . _ -`) instead of `email` and `ticket`.

- `claim`: 32 letters and digits, with or without dashes, any case. Leave it out when `claimNeeded` is false.
- `recovery`: **show it once** and have the owner save it.
- `key` = base64url without padding of PBKDF2-SHA-256(passphrase in Unicode NFKC, as UTF-8; salt = the bytes of `salt`; 600,000 rounds; 32 bytes). For a new account `salt` is 16 random bytes as base64url; to sign in it is the one from `GET /api/account`. The passphrase is at least 12 characters.

| Status | Meaning |
|---|---|
| 401 | Wrong or missing claim, wrong email code, or a ticket too old |
| 409 | There is an account already: sign in |
| 429 | Too many tries (`Retry-After` seconds, and the wait in the message) |
| 503 | The email service did not take the code. With a claim it does not count, and the way without email is open |

## 3. Or sign in

`POST /api/session` `{"username": "<email or username>", "key", "device"}` → `{"token": "…"}`. 401 wrong, 429 wait.

`token` (from 2 or 3) is the **owner's session**: `Authorization: Bearer <token>`, good for 30 days. Keep it in Windows Credential Manager only as long as it is used, and end it with `DELETE /api/session` once the phone is linked.

## 4. Become the hub, with no code to type

`POST /api/hubs/self` `{"name": "Astral Brain"}` with the owner's session → `{"token": "…", "id": "…"}`: the same hub token and id as pairing gives (hub.md, section 1). Only from native code. 409 five hubs are paired already.

## 5. A link code for the phone

With the owner's session (a hub token gets 401):

`POST /api/links` → `{"id": "…", "code": "K7MQ-2XHD-9PRT", "url": "https://<memoria>/signin#link=K7MQ2XHD9PRT", "expiresAt": 1767110700000}`

- One use, **5 minutes**. Asking again ends the one before. Show `code` as text and `url` as a QR code (the code is in the fragment, never in a query).
- Do not log it or keep it.

`GET /api/links/<id>` (the session), every 2 seconds while the code is on screen:

| Answer | Meaning |
|---|---|
| `{"state": "waiting"}` | |
| `{"state": "linked", "device": {"id", "name", "kind"}}` | Done. Start syncing |
| `{"state": "gone"}` | Run out or replaced: ask for a new one |

**Sync after linking.** Pull at once. **Push once `head` is above 0:** the phone turns sync on and makes the shared copy, seconds after it links.

## 6. The phone (Memoria's side)

`POST /api/session` `{"link": "K7MQ2XHD9PRT", "device": {"kind": "phone", "name": "iPhone"}}` from Memoria's own page → the session cookie, `{}`. 401 wrong, used or run out; 429 wait. The wrong tries are counted apart from signing in and from pairing, and a right code never waits for them. The device is linked in full, turns sync on and opens the app. One that already holds something and never synced asks first.

The owner sees linked devices in Core and removes any: `GET /api/devices`, `DELETE /api/devices/<id>` (a signed-in session).

A code opened by the iPhone's own camera arrives in Safari, not in the installed app. The page does not use it by itself: it offers "Link this browser", and says to scan from Memoria on the Home Screen.

## 7. Start over (done in Memoria, never by the PC)

`POST /api/reset` `{"key": "…", "claim": "…"}` from a signed-in page → `{"claim": "…"}`. The page makes the claim and keeps it before it asks, so that an answer lost on the way locks nobody out; without one, the server makes it. The account, the shared copy, every session, hub, code and link are erased, and the claim is kept as a hash alone. The page that asked goes on into setup with it.

What the PC sees afterwards:

- Its hub token and session answer **401**: forget both and offer setup again (section 1).
- **It must not push what it held from the erased account.** Keep the `epoch` of your last sync. A sync that names an erased `epoch` is answered `{"state": "erased"}`; delete or set aside your rows and cursor, and ask the owner before anything old is sent to the new account.

**If the claim is lost:** only someone with the Cloudflare account can help. Set a Worker secret `MEMORIA_CLAIM` of 32 or more characters (`npx wrangler secret put MEMORIA_CLAIM`), use it as the claim, then delete the secret.
