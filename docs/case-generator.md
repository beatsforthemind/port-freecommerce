# The case generator

The station is becoming a detective game. The player is an Examiner, a freelance fact-finder licensed by the Contracts & Claims office on Deck 01. The port has no police, so a crime exists only as a claim. The player investigates one claim and files a Finding.

This page covers the part of that game that has no picture: the generator that invents a case, the solver it plans with, a separate checker that decides whether the case is fair, the rules for playing it, and the text. It lives in `src/case/` and is pure logic. Nothing in it draws, reads the page, keeps time or rolls its own dice. The game that plays these cases in the station is described in [the Examiner's game](examiner-game.md).

## What was built

| File | Purpose |
| --- | --- |
| `scripts/bake-station.mjs` | Builds the real station in Node and writes the manifest; `--check` fails if the station has drifted from it |
| `src/data/station-manifest.json` | 81 places, walking seconds between every pair, 154 figures with what each wears and which pass readers each walking figure passes today, 4 service units, and the station's name |
| `src/case/generate.js` | The generator: seed, manifest and level in, one case out |
| `src/case/solve.js` | The solver the generator plans with: forward reasoning by the rules the player is told |
| `src/case/check.js` | The checker: a second implementation that lists every possible world |
| `src/case/state.js` | The state of a case in play and the reducer that changes it |
| `src/case/evaluate.js` | Judges a Finding: it holds, or it fails on a number of points |
| `src/case/text.js` | The wording of records, as text segments |
| `src/case/serialize.js` | Saves (ids only) and loads (the case is generated again from its seed) |
| `src/case/rng.js` | Seeded whole-number chance, one named stream per stage |
| `src/case/station.js`, `view.js`, `index.js` | The manifest indexed; the player's view of a case; the public surface |
| `src/case/data/frames.js`, `names.js`, `phrases.js` | Crime types, difficulty levels, trust rules, names and phrase banks, all as data |
| `scripts/verify-cases.mjs`, `scripts/case-audit.mjs` | Generates n cases per level and runs every check |
| `test/*.test.mjs` | 50 tests of the case core for `node --test`, 11 of them on the later phases, beside 12 of the game |

Run `npm test` for the tests and `npm run check:cases` for the bulk check. `npm run build` is unchanged.

## The model

**Three identities.** Every person has a body (what is seen), a pass (what machines record) and a name (what papers hold). Each source of evidence sees one layer. Solving a case means finding the body, the pass and the name of one person.

| Record | Layer | How exact | Where it is found | What it says |
| --- | --- | --- | --- | --- |
| `ping` | pass | exact minute | a reader at a terminal or gate | this pass was read here |
| `sale` | pass | exact minute | a till | this pass paid for this here |
| `served` | body | a span, part of a wardrobe | the keeper, asked about a sale | what the customer looked like |
| `seen` | body | a span, part of a wardrobe | a keeper | one of the parties was here |
| `unit` | body | exact minute, part of a wardrobe | a service unit's log | one party in view |
| `glimpse` | body | exact minute, part of a wardrobe | the scene | the figure doing the act |
| `duty` | name | a whole span | a post's own sheet | this name held the post throughout |
| `booking` | name and pass | | an office | this name travels on this pass |
| `access` | name, and again by pass | | an office, a terminal | who held the key, tool or code |
| `tie` | name, and again by pass | custody rows carry a place and minute | an office, a terminal | custody of a parcel, or an open dealing |
| `mark` | | | the scene | how it was done (two records on paper, and one to be looked at on the fixture) |
| `trace` | body, or pass | part of a wardrobe, or a pass number | the scene, at a marker | what whoever did it left behind |
| `said` | body | | a party | where they say they were |
| `amend` | body | | a party, pressed with a keeper's denial | where they now say they were |
| `told` | body | a span, part of a wardrobe | a party | someone else they saw |
| `absent` | body | a span | a keeper, asked about an account | nobody like that came here |
| `watch` | pass and body | | a reader, watched today | this pass was read as this figure walked within reach |
| `shy` | body | | a reader, watched today | this figure walked within reach and no pass was read |

A `ping` or a `sale` may be marked as a second issue of its pass: see "A copied pass" below.

**Joins.** A `booking` ties a name to a pass. A till ties a pass to a body when a keeper's account covers the minute of a sale. The two registers of a case are each kept twice, by name on paper and by pass at a reader, and list the same people; where their rows share a tag or file number, that is a join too. Two identities recorded too far apart at one moment are not the same person. The third join is made today and not last shift: a reader reads a pass as its holder walks within reach, and the Examiner is there to see who that is. It exists only for a party whose walk today passes a reader, and `reader: false` leaves it out.

**The present is never rewritten.** The crime happened last shift and its movements are invented on the baked place graph. Each party is one of the 96 residents and commuters who walk the station today, so every description in evidence is true of a figure the player can go and look at. Keepers testify only where the manifest says a place is `staffed`: since every shop was given a keeper, all 54 shops and the four Exchange stalls. Nobody is described by skin tone.

**Crime types are data** (`data/frames.js`). Two frames ship.

| | Theft | Killing |
| --- | --- | --- |
| Scene | a locker bank, a stall, or a shop | a public walk or a gate approach |
| When | premises with posted hours are robbed after they close | any hour of the working day |
| Slot 4, `how` | method: override key, seal cutter, latch shim, day code, substituted tag | means: vent cycle, sleep patches, coolant bleed, bridged panel, freight hook |
| Slot 5, `tie` | where the item is now: the custody desk that took a parcel of its class | motive: the open dealing between the culprit and the deceased |
| The figure to hide | none | the victim, a figure taken out of today's crowd (`hide`) |

The tone is administrative: certificates, logs and registers. Nothing is described beyond a cause on a medical desk certificate.

## The later phases

Four things were added on 29 November 2026. Each is a kind of evidence in the generator, the solver and the checker, and none changes how the others work.

**A physical scene.** Every scene now holds records that are not paper. One says what the fixture shows: a third statement of how it was done, and the only one that is looked at. In about half of cases there is also something left behind (a thread of cloth, a strip of armband, a buckle off a pack strap), which says one more thing about what the culprit wears. The generator picks an attribute the glimpse did not show and that at least one innocent also wears, so a trace never picks the culprit out alone. These records have the source `trace`. `availableAt` does not return them; `tracesAt` lists them, one to a marker.

**A copied pass.** In half of contested claims and two thirds of tangled ones the culprit carries a copy of another party's pass. The copy is read at a post near the scene on the way in, pays at a till before that in about a third of such cases, and is found snapped in two at the scene. Machines log it as a second issue of the pass. Three things follow, all told to the player. A second issue was in the hand of the one who did it, so it places the culprit and says nothing about the pass's holder. The keeper who took it describes the culprit, with one attribute that at least one other party shares. And nobody copies their own pass, so its holder did not do it. The culprit's own account leaves out where the copy was used. Plain claims have no copied pass.

**A reader watched today.** The crowd's walks are fixed, so the bake follows each walking figure through one turn of the timetable and records which of the 13 readers (four terminals, three gates, six escalators) they come within 2.8 m of, and the longest a visitor could wait for them there. 30 of the 96 walking figures pass at least one. A party who does can be watched at their reader: the record joins their pass to their body, exactly. The culprit and an innocent with an errand to hide go unread, which is a record too and proves nothing. These records have the source `live`; `liveAt` lists them.

**A second account.** A party whose account a keeper has denied can be pressed with the denial. An innocent with an errand to hide then says where they really were, and a record already in the case bears it out. The culprit names somewhere open and unstaffed. Both use the same words, and both prove nothing by the third rule; what differs is whether a record agrees.

**The Finding** is five cards: body, pass, name, `how` and `tie`. It is filled only from cards the player has collected. It is judged whole, and the verdict is a count of failed points that never says which. A case allows three filings. Nothing is timed, nothing expires, statements can be asked for again, and a failed filing closes nothing.

## The rules the player is told

A solver may use these and nothing else. The first five are the design's. The sixth and seventh, and one rule per frame, were added because deduction is not sound without them; see "Where this departs from the brief". The last three came with the later phases.

1. Records and traces are true, but narrow: each shows one thing at one place.
2. Bystanders and keepers are honest, but vague about the time and about what they saw.
3. What a party says about themselves proves nothing.
4. What a party says about someone else holds, unless the speaker is the one who did it.
5. One person did it, alone.
6. A pass reads only in its holder's hand. Every person has one body, one pass and one name.
7. Every extract in a docket concerns the listed parties and nobody else.
8. What is left at a scene was left by the one who did it.
9. The port issues a pass once. A read marked ISSUE 2 is of a copy, and a copy is in the hand of the one who did it. Nobody copies their own pass.
10. A reader reads every pass that comes within reach of it. A party who goes unread has something to hide, and that alone proves nothing.

Theft: nothing leaves the port between shifts, and goods not carried are held on record. After the act the item went into custody under the taker's own pass and name. Killing: the office accepts as motive only an open dealing on record between a party and the deceased, and every such dealing is on the schedule.

The docket names the parties three times, as three unlinked lists in three different orders: names, passes, and the figures who may be approached.

## How a case is made

A case is built proof first. Each stage draws from its own stream of chance, so a change to the wording cannot change who did it; a test adds a phrase to every bank and confirms the facts do not move.

1. **Setting.** The frame, the scene, the hour, how it was done, and the span the claim allows.
2. **Stops.** The places this case uses: counters with keepers, tills without, readers, and public places to wait.
3. **Cast.** One figure is drawn to be guilty and the others are cast around what the scene glimpse will show, so that it rules out some innocents and not others. What the culprit leaves at the scene is chosen here too.
4. **Plan.** For each innocent, two independent ways out, from: does not match the glimpse, does not match what was left at the scene, is not on the access register, is not on the tie register, holds the pass that was copied, pass records, body sightings, a signed duty sheet. On standard and hard, one innocent has an errand to hide and lies about it.
5. **Time.** Everyone's movements, laid out around the plan on the baked walking times. Alibi stays are placed first and the minutes that need a record are worked out from the walking times, so the timeline is built to fit and never drawn and thrown away.
6. **Pool.** Every record the truth supports.
7. **Reveal.** The planned records are shown, with what lies at the scene, every second issue and every reader watch among them. Then the solver is run with each record removed in turn and more are added until the answer is proved every time. Harder levels then withdraw what the proof can spare and blur what witnesses noticed, keeping that property. Last, true records that prove nothing new are dealt so that the amount of paperwork does not point at anyone.
8. **Words.** The text of each record.

Then the checker runs. If it refuses the case, the attempt is thrown away and the next one is drawn, up to 12.

## The checker

`check.js` imports nothing. It is given the player's view of a case (no truth) and the manifest, and it works the other way round from the solver. It lists every possible world: every way of pairing the names, passes and bodies, every party who might have done it, every `how` and `tie` card, every minute the act might have started. A world survives if no record contradicts it under the rules above. A second issue of a pass is a place the culprit was, not its holder, and a world in which the culprit holds the copied pass does not survive. A case ships only if

- exactly one Finding survives;
- the same one survives when any single record outside the docket is taken away;
- every record can be reached from the docket through what each one needs first;
- the five cards of that Finding can be collected; and
- every party caught in a lie, other than the culprit, is placed elsewhere by a record and is ruled out with every party's word set aside.

The solver is sound but not complete, and the checker is complete within its limits. If it meets more than 6,000 pairings, or runs out of patience placing sightings, it keeps the world, which can only fail a case.

## Interfaces

```js
import { generateCase, playerView, check, initialState, reduce, availableAt, tracesAt, liveAt, availableTopics, evaluate, save, load, plain, stationOf } from './case/index.js';
import manifest from './data/station-manifest.json';

const made = generateCase(seed, manifest, { level: 'standard' });   // also: frame, reader: false, attempts, check, trace
let state = initialState(made);                                      // the docket is already in hand

availableAt(made, state, placeId);                // ids of records that can be read at a place now
tracesAt(made, state, placeId);                   // [{ id, found }]: what lies at a scene, one to a marker
liveAt(made, state, placeId);                     // [{ id, figure, found }]: who can be watched for at a reader
availableTopics(made, state, figureId);           // [{ id, kind, about, items, asked }] for a party or a keeper
({ state, events } = reduce(made, state, { type: 'discover', item }));
({ state, events } = reduce(made, state, { type: 'ask', person, topic }));
({ state, events } = reduce(made, state, { type: 'link', a, b }));   // and 'unlink': the player's own notes
({ state, events } = reduce(made, state, { type: 'file', finding: { body, pass, name, how, tie } }));
evaluate(made, state, finding);                   // { holds, failed }
save(made, state);                                // { v, seed, level, options, found, asked, links, filings }
load(saved, manifest);                            // { made, state }
plain(made, stationOf(manifest), item.text);      // segments to a string
```

A case is plain data. It names places and figures by id and holds no coordinates and no markup. `made.items` are the records: `{ id, kind, brief, src, at, who, needs, cards, f, text }`. A record whose `src` is `trace` is looked at where it lies and one whose `src` is `live` is watched as it happens; the game decides when the Examiner is in a position to do either, and then finds it with `discover` like any other. `text` is a list of strings and small references (`{place}`, `{time}`, `{pass}`, `{name}`, `{body}`, `{look}`, `{card}`) for the game to draw as it likes. `made.truth` and `made.meta` are for the evaluator and for auditing; `playerView` removes them. Events are `found`, `card`, `answered`, `linked`, `unlinked`, `verdict` and `rejected`. A rejected action changes nothing and uses up nothing.

## Measured results

`node scripts/verify-cases.mjs 2000` on an Apple M1 Pro, Node 25, run again on 29 November 2026 with the later phases in. The raw output is in `docs/case-results-2000.txt`. Every case is generated twice, checked by the checker from the player's view, proved again by the solver, audited against its own truth and the manifest (places, hours, staff, wardrobes, walking times, and which readers each party's walk passes), linted for unfilled slots, and saved and restored.

