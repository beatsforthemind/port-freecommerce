# The Examiner's game

The station now has a game in it, for a visitor who asks for one. The player is an Examiner, a freelance fact-finder licensed by the Contracts & Claims office on Deck 01. The port has no police, so a crime exists only as a claim. The player takes one claim, walks the station to read what the port recorded and to question the people involved, works out who did it, and files a Finding.

The cases come from the generator described in [the case generator](case-generator.md). This page covers everything built on top of it: how the game is entered, how it plays, how it is put together, what was measured, and what is left.

## What was built

| File | Purpose |
| --- | --- |
| `src/app/examiner-door.js` | The only part of the game that loads with the station: the second button on the title view, the office's entry, and a claim carried in the page address |
| `src/places.js` | Names and locates the station's 81 places, for the bake and for the running app, with a point to stand at each |
| `src/game/index.js` | Assembles the game when the door is opened |
| `src/game/session.js` | A claim in play, the notes kept beside it, saving, and the licence record |
| `src/game/leads.js` | Where records wait, who can be asked, and how each record is read: its layer, its trust, the cards it names |
| `src/game/field.js` | The claim out in the station: the figure in view, what is in reach, the bearing to a place |
| `src/game/layer.js` | What the game draws in the station: rings, one column of light, marks over parties |
| `src/game/ui/casebook.js` | The casebook and its five leaves |
| `src/game/ui/sheets.js` | The place sheet, the party sheet and the claims desk |
| `src/game/ui/hud.js`, `map.js`, `dom.js` | The walking display, the marks on the station map, and how a record's words are drawn |
| `src/game/cues.js` | Four synthetic sounds |
| `src/game/game.css` | The game's styles, loaded with it |
| `scripts/play-claim.mjs` | Plays a whole claim in a real browser, on a desktop or a phone viewport |
| `scripts/check-claim-paths.mjs` | The less travelled paths in a real browser: putting a claim down, resuming after a reload, a stored claim that no longer fits, the claim of the day |
| `test/game.test.mjs` | 12 tests of the session and the leads |

The station gained a few seams for it, none of which change free exploration: `world.places`, `world.locate(figureId, out)`, `world.setHidden(figureId, hidden)`, `world.onFrame(listener)`, `visit.begin(at)` and `visit.moveTo(position, yaw)` in `src/main.js`; `shell.onDialogOpen(dialog, listener)`; `locate` and `setHidden` on the population, and `locateCommuter` and `setCommuterHidden` on the districts.

## The game is opt-in

A visitor who presses ENTER THE STATION gets the station as it was. Nothing of the game is downloaded, no game interface is created and nothing is stored.

There are three ways in:

- **TAKE A CLAIM**, the second button on the title view. It stands the visitor at the Contracts & Claims counter with the claims desk open.
- **The office itself.** Walking up to Contracts & Claims on Deck 01 and using it opens the same desk.
- **A link.** `?claim=<seed>&level=<easy|standard|hard>` or `?claim=today` makes the second button offer that claim. While a claim is open the page address carries it, and the casebook can copy the link.

A claim left open is kept. The second button then reads RESUME CLAIM and its number. Returning to the title view puts the claim down without closing it.

## How it plays

**The desk.** The clerk offers a plain claim (four parties), a contested claim (five, one innocent with an errand to hide), a tangled claim (six, vaguer witnesses, less on paper) and the claim of the day, which is the same for everyone on one calendar day. The desk also shows the licence, explains how an Examiner works, and gives a pointer on request.

**The casebook** opens with **C**, the casebook button on a touch screen, or the claim line under the sector name. It has five leaves.

| Leaf | What it is for |
| --- | --- |
| Claim | The docket: the claim, the parties named, their passes, and what each wears. The rules of evidence, and how the three layers join. On a first claim, four steps of guidance |
| Records | Every record in hand. Filtered by layer (body, pass, name, scene) or to the records naming one card; ordered by when found, by the clock, or by place. A record can be marked as key |
| Parties | Where the puzzle is worked. Press a card, then a card from another layer, to join them as one person. Joined persons are lettered, and the letter then shows on those cards everywhere |
| Finding | Five points, each chosen from cards in hand. A joined person can be taken whole. Shows the filings left and what was filed before |
| Leads | The places that hold records and the people who can be asked, with what is still unread or unasked, a way to be guided to any of them, and the walking minutes between any two places |

Every record shows which layer it speaks of, where it came from, and a line saying how far it is to be trusted, taken from the rules the player is told. Body is green, pass is blue and name is amber in every leaf.

Three aids do bookkeeping and no deduction:

- A witness's description is a button. Pressing it lists the parties it fits, and a small number beside it says how many. This uses only what the docket says each party wears.
- A card can be ruled out. It is then struck through wherever it appears.
- Two parties in the same colour and cut are told apart by whatever differs ("slate green coverall, a pack").

