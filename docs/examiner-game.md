# The Examiner's game

The station now has a game in it, for a visitor who asks for one. The player is an Examiner, a freelance fact-finder licensed by the Contracts & Claims office on Deck 01. The port has no police, so a crime exists only as a claim. The player takes one claim, walks the station to read what the port recorded and to question the people involved, works out who did it, and files a Finding.

The cases come from the generator described in [the case generator](case-generator.md). This page covers everything built on top of it: how the game is entered, how it plays, how it is put together, what was measured, and what is left.

The game was first built on 28 November 2026. The later phases of its design were added on 29 November: a scene that is looked at, a copied pass, readers that are watched while the crowd walks, and parties who can be pressed. They have their own section below.

## What was built

| File | Purpose |
| --- | --- |
| `src/app/examiner-door.js` | The only part of the game that loads with the station: the second button on the title view, the office's entry, and a claim carried in the page address |
| `src/places.js` | Names and locates the station's 81 places, for the bake and for the running app, with a point to stand at each; says how near a reader reads; sets out the markers at a scene |
| `src/game/index.js` | Assembles the game when the door is opened |
| `src/game/session.js` | A claim in play, the notes kept beside it, saving, and the licence record |
| `src/game/leads.js` | Where records wait, who can be asked, and how each record is read: its layer, its trust, the cards it names |
| `src/game/field.js` | The claim out in the station: the figure in view, what is in reach, the bearing to a place, the markers at the scene, and who is walking within reach of a watched reader |
| `src/game/layer.js` | What the game draws in the station: rings, one column of light, marks over parties, markers at a scene |
| `src/game/ui/casebook.js` | The casebook and its five leaves |
| `src/game/ui/sheets.js` | The place sheet, the party sheet and the claims desk |
| `src/game/ui/hud.js`, `map.js`, `dom.js` | The walking display, the marks on the station map, and how a record's words are drawn |
| `src/game/cues.js` | Four synthetic sounds |
| `src/game/game.css` | The game's styles, loaded with it |
| `scripts/play-claim.mjs` | Plays a whole claim in a real browser, on a desktop or a phone viewport, markers and reader waits included |
| `scripts/check-claim-paths.mjs` | The less travelled paths in a real browser: putting a claim down, resuming after a reload, a stored claim that no longer fits, the claim of the day, and a marker and a reader wait with motion reduced |
| `test/game.test.mjs`, `test/phases.test.mjs` | 12 tests of the session and the leads, and 11 of the later phases |

The station gained a few seams for it, none of which change free exploration: `world.places`, `world.locate(figureId, out)`, `world.setHidden(figureId, hidden)`, `world.onFrame(listener)`, `visit.begin(at)` and `visit.moveTo(position, yaw)` in `src/main.js`; `shell.onDialogOpen(dialog, listener)`; `locate` and `setHidden` on the population, and `locateCommuter` and `setCommuterHidden` on the districts. The later phases added two more: `world.locateAhead(figureId, seconds, out)`, which says where a walking figure will be, and `world.wait(seconds)`, which moves every walking figure's day on at once.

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

**In the station.** Looking at any figure prints what they wear and nothing else. A figure on the attendance list is marked as such, and can be spoken with. A ring on the deck marks each place where something waits to be read, asked, looked at or watched for. Using a place opens its sheet: the records are read into the casebook, and a keeper there can be asked about a sale already in hand, about who came by, or about a party's account. A party gives an account of themselves, then speaks of others, and can be pressed once a keeper has denied their account. A party who has been spoken with carries a small mark, and appears on the station map.

A place chosen as a guide gets a column of light, and a bearing with the distance appears under the compass.

In a killing, the deceased is taken out of today's crowd while the claim is open.

**Filing.** A Finding is filed at Contracts & Claims or at any of the four public terminals. The clerk says how many of the five points fail and never which. Three filings are allowed and nothing is timed. When the claim closes, held or not, the office unseals its file: who it was in all three layers, how, when, their real movements, and who else lied.