| | Easy | Standard | Hard |
| --- | ---: | ---: | ---: |
| Parties, innocent liars | 4, 0 | 5, 1 | 6, 1 |
| Cases generated | 2000 of 2000 | 2000 of 2000 | 2000 of 2000 |
| Attempts per case, mean and worst | 1.00, 1 | 1.00, 2 | 1.00, 2 |
| Attempts thrown away, and why | none | 1 fragile | 5 fragile |
| Generation time, mean | 1.8 ms | 10.7 ms | 21.7 ms |
| Generation time, median | 1.7 ms | 10.1 ms | 19.0 ms |
| Generation time, 99th percentile | 3.9 ms | 23.5 ms | 69.3 ms |
| Generation time, worst | 12.2 ms | 73.8 ms | 162.0 ms |
| Of which the checker, mean | 0.7 ms | 1.5 ms | 4.2 ms |
| Same bytes on a second run | 2000 | 2000 | 2000 |
| Passed by the checker, and its Finding is the truth | 2000 | 2000 | 2000 |
| Proved by the solver | 2000 | 2000 | 2000 |
| True to its own truth and to the manifest | 2000 | 2000 | 2000 |
| Wording clean | 2000 | 2000 | 2000 |
| Lies caught; innocent liar placed and cleared | 2000 | 2000 | 2000 |
| Save restores | 2000 | 2000 | 2000 |
| Walking round of every place with a record | 4.1 min | 4.3 min | 4.5 min |
| Records per case, at how many places | 38.1 at 11.7 | 46.0 at 12.5 | 54.1 at 13.1 |
| Records withdrawn, descriptions blurred | 0.0, 0.0 | 7.7, 0.2 | 9.9, 0.4 |
| Descriptions per case; fitting more than one party | 8.7; 1.7 | 12.8; 3.9 | 16.9; 6.4 |
| Thefts, killings | 960, 1040 | 991, 1009 | 1019, 981 |
| Innocents planned out by what was left at the scene | 1572 | 2840 | 4126 |
| Innocents planned out as the holder of a copied pass | 0 | 1025 | 1318 |
| Deduction shapes; share of the commonest | 501; 1.6% | 1694; 0.3% | 1873; 0.2% |
| Chi-square of the culprit's place in the body, pass and name lists (limit) | 2.4, 2.3, 5.0 (16.27) | 6.4, 4.8, 2.2 (18.47) | 2.3, 3.2, 17.7 (20.52) |
| Culprit has uniquely the most, the least paperwork (even odds; limit) | 11.3%, 25.5% (25.0%; 37.5%) | 13.1%, 19.8% (20.0%; 30.0%) | 9.0%, 18.1% (16.7%; 25.0%) |