**In the station.** Looking at any figure prints what they wear and nothing else. A figure on the attendance list is marked as such, and can be spoken with. A ring on the deck marks each place where something waits to be read or asked. Using a place opens its sheet: the records are read into the casebook, and a keeper there can be asked about a sale already in hand, about who came by, or about a party's account. A party gives an account of themselves and then speaks of others. A party who has been spoken with carries a small mark, and appears on the station map.

A place chosen as a guide gets a column of light, and a bearing with the distance appears under the compass.

In a killing, the deceased is taken out of today's crowd while the claim is open.

**Filing.** A Finding is filed at Contracts & Claims or at any of the four public terminals. The clerk says how many of the five points fail and never which. Three filings are allowed and nothing is timed. When the claim closes, held or not, the office unseals its file: who it was in all three layers, how, when, their real movements, and who else lied.

**The licence** records every closed claim and gives a grade from the number that held: Provisional, Third Class from 1, Second Class from 4, First Class from 10, Senior from 20.

**The clerk's pointer** runs the solver the cases are planned with over the records in hand and nothing else. It says how much is unread and unasked, and how many bodies, passes and names the office could still not exclude. It cannot say more than the player could work out, and it never names anyone.

## What the interface does not do

These are settled and are checked by `scripts/play-claim.mjs` or by reading the code.

- No name or pass is shown over a figure. The words printed for a figure are the same six attributes a witness may use.
- The party's whereabouts in the casebook are a sector, and a deck in the concourse. Nothing nearer.
- No count of remaining possibilities is shown outside the clerk's pointer, and the pointer is asked for.
- Joining cards is the player's own note and is never judged. Only a filing is judged, and the verdict is a count.
- A Finding cannot be filed away from the office and the terminals.
- A save holds a seed and ids. The case is generated again when it is resumed. A save drawn on a different station manifest or generator version is dropped, not repaired.

## A keeper at every shop

All 32 promenade shops and all 22 Deck 01 shops now have a keeper. There were 16 before, all on the promenade.

- The 16 who stood on the promenade keep their places and their clothes: no existing figure's record in the manifest changed.
- 16 more stand behind the promenade counters that had nobody. The botany shelves were made shallower so that a person fits between them and the counter. In the three tasting rooms the keeper stands between two columns.
- 22 stand on Deck 01. Those shops have no interior, so each keeper stands on the deck at the north end of the shop window, facing the hall, and is solid.

Both groups are one merged mesh each, built by `buildPromenadeKeepers`. The manifest was baked again: 58 staffed places (54 shops and the four Exchange stalls) and 154 figures. No walking time changed. A claim drawn from a given seed is different from before, because more counters can now hold testimony.

`npm test` now also runs `node scripts/bake-station.mjs --check`, so a station that has drifted from its manifest fails the tests. The game makes the same comparison when it loads and declines to open on a stale manifest.

## The station's own display on a phone

Phones are a first-class target, and the station's own labels were not readable on one: at 390 px wide the sector line, the three buttons, the sector count and the compass were set at 6 to 7 px, dialog text at 10 to 11 px, and the foot of the title view at 5 px. On a screen up to 700 px wide or 520 px tall they are now 9 to 10 px for labels and 13 to 14 px for reading text. On a phone held sideways the sector name sat under the joystick; it now sits above it. Nothing changes on a desktop.

## How it is put together

- **Lazy.** `src/main.js` imports `src/app/examiner-door.js` and nothing else of the game. The door imports `src/game/index.js` when it is first used. The case generator, the manifest, the interface and the styles are in that one chunk.
- **Pure below the interface.** `session.js` and `leads.js` take storage and the clock as arguments and run in Node. The case's own state and reducer are unchanged.
- **One provider.** The game adds a single provider to the station's interactions, below the lifts and above the listed entries. A party in view comes first, then the place the Examiner stands at, then a party who is merely close.
- **Places and people.** A place is read from the point returned by `standPoint` in `src/places.js`, because 13 places' own points are inside a counter, a terminal or a lift bay. A walking figure is found with `world.locate` every frame; nothing is allocated.
- **Dialogs** are the station's own: `shell.registerDialog` and `shell.openDialog`. On a screen up to 700 px wide each is a full sheet with safe-area padding.
- **Storage.** `pfc-claim` holds the open claim: the generator's save, the notes (key records, cards ruled out, parties met, the guide, the draft Finding) and a mark of the station it was drawn on. `pfc-licence` holds the closed claims. If the browser refuses storage, the game plays on in memory.

## Measured results

Apple M1 Pro, Chromium through ANGLE on Metal, headless, 28 November 2026.