**The licence** records every closed claim and gives a grade from the number that held: Provisional, Third Class from 1, Second Class from 4, First Class from 10, Senior from 20.

**The clerk's pointer** runs the solver the cases are planned with over the records in hand and nothing else. It says how much is unread and unasked, how much is not on paper (a marker to look at, a party to watch for), and how many bodies, passes and names the office could still not exclude. It cannot say more than the player could work out, and it never names anyone.

## The later phases

The design named four things for its later phases: pass fraud, physical scenes, a culprit who behaves differently today, and stakeouts. All four are in. What each means in the cases is in [the case generator](case-generator.md); this is how each plays.

**The scene is looked at.** The claims office sets out a small amber marker beside each thing left at the scene, two or three to a scene. The scene's sheet says how many there are and hands over only the paper. To read what lies at a marker the Examiner walks up to it, within 1.25 m, and uses it. One marker is always the fixture itself, which shows how the thing was done. Another may be a thread, a strip of armband or a pack buckle, which says one thing about what the culprit wears. A marker turns grey once it has been looked at.

**A pass may have been copied.** On contested and tangled claims a reader or till line may carry `ISSUE 2` after the pass. Its trust line says what the rules say: a second issue is a copy, and was in the hand of the one who did it. A keeper asked about a sale that a second issue paid for is describing the culprit, not the holder of the pass, and that record's trust line says the pass that paid was a second issue. The two halves of the copy lie at the scene under a marker. When the claim closes, the unsealed file says whose pass was copied and where the copy was read.

**Readers are watched, which is the stakeout.** A reader reads every pass that walks within reach of it. Where a party's walk today passes a reader, that reader has a ring and its sheet says a party can be watched for there. While the Examiner is within 18 m of it on the same floor a line at the top of the view says the reader is being watched. When the party walks within 3.6 m of the reader the game shows what it printed: their pass, which joins that pass to that body; or nothing, for a party with something to hide.

A party passes their reader every 40 seconds to 8 minutes. Nothing in a claim is timed, so the sheet offers WAIT AND WATCH: the view goes dark for a second, every walking figure's day moves on to four seconds before the party arrives, and the Examiner watches them walk up. For a visitor who has asked for reduced motion the crowd stands still, so the wait ends with the party standing in reach.

**The culprit behaves differently today, in two ways.** They go unread at a reader, as does an innocent party with an errand to hide. And pressed with a keeper's denial of their account, they give a second account that no record bears out, where the innocent's second account is borne out by a record already in the case. The question appears on a party's sheet once the keeper's denial is in hand.

The crowd's walks themselves are not changed. They are authored together and calibrated against each other, and a figure cannot be sent somewhere else without redoing that work. A culprit whose walk passes no reader, which is about two in three, differs today only in what they say.

## What the interface does not do

These are settled and are checked by `scripts/play-claim.mjs` or by reading the code.

- No name or pass is shown over a figure. The words printed for a figure are the same six attributes a witness may use.
- The party's whereabouts in the casebook are a sector, and a deck in the concourse. Nothing nearer.
- No count of remaining possibilities is shown outside the clerk's pointer, and the pointer is asked for.
- A reader shows a pass only for a party on the attendance list whose record is in the case, and only once. It is not a way to read the crowd.
- What lies at a scene is not handed over with the scene's paper, and a reader watch is not read off the reader. Each is found by being in the right place.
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
- **One provider.** The game adds a single provider to the station's interactions, below the lifts and above the listed entries. A party in view comes first, then a marker at the Examiner's feet that has not been looked at, then the place the Examiner stands at, then a party who is merely close.
- **Today's walks are baked.** The bake follows each walking figure through one turn of the crowd's timetable with the same look-ahead the game uses, and writes the readers they pass into the manifest. The game reads at a wider reach than the bake promises (3.6 m against 2.8 m), so a party the manifest says is read always is.
- **Places and people.** A place is read from the point returned by `standPoint` in `src/places.js`, because 13 places' own points are inside a counter, a terminal or a lift bay. A walking figure is found with `world.locate` every frame; nothing is allocated.
- **Dialogs** are the station's own: `shell.registerDialog` and `shell.openDialog`. On a screen up to 700 px wide each is a full sheet with safe-area padding.
- **Storage.** `pfc-claim` holds the open claim: the generator's save, the notes (key records, cards ruled out, parties met, the guide, the draft Finding) and a mark of the station it was drawn on. `pfc-licence` holds the closed claims. If the browser refuses storage, the game plays on in memory.

