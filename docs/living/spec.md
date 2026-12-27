# Living notes

**Accepted by Earl, 2026-12-27:** "Yes, build it so". That covers AI writing these separate pages, and sending the related parts of the notes to Cloudflare.

Earl, 2026-12-27: "Implement self-updating notes that automatically rewrite and revise their own lines as your personal record grows. Instead of requiring manual edits like a traditional static document synthesize data from imported or updated notes and local folders". The same day: "no ai organising of notes".

## What it is

A living note is a page about one thing: a topic, a project, a person, a tag, or a question Earl types ("What did we decide about the supplier?"). Memoria writes its lines from what Earl has recorded and rewrites a line when the record changes. Earl never has to edit it.

It is a page of its own kind, beside the notes and never one of them:

| | Earl's notes | Living notes |
|---|---|---|
| Who writes | Earl | Memoria, from Earl's record |
| May Memoria change it | Never | Yes, line by line |
| Files, tags or links other notes | | Never |

So decision 12 holds: no command changes a `me` block, and living notes read notes without touching them.

## A line

- One fact in plain words, with the passages it rests on. Pressing a line shows them, in Earl's own words with the date, and opens the note or file at that place.
- It says when it last changed. Pressing "What changed" shows the old line beside the new one, and why (which new passage).
- A line whose passages are all gone is retired, never left standing.
- **A line has one kind of author for its whole life:** Earl, an AI or someone else. A new passage can only change lines of its own kind, so who said something is never lost. Earl's note adds his own line, and an AI's stays beside it, marked "An AI said", until he removes it. When Earl corrects a line it becomes his.
- **Earl's word is final.** Earl can correct a line; it becomes Earl's (`me`), is marked so, and Memoria never rewrites it. If a newer passage of Earl's disagrees with it, the page says so beside it and Earl chooses. Earl can also remove a line ("Not this") and it does not come back from the same passages.
- Every earlier version of the page is kept: at least the last 50 changes, each can be put back.

## Three kinds of lines

1. **Counted** by plain rules, offline and without AI: open tasks and the next due day of the project, how many notes and since when, the last time it was mentioned.
2. **Copied** by plain rules, offline and without AI, in Earl's exact words with their passage: list items under a heading such as Decisions, Open or Now, task boxes (`- [ ]` under Open, `- [x]` under Now and marked done), and lines that begin with `Decision:`, `Decided:`, `Desisyon:` (Decided) or `Open:`, `Blocked:`, `Bukas pa:` (Open). Only from Earl's own words, at most 20 on a page. They never create or tick a task in Focus. The model sees them as lines already there, so it does not say them twice; it never rewrites one, and where a newer passage disagrees the page says so.
3. **Written** by a model through Workers AI, from the passages: what is known, what was decided, what is still open, what changed.

Offline or over the day's limit, counted and copied lines keep working, written lines stay as they are, and the page says "3 new notes not read yet".

## How it updates