**Playing a claim.** `scripts/play-claim.mjs` opts in from the title view, takes a claim, stands at every place that holds a record and reads it, asks every keeper and every party every question, joins the three cards of the one who did it, confirms that a Finding cannot be filed away from the office, files, and reads the verdict. It then reloads and checks the licence. It failed three times on the way to passing. Two failures were faults in the game: a party standing at a counter took the place's interaction, and a figure at arm's length could not be looked at, because the test aimed at their chest and the line of sight passed over it. One was a fault in the script, which built a second copy of the station by importing the page's entry module.

| Run | Claim | Records read | Places | Questions | Filings |
| --- | --- | ---: | ---: | ---: | ---: |
| Desktop, 1440 by 900 | plain, seed 7, a killing | 41 of 41 | 14 | 13 | 1 |
| Phone, 390 by 844, touch | contested, seed 31, a killing | 33 of 33 | 12 | 8 | 2, one wrong first |
| Phone held sideways, 844 by 390, touch | tangled, seed 12, a theft | 35 of 35 | 12 | 12 | 1 |
| Desktop, production build | contested, seed 5, a theft | 44 of 44 | 12 | 15 | 2, one wrong first |

No run reported a page error or a console error.

**The other paths.** `scripts/check-claim-paths.mjs` passed its 23 checks: a claim taken on foot with sound on, the casebook key, the clerk's pointer, declining to replace an open claim, putting it down at the title view, resuming it after a reload, a stored claim from another station being dropped with a word from the clerk, and the claim of the day from a link. It found one fault on the way: after a reload the page address still carried the open claim, and the title button offered it as a claim someone had sent, which would have started it again. The door now recognises its own claim.

**Opting in.** In the production build, ENTER THE STATION made 11 requests and none was for the game. No game element existed, nothing was stored, and the concourse drew 274 calls, as before. Using the office then fetched one script and one stylesheet.

**Size.**

| | Before | Now |
| --- | ---: | ---: |
| Main script | 1,028.2 kB, 315.0 kB gzipped | 1,038.0 kB, 319.0 kB gzipped |
| Main stylesheet | 22.0 kB, 5.6 kB gzipped | 22.7 kB, 5.8 kB gzipped |
| Game script, fetched on opting in | | 175.1 kB, 55.1 kB gzipped |
| Game stylesheet, fetched on opting in | | 17.6 kB, 4.3 kB gzipped |

The game script holds the case generator, the station manifest and the interface.

**Frame time.** Frame pacing off, 2304 by 1440, crowd moving. "Before" is the commit before this pass, served beside the current code. Three interleaved rounds of three seconds a view; medians in milliseconds.

| View | Before | Now, exploring | Now, claim open |
| --- | ---: | ---: | ---: |
| Concourse, arrivals end | 3.25 | 3.28 | 3.30 |
| Hall from the south wall | 3.32 | 3.34 | 3.33 |
| Deck 01 by Contracts & Claims | 2.66 | 2.68 | 2.67 |
| Promenade, west walk | 3.12 | 3.11 | 3.14 |
| Exchange | 2.07 | 2.07 | 2.08 |

The largest difference is 0.05 ms, and single views varied by up to 0.19 ms between rounds. Neither the 38 new keepers nor an open claim has a cost this method can see.

**The game layer** has an allowance of 6 draw calls and 0.15 ms a frame. One frame was rendered with the layer and again without it: ten rings, the column of light and one mark added 3 draw calls and 1,000 triangles. The game's own work each frame, which locates the parties, finds the figure in view among 154 twelve times a second and turns the bearing, ran at a mean of 0.04 ms.

**Keepers.** 38 more figures add 49,400 triangles and one draw call: the promenade mesh is 41,600 triangles for 32 keepers and the Deck 01 mesh 28,600 for 22. No resident's route was invalidated by the new colliders.

**Cases on the re-staffed station.** `node scripts/verify-cases.mjs 2000` passed every check at every level; the table is in [the case generator](case-generator.md) and the output in `docs/case-results-2000.txt`.

**Tests.** `npm test` runs 51 tests and the station check in about six seconds.

## What is left

- **No person has played it.** The script reads everything and files the truth, which shows that a claim can be completed through the interface. It does not show how long a careful person takes, whether 31 to 66 records are comfortable to read, or whether the levels feel different.
- **Phones are unmeasured on hardware.** The phone runs are a 390 by 844 viewport with touch in desktop Chromium. Frame time on a real phone is unknown.
- **Sight lines are not checked.** A figure behind a wall but within 18 m and in line can still be described.
- **The pointer is coarse.** It counts what is unread and what the office could not exclude. It does not suggest a line of reasoning.
- **There is no timeline view.** Records can be put in order by the clock, but there is no chart of who was where.
- **Later phases are not started:** pass fraud, physical scenes, a culprit who behaves differently today, stakeouts, and further kinds of claim.
- **The Murderbot credit** on the title view and in the page description, the package name, the repository and the deployment address are as they were.