Every hard check passed for every case at every level. In counts, a bare number is out of the cases generated. One figure is close to its limit: on hard, the culprit's place in the name list has a chi-square of 17.7 against a limit of 20.52, because the second name in the list was guilty 278 times where 333 is even. The pass and body lists show nothing like it and no other level does.

Smaller samples, 400 seeds a level, show how the new evidence sits in cases:

| | Easy | Standard | Hard |
| --- | ---: | ---: | ---: |
| Cases with a reader to watch | 76% | 89% | 94% |
| Reader records per case, read and unread | 1.2 | 1.7 | 2.0 |
| Cases with something left at the scene besides the fixture | 46% | 59% | 61% |
| Cases with a copied pass | none | 52% | 66% |
| Of those, the copy also paid at a till | | 33% | 29% |
| Unsettled when all of the new evidence is taken away at once | 0.5% | 13% | 25% |

Each innocent has two independent ways out by plan, so no single kind of evidence is often needed alone.

A second issue was also read as if it were an ordinary pass record, to see what a player who missed the rule would conclude. Of the 208 contested and 265 tangled cases with a copy:

| | Standard | Hard |
| --- | ---: | ---: |
| The records contradict themselves: the pass's holder is in two places at once | 25% | 22% |
| The same single answer | 71% | 72% |
| More than one answer | 3% | 6% |
| A different single answer | 2 cases | 2 cases |