## Measured results

Apple M1 Pro, Chromium through ANGLE on Metal, headless. The figures in the two tables marked 28 November were taken then and have not been taken again; everything else is from 29 November 2026, with the later phases in.

**Playing a claim.** `scripts/play-claim.mjs` opts in from the title view, takes a claim, stands at every place that holds a record and reads it, walks up to every marker at the scene, waits at every reader a party passes, asks every keeper and every party every question, joins the three cards of the one who did it, confirms that a Finding cannot be filed away from the office, files, and reads the verdict. It then reloads and checks the licence.

| Run | Claim | Records | Places | Questions | Markers | Watched at a reader | Filings |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop, 1440 by 900 | tangled, seed 9, a theft | 56 of 56 | 12 | 20 | 2 | 1, no wait | 2, one wrong first |
| Phone, 390 by 844, touch | contested, seed 27, a theft with a copied pass | 39 of 39 | 11 | 10 | 2 | 4, after 2 waits | 1 |
| Phone held sideways, 844 by 390, touch | contested, seed 27 | 39 of 39 | 11 | 10 | 2 | 4, after 2 waits | 1 |
| Phone held sideways | plain, seed 31, a killing | 41 of 41 | 11 | 13 | 2 | none in this claim | 1 |
| Desktop, production build | contested, seed 20, a killing with a copied pass | 45 of 45 | 12 | 18 | 3 | 2, after 2 waits | 2, one wrong first |
| Phone, production build | tangled, seed 14, a theft | 46 of 46 | 13 | 18 | 3 | none in this claim | 1 |

No run reported a page error or a console error. The first desktop run of the later phases passed as written. The phone runs then found two faults, both fixed: after a wait the game asked a touch screen to capture a pointer, which swallowed the next tap, and what the reader printed was shown as a station notice, which a sideways phone hides behind the interaction hint. It is now shown in the game's own display. On an upright phone the line that says a reader is being watched sat over the sector name, and was moved.

The first game pass, on 28 November, had failed three times on the way to passing. Two failures were faults in the game: a party standing at a counter took the place's interaction, and a figure at arm's length could not be looked at. One was a fault in the script.

**The other paths.** `scripts/check-claim-paths.mjs` passed its 33 checks on the dev server and on the production build. 23 are from the first pass: a claim taken on foot with sound on, the casebook key, the clerk's pointer, declining to replace an open claim, putting it down at the title view, resuming it after a reload, a stored claim from another station being dropped with a word from the clerk, and the claim of the day from a link. Ten are new, and run with motion reduced: the scene says how many markers are set out, reading its paper does not hand them over, a marker is offered from beside it and its record goes into the casebook, a reader says it is being watched and always offers a wait, the wait ends with the party read, what was printed is shown, and the game draws four things at most.

**Markers.** `markerSpots` in `src/places.js` was run at each of the 70 places a claim can happen at. Every one has three markers on open deck within the place's reach, and each can be walked up to.

**Opting in.** In the production build, ENTER THE STATION made 11 requests and none was for the game. No game element existed and nothing was stored. Using the office then fetched one script and one stylesheet.

**Size.**

