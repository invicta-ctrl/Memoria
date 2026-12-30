# People travel

Earl, 2026-12-30: "take inspiration and integrate it to ours, also include real notes and people lists". Until then people never left a device. This is built behind a switch that is **off** (`travel.people` in `src/core/shared.ts`). Off, nothing changes. Switching it on for real data needs Earl's yes.

## What is sent

- **All fields of a person**: name and earlier names, handle, groups, tags, ring, closeness, relations, `private`, facts. Fewer fields would make the other devices show a different person, and writing that back would lose facts.
- **Keys never.** A key in any field is replaced by a mark in what is sent; the device that has it keeps its own text, until another device saves that person, when the mark comes back with the change. A person holding what may be a key and cannot be told (a short password in words) stays on that device and is listed under "Not syncing yet". The server refuses a person with either.
- **Not the owner's own card** (`is_self`). The profile has its own route already, picture and birth date included.
- **Links from notes to people**, so a note names the same person everywhere. Mind's person nodes and edges are made again on each device.

## Photos

Only the owner's card has a picture today. Nobody else has a field for one. When people get photos, they are heavy files: the file stays on the device that took it, and only a card for it (what it is, a hash, its size) goes with the person. That is not built here.

## Two devices that already hold different people

Nothing is dropped. Two people are one when a name, an earlier name or a handle is the same, which one device already forbids for two people. The shared copy's id stays; facts, groups, tags, relations and earlier names of both are kept; a single field (ring, closeness) takes the shared value unless the shared one is empty. Note links and relations move to the id that stays. Everyone else is simply added.

## Changes and removal

- One person edited on two devices: the later save wins as a whole, and the other version is copied aside.
- `person.remove` takes a person and the links to them out, everywhere. A removal wins over an edit made elsewhere. Relations that name them stay as words. There is no button for it yet: that is a design change of the People screen.

## Old app versions

The switch-on change also raises the data version (10 to 11, no data changes). An older app then neither reads nor writes the shared copy: it keeps saving on its device and asks for the update, and after updating it reads the copy again from the start. Without this, an old app would pass over the people and never ask for them again.

## The brain app on the PC

It reads as a hub from the same sync, scope `knowledge`: notes, topics, links, people. **No hub can sign in yet**; a hub key waits for Earl. It does not go through Cortex, whose cloud guard still keeps records about people on the PC: whether that changes too is Earl's call, and one line there.

## Switching it on

1. Earl says yes.
2. `travel.people = true`, data version 11 with a step that changes nothing.
3. Change the words "People stay on each device" (`Sync.tsx`, `Setup.tsx`) and the line in `SPEC.md`.
4. All checks, the browser sync tests with the switch on included.