**Tests.** `npm test`: the 50 tests of the case core pass in about four seconds. Eleven are on the later phases: what the manifest says of readers, a scene that is looked at, a trace the culprit wears, how often a pass is copied, what a second issue means, three broken cases (the culprit's own pass copied, a copy read far away during the act, a reader watch that joins the wrong pass), a reader watch found by being there, and the two second accounts. The rest cover determinism, the checker on good cases and on seven kinds of deliberately broken case, the reducer and evaluator including a whole case played from the docket to a Finding that holds, saving, the manifest, and purity. The purity test reads code, not prose: it fails on an import from outside `src/case/` and `src/data/`, on member access to the page or its window object, on `Math.random`, and on the clock, and it passes shop descriptions that merely contain those words. A second test takes `Math.random` and the clock away and generates anyway.

**Size.** `src/case/` is 14 files, 122.8 kB as written and 37.9 kB gzipped without minifying. The manifest is 65.6 kB, 11.4 kB gzipped, and is data the game loads beside it.

## Is each slot of the Finding provably unique?

- **Body, pass, name: yes.** The checker pairs every name with every pass and body and keeps what the records allow. One triple is left, and it is left again with any one record removed.
- **`how` (method or means): yes, but it is stated and not deduced.** Three scene records each say what was done, one of them the fixture itself, and each maps to one entry of the frame's table. The slot can still be got wrong: the claimant's own belief is wrong about half the time, and at standard and hard there is a register for something that was not used. It also does work elsewhere, because the right register rules people out.
- **`tie` for a theft (where the item is now): yes, under the port's rule.** The custody registers are complete and kept twice. The culprit has one row, after the act, and the checker rejects a row that was written before the goods could have reached the desk. What the record proves is that the culprit left a parcel of the right class there. That the parcel is the item rests on the stated rule that goods not carried are held on record.
- **`tie` for a killing (motive): unique only by convention.** Each party has at most one open dealing with the deceased, and the motive is defined as the culprit's. No evidence shows that the dealing is why the act was done, and none could. The slot tests whether the player has joined the culprit's name or pass correctly; it is not a proof of motive. If the game wants motive to be evidence, it needs a new kind of record, which this pass does not invent.

## Where this departs from the brief

- **Two rules and a frame rule were added to the five trust rules.** Without "a pass reads only in its holder's hand", a pass record proves nothing about a person. Without "every extract concerns the listed parties", a keeper's "someone in a long coat" could be anyone on the station. Without the frame rules, the fifth slot has no defined answer. All are told to the player (`TRUST_RULES`, `FRAMES[id].rule`).
- **The parties are a closed set in all three layers,** given by the docket. This is what makes "exactly one Finding" checkable.
- **The wardrobe is read, not derived.** The bake takes each figure's wardrobe record from the builder that drew it (`population.wardrobes`, `districts.commuterWardrobes`, `station.keepers`, the market's `stallkeepers`), which all draw from `src/data/wardrobe.js`. One function in the bake turns that record into the six words a witness may use.
- **The purity test checks code references,** as corrected during the build, because the shop catalogues in `src/data/` are prose.
- **Three things the station does not publish are declared in the bake:** the positions of the Arrivals and Observation terminals, the trade of each Exchange stall, and the name of the claims office. Promenade shops and stalls have no posted hours in the station, so their `hours` are `null` and they never close; only Deck 01 hours are real.
- **The culprit lies at every level.** "No lies on easy" is built as no innocent liar. On easy, then, the one party whose account a keeper denies is always the culprit. The proof does not use that, but a player may.
- **A killing always hides a figure.** The victim is always drawn from today's crowd.
- **The checker runs inside `generateCase`,** so its time is part of the generation time above. `check: false` skips it.
- **Extra files:** `station.js`, `view.js`, three data tables, and `scripts/case-audit.mjs`, which the verify script and the tests share.
- **The copy is labelled.** A machine that read a copied pass logs it as a second issue. The harder puzzle, in which a pass is simply read in two places it could not have walked between and the player must work out which read is the copy, was not built: the checker could have judged it, but the planning solver would have needed a search it does not have, and a player on a phone would have had a great deal to hold in mind.
- **The culprit's walk today is not changed.** The crowd's routes are authored and calibrated together, and a figure cannot be sent somewhere else without redoing that. What differs about the culprit today is what a reader does as they pass and what they say when pressed.