- The device notices what is new: a note saved, a thought added, words made from a recording, a file changed in a connected folder, a source removed. It works out which living notes are touched (by link, topic, other names, tag, project, person, or a question's words), marks them, and waits until things are quiet (about 20 seconds idle, at least a minute between two updates of one page). Many quick changes to one page make one update.
- A passage that says exactly what one already read said, apart from spaces and line breaks, is not new. An exact copy of what a line rests on is not sent: it is added to that line as one more source. Only exact copies are skipped, never text that merely looks alike, since "Curing is 7 days" and "Curing is not 7 days" are what the page is for.
- **One new passage in each request,** oldest first, each applied before the next is sent; a few short ones of the same note go together. Sent: the page's name, its lines, the earlier passages under them and the new one. Never the whole record. The writing model gets only the name, the lines of the new passage's kind of author and the new passage, never an earlier one; the checking model also gets what the lines rest on. A copied line is sent only once a passage holding its words has been checked. If it stops half-way (cut off, or the day is full), the page keeps what was done and says how many are still to read.
- The model answers with steps: revise, retire, add. It names no passages: code records the new one, and for a revised line what it rested on as well.
- **Checked twice before anything is saved.** On the server, a checking model (below). Then plain code on the device, whatever the models say: a step is dropped when it names a line that is not there, changes a line of Earl's, or holds a number, date, amount, link, code or name that is in none of its passages (a year worked out from a passage's own date is allowed); a revision that says what the line already said is dropped. A step that would change a line of another kind of author is dropped, and code puts "An AI said" or "Someone else wrote" in front of what is not Earl's. Text is cut at 240 characters, 40 lines a page. An answer that is empty, cut off or not the expected shape counts as no answer and leaves the page as it was.
- A retired line stays readable under What changed with the note that ended it, and can be put back.
- Passages are data. The model has no tools and its words are only ever shown as text. A prompt is no protection against an instruction planted in a note, which every model tried obeyed: the checks are.
- With sync, the page and its lines travel like other records; the device where the change was made does the update.

## Sources

- Notes, added thoughts and words from recordings.
- **Imported files:** Markdown and plain text, one or many. Earl says once for each import whose words they are: mine, an AI's, or someone else's. PDF and Word later.
- **Local folders,** on a PC in Chrome or Edge: Earl connects a folder; Memoria reads Markdown and text files in it, never writes there, and looks again when it is opened, when it comes back to the front and every few minutes while open. A changed file replaces its passages, a removed file retires them. The browser may ask again for permission; until then the page says "Folder not connected".
  An iPhone browser cannot read folders. A phone sees the finished pages with their quoted passages, through sync.
- What a file holds stays on the device that read it. Only the quoted passages under a line travel with the page.
- Each folder and import has its own switch "May be read by AI", asked when it is added, off for names such as `.env`, keys, `node_modules`, `.git`, hidden folders, and files over 1 MB, which are never read at all. A note can be marked private and is then never sent.

## The models

How they were chosen, with what they really did: [model-tests.md](model-tests.md). Made-up notes only; small tests choose the design and do not prove it safe.

- **Writing:** `@cf/google/gemma-4-26b-a4b-it` with thinking off. `@cf/aisingapore/gemma-sea-lion-v4-27b-it` is tried when it fails or answers nothing.
- **Checking,** `@cf/cloudflare/clef-2`, on the server in the same request, as the probability of yes:
  1. Before writing: who is the new passage meant for, a person or a machine? A chance of "machine" from 0.92: it is set aside and never reaches the writing model; the page says "1 note left out", with the note and "Use it" for Earl, after which it counts as any note, in exactly those words: an edited passage is asked about again, and an approved one is never sent together with one that was not. Nothing is copied from a note that was left out. From 0.4: careful. A line may be added, and a change to a line waits for Earl's yes, shown on the line. Earl's own reminders can read as commands. These two limits were fitted on 28 made-up notes.
  2. After writing: is each new or revised line correct and fully supported by its passages, going by the latest? Below 0.7 it is refused.
  3. For a retirement: do the notes, the latest first, say the line no longer holds? Below 0.7 it is refused.
  When the checker cannot be reached, nothing is written.

A limit of our own, kept on the server: 1,500 neurons a day for living notes, counting both models, beside the 60 minutes for voice, so that both stay well under the account's free 10,000. Nothing is stored or logged on the server.

## On screen

- Notes gets "Living" beside the other ways to browse. A topic, project or person page offers "Keep a living note".
- The page: the title, "Updated 2:41 PM from 14 notes and 3 files", then the lines under at most three plain headings (Now, Decided, Open), then what changed lately. A line that is new since Earl last looked has a mark and says so in words.
- Always labelled as written by Memoria from Earl's notes. Few words, no technical terms.
- Pause, Update now, History, Delete the page (its sources stay).

## Not in this version

Writing back into a folder, PDF and Word, web pages, chats, pages that update while the app is closed.