| | Before the game | First pass | Now |
| --- | ---: | ---: | ---: |
| Main script | 1,028.2 kB, 315.0 kB gzipped | 1,038.0 kB, 319.0 kB gzipped | 1,039.2 kB, 319.4 kB gzipped |
| Main stylesheet | 22.0 kB, 5.6 kB gzipped | 24.6 kB, 6.0 kB gzipped | 24.6 kB, 6.0 kB gzipped |
| Game script, fetched on opting in | | 175.1 kB, 55.1 kB gzipped | 193.6 kB, 60.3 kB gzipped |
| Game stylesheet, fetched on opting in | | 17.6 kB, 4.3 kB gzipped | 19.5 kB, 4.8 kB gzipped |

The game script holds the case generator, the station manifest and the interface. The main script grew by 1.2 kB for the two crowd seams and the marker and reader rules in `src/places.js`.

**Frame time, 28 November.** Frame pacing off, 2304 by 1440, crowd moving. "Before" is the commit before the game, served beside the code as it was on 28 November. Three interleaved rounds of three seconds a view; medians in milliseconds.

| View | Before | Exploring | Claim open |
| --- | ---: | ---: | ---: |
| Concourse, arrivals end | 3.25 | 3.28 | 3.30 |
| Hall from the south wall | 3.32 | 3.34 | 3.33 |
| Deck 01 by Contracts & Claims | 2.66 | 2.68 | 2.67 |
| Promenade, west walk | 3.12 | 3.11 | 3.14 |
| Exchange | 2.07 | 2.07 | 2.08 |

The largest difference is 0.05 ms, and single views varied by up to 0.19 ms between rounds. This comparison was not repeated for the later phases. They add nothing to free exploration, and with a claim open they add one draw and the work in the next paragraph.

**The game layer** has an allowance of 6 draw calls and 0.15 ms a frame. It now draws four things at most: rings, the column of light, marks over parties, and the markers, which are drawn only while a claim is open and are one instanced mesh of at most four three-sided cones. The game's own work each frame now also checks each watched reader against the parties' positions. Its running mean, read from the page in five runs with a claim open, was between 0.03 and 0.08 ms.

**Keepers, 28 November.** 38 more figures add 49,400 triangles and one draw call: the promenade mesh is 41,600 triangles for 32 keepers and the Deck 01 mesh 28,600 for 22. No resident's route was invalidated by the new colliders.

**Cases.** `node scripts/verify-cases.mjs 2000` passed every check at every level; the table is in [the case generator](case-generator.md) and the output in `docs/case-results-2000.txt`.

**Tests.** `npm test` runs 62 tests and the station check in about eight seconds.

## What is left

- **No person has played it.** The script reads everything and files the truth, which shows that a claim can be completed through the interface. It does not show how long a careful person takes, whether 38 to 54 records are comfortable to read, whether the levels feel different, or whether waiting at a reader is satisfying or a chore.
- **Phones are unmeasured on hardware.** The phone runs are a 390 by 844 viewport with touch in desktop Chromium. Frame time on a real phone is unknown.
- **The culprit does not go anywhere different today.** The crowd's walks are fixed. About a third of culprits pass a reader and go unread; the rest differ today only in what they say when pressed.
- **A stakeout is always at a reader.** Nothing is learned by waiting at a counter or at the scene. Only 13 places have a reader and only 30 of the 96 walking figures pass one.
- **Nothing shows the pass being read.** The reader's print appears in the game's display. The reader itself, in the station, does nothing, and at a gate the place a visitor stands faces the door, so the party is behind them unless they turn.
- **The markers are plain cones.** What lies at each is words on a sheet; nothing is modelled on the deck.
- **Sight lines are not checked.** A figure behind a wall but within 18 m and in line can still be described, and a reader can be watched from behind one.
- **The pointer is coarse.** It counts what is unread, what is not on paper, and what the office could not exclude. It does not suggest a line of reasoning.
- **There is no timeline view.** Records can be put in order by the clock, but there is no chart of who was where.
- **Frame time was not measured again** for the later phases against the build before them. The game's own work per frame was read from the page and is inside its allowance.
- **Further kinds of claim are not started.** There are still two: a theft and a killing.
- **The Murderbot credit** on the title view and in the page description, the package name, the repository and the deployment address are as they were.