## What the game layer provides

- **Places by id.** The manifest has no coordinates. `src/places.js` names and locates every place from the same builders that draw the station, for the bake and for the running app, and gives a point to stand at each. The ids are the shops' own ids, the stallkeepers' ids, `terminal-<sector>`, and slugs of the notice codes.
- **Figures by id.** Parties are `resident-N` and `commuter-N`; keepers are `keeper-<place id>` (`made.staff`). `world.locate` in `src/main.js` finds any of them, and `world.setHidden` takes `made.hide` out of the crowd while a killing is open.
- **A way to be in the right place.** The game sets out a marker for each trace and finds the record when the Examiner looks at it from beside it. It finds a reader watch when the party is within 3.6 m of the reader and the Examiner is within 18 m of it on the same floor.
- **A way to read each source:** records at a place (`availableAt`), topics for a person (`availableTopics`), a notebook for links, and a filing form of five slots filled from cards.
- **The rules, shown to the player:** `TRUST_RULES`, the frame's rule, and the walking minutes between places, which the alibis are built on.
- **Storage** for what `save` returns, and the seed.
- **The station's name** is one field of the manifest, read from the page title when the station is baked. A test confirms that under another name no case mentions the old one.

## What is left

- **No person has played a case.** A script now plays whole claims in the browser, which shows they can be completed, not how they feel. That easy is easier than hard still follows from how they are built (parties, lies, vague witnesses, records withdrawn), not from watching anyone solve one. The record counts above may be too many to read comfortably.
- **Generation in the browser is not timed.** The game generates a case on the main thread when a claim is taken; the times above are Node's.
- **Only 30 of the 96 walking figures pass a reader,** so a reader watch exists for about a third of parties and a silent reader for about a third of culprits. 20 figures sit or stand still and 46 walk loops that pass none of the 13 readers.
- **Going unread gives the culprit away on a plain claim,** where nobody else has anything to hide. This is the same weakness as the keeper's denial on easy, which was already there. The proof does not use it.
- **A copied pass rarely misleads.** Read as an ordinary pass it led to a different single answer in 4 of 473 cases. In about a quarter it contradicts itself, which a player will notice; otherwise it adds evidence.
- **Paperwork is not perfectly even.** The culprit has uniquely the most records less often than even odds. That is inside the limit the verify script enforces, and a player cannot use it to do better than chance by half, but it is not flat.
- **A party's word about another is rarely what settles a case.** The rule is implemented in both the solver and the checker, and such statements appear in most cases, but the plan never depends on one.
- **The graph of what each record needs is still shallow:** a keeper is asked about a sale or an account already in hand, a party speaks of others after accounting for themselves, and a party is pressed once a keeper has denied them. Nothing is more than three steps from the docket.
- **The lifts and the four independent traders in the hall are not places.** Lifts and escalators are timed links between places.
- **The station manifest must be baked again whenever floors, shops, staff or wardrobes change.** `npm test` now runs `node scripts/bake-station.mjs --check` and fails when it is stale; the production build does not.
