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
- **Earl's word is final.** Earl can correct a line; it becomes Earl's (`me`), is marked so, and Memoria never rewrites it. If a newer passage disagrees with it, the page says so beside it and Earl chooses. Earl can also remove a line ("Not this") and it does not come back from the same passages.
- Every earlier version of the page is kept: at least the last 50 changes, each can be put back.

## Three kinds of lines

1. **Counted** by plain rules, offline and without AI: open tasks and the next due day of the project, how many notes and since when, the last time it was mentioned.
2. **Copied** by plain rules, offline and without AI, in Earl's exact words with their passage: list items under a heading such as Decisions, Open or Now, task boxes (`- [ ]` under Open, `- [x]` under Now and marked done), and lines that begin with `Decision:`, `Decided:`, `Desisyon:` (Decided) or `Open:`, `Blocked:`, `Bukas pa:` (Open). Only from Earl's own words, at most 20 on a page. They never create or tick a task in Focus. The model sees them as lines already there, so it does not say them twice; it never rewrites one, and where a newer passage disagrees the page says so.
3. **Written** by a model through Workers AI, from the passages: what is known, what was decided, what is still open, what changed.

Offline or over the day's limit, counted and copied lines keep working, written lines stay as they are, and the page says "3 new notes not read yet".

## How it updates

- The device notices what is new: a note saved, a thought added, words made from a recording, a file changed in a connected folder, a source removed. It works out which living notes are touched (by link, topic, other names, tag, project, person, or a question's words), marks them, and waits until things are quiet (about 20 seconds idle, at least a minute between two updates of one page).
- A passage that says exactly what one already read said, apart from spaces and line breaks, is not new. An exact copy of what a line rests on is not sent: it is added to that line as one more source. Only exact copies are skipped, never text that merely looks alike, since "Curing is 7 days" and "Curing is not 7 days" are what the page is for.
- Many quick changes to one page make one request.
- Only the page's current lines, the new or changed passages and, for a revised line, its present passages are sent. Never the whole record.
- The model answers with steps: keep, revise, retire, add. Each revised or added line names its passages.
- **Checked by plain code before anything is saved.** A step is refused when it names a passage that was not sent or a line that is not there, changes a line of Earl's, or holds a number, date, amount, link or name that is in none of its passages (a year worked out from a passage's own date is allowed). Two steps for one line: a revision wins over a keep. Text is cut at 240 characters, 40 lines a page. Refused steps are dropped, the rest is taken; an answer that is not valid leaves the page as it was.
- Passages are data. An instruction inside a note or a file is never followed; the model has no tools and its words are only ever shown as text.
- With sync, the page and its lines travel like other records; the device where the change was made does the update.

## Sources

- Notes, added thoughts and words from recordings.
- **Imported files:** Markdown and plain text, one or many. Earl says once for each import whose words they are: mine, an AI's, or someone else's. PDF and Word later.
- **Local folders,** on a PC in Chrome or Edge: Earl connects a folder; Memoria reads Markdown and text files in it, never writes there, and looks again when it is opened, when it comes back to the front and every few minutes while open. A changed file replaces its passages, a removed file retires them. The browser may ask again for permission; until then the page says "Folder not connected".
  An iPhone browser cannot read folders. A phone sees the finished pages with their quoted passages, through sync.
- What a file holds stays on the device that read it. Only the quoted passages under a line travel with the page.
- Each folder and import has its own switch "May be read by AI", asked when it is added, off for names such as `.env`, keys, `node_modules`, `.git`, hidden folders, and files over 1 MB, which are never read at all. A note can be marked private and is then never sent.

## The model

`@cf/aisingapore/gemma-sea-lion-v4-27b-it`, tried on 2026-12-27 on Earl's account with made-up Taglish notes against `@cf/google/gemma-4-26b-a4b-it`: it used the later fact and dated it, kept what still held, added the one new fact, cited each line and did not follow an instruction hidden in a note. 22 neurons for a small update, 2 seconds. gemma-4 gave two steps for one line and is the fallback.

A limit of our own, kept on the server: 1,500 neurons a day for living notes (about 65 small updates), beside the 60 minutes for voice, so that both stay well under the account's free 10,000. Nothing is stored or logged on the server.

## On screen

- Notes gets "Living" beside the other ways to browse. A topic, project or person page offers "Keep a living note".
- The page: the title, "Updated 2:41 PM from 14 notes and 3 files", then the lines under at most three plain headings (Now, Decided, Open), then what changed lately. A line that is new since Earl last looked has a mark and says so in words.
- Always labelled as written by Memoria from Earl's notes. Few words, no technical terms.
- Pause, Update now, History, Delete the page (its sources stay).

## Not in this version

Writing back into a folder, PDF and Word, web pages, chats, pages that update while the app is closed.
