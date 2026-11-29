/**
 * Crime types, as data. A frame says where its act can happen, how it can be done, and which
 * two slots of the Finding it adds to the three identities.
 *
 * Every frame has the same two extra slots underneath its own labels:
 *   how: what was done at the scene. Two scene records state it, and a register lists who had
 *        the tool, key or code it needs.
 *   tie: the record that ties one party to the act afterwards. For a theft, where the goods
 *        went into custody; for a killing, the open dealing the death resolved.
 *
 * In a template, {braces} mark a slot that text.js fills.
 */

/** The five slots of a Finding, in the order they are filed. */
export const SLOTS = Object.freeze(['body', 'pass', 'name', 'how', 'tie']);

const how = (id, label, minutes, log, note, sight, namesRegister, passRegister) => Object.freeze({ id, label, minutes, log, note, sight, registers: Object.freeze({ n: namesRegister, p: passRegister }) });

export const FRAMES = Object.freeze({
  theft: Object.freeze({
    id: 'theft',
    title: 'Removal of goods',
    slots: Object.freeze({ how: 'Method', tie: 'Where the item is now' }),
    rule: 'Nothing leaves the port between shifts, and goods not carried are held on record. After the act the item went into custody under the taker\'s own pass and name.',
    scenes: Object.freeze([
      Object.freeze({ id: 'locker', kind: 'shop', trades: ['luggage'], deck: 1, fixture: 'the locker bank', state: 'sealed' }),
      Object.freeze({ id: 'stall', kind: 'stall', fixture: 'the stall', state: 'shuttered' }),
      Object.freeze({ id: 'shop', kind: 'shop', fixture: 'the counter', state: 'locked' }),
    ]),
    hows: Object.freeze([
      how('override', 'Service override key', [2, 3],
        'LOCK LOG, {place}. Cycled on service override. No pass presented.',
        'FITTER\'S NOTE, {place}. Catch and plate unmarked. Opened with the service key, as built.',
        'AT {FIXTURE}. Catch and plate are unmarked. The override barrel stands a quarter turn off rest: opened with the service key.',
        'OVERRIDE KEY REGISTER. Keys signed out this shift to:', 'KEY CABINET READER. Cabinet opened this shift by passes:'),
      how('cutter', 'Seal cutter', [3, 4],
        'SEAL RECORD, {place}. Band parted at one point. Edge clean.',
        'FITTER\'S NOTE, {place}. The band was cut, not torn. A crib cutter leaves this edge.',
        'AT {FIXTURE}. The seal band hangs in two pieces. The ends are clean and square: parted with a seal cutter.',
        'TOOL CRIB LOANS. Seal cutters out this shift, signed for by:', 'TOOL CRIB READER. Cutter rack released this shift to passes:'),
      how('shim', 'Latch shim', [3, 4],
        'LOCK LOG, {place}. Latch released. No cycle recorded.',
        'FITTER\'S NOTE, {place}. Bright line across the latch tongue. Shimmed from outside.',
        'AT {FIXTURE}. A bright scratch runs across the latch tongue. The latch was slipped with a shim.',
        'FITTERS\' PERMITS. Latch tools carried this shift under permit by:', 'PERMIT GATE READER. Latch tools declared this shift on passes:'),
      how('daycode', 'Day code', [2, 3],
        'LOCK LOG, {place}. Opened on the day code. No pass presented.',
        'CLERK\'S NOTE, {place}. The code entered was the valid day code. It is issued on signature only.',
        'AT {FIXTURE}. No mark on the catch, the plate or the band. The keypad holds its last entry: the day code.',
        'DAY CODE ISSUE. Signed for this shift by:', 'CODE DESK READER. Code slips printed this shift for passes:'),
      how('tag', 'Substituted tag', [2, 4],
        'TAG AUDIT, {place}. The tag on the fixture does not match the ledger line.',
        'CLERK\'S NOTE, {place}. The false tag came off a port printer after the ledger closed.',
        'AT {FIXTURE}. The tag is fresh print laid over the patch of an older one. The tag was substituted.',
        'TAG PRINTER ACCESS. Operators signed on this shift:', 'TAG PRINTER READER. Print jobs this shift from passes:'),
    ]),
    tie: Object.freeze({
      id: 'custody',
      // Where a parcel can be left on record, by trade.
      trades: Object.freeze(['luggage', 'office', 'exchange', 'salvage', 'curios', 'repair', 'charts']),
      card: 'Held at {place}',
      registers: Object.freeze({ n: 'CUSTODY TAGS, {class}. Issued after {from}:', p: 'CUSTODY READERS, {class}. Taken in after {from}:' }),
    }),
    // What can be taken. The class is what a custody desk writes on the tag.
    goods: Object.freeze([
      ['a sealed case of metering valves', 'sealed case'], ['a cased sextant', 'sealed case'], ['a tray of cut lenses, boxed', 'sealed case'],
      ['a tube of bonded charts', 'long tube'], ['a tube of survey film', 'long tube'],
      ['a roll of seal fabric', 'soft roll'], ['a roll of cured leather', 'soft roll'],
      ['a packet of transit bonds', 'flat packet'], ['a ledger of pledges', 'flat packet'], ['a packet of sealed seed stock', 'flat packet'],
    ]),
  }),
  killing: Object.freeze({
    id: 'killing',
    title: 'Death by another\'s act',
    slots: Object.freeze({ how: 'Means', tie: 'Motive' }),
    rule: 'The office accepts as motive only an open dealing on record between a party and the deceased. Every such dealing is on the schedule.',
    scenes: Object.freeze([
      Object.freeze({ id: 'walk', kind: 'public', fixture: 'the rail', state: 'clear' }),
      Object.freeze({ id: 'gate', kind: 'gate', fixture: 'the lock approach', state: 'clear' }),
    ]),
    hows: Object.freeze([
      how('vent', 'Vent cycle on a service lock', [3, 4],
        'PANEL LOG, {place}. Manual vent cycle run from the service panel. No pass presented.',
        'MEDICAL DESK CERTIFICATE. Cause: loss of pressure. Consistent with a vented space.',
        'AT {FIXTURE}. The service panel cover hangs open and the manual lever is down: a vent cycle, run by hand.',
        'SERVICE CODE HOLDERS. Lock panel codes current this shift:', 'PANEL CODE READER. Code tokens drawn this shift on passes:'),
      how('sedative', 'Sleep patches over the dose', [2, 3],
        'DISPENSARY RECORD. One strip of sleep patches unaccounted for at the shift count.',
        'MEDICAL DESK CERTIFICATE. Cause: breathing stopped under sedation. Patches found: three. Issued dose: one.',
        'AT {FIXTURE}. Three patch backings lie on the deck. An issued dose is one: sleep patches, over the dose.',
        'DISPENSARY ISSUE LIST. Sleep patches signed for this shift by:', 'DISPENSARY READER. Patch drawer released this shift to passes:'),
      how('coolant', 'Coolant bleed', [3, 4],
        'PLANT LOG, {place}. Coolant bleed opened by hand at the bay valve.',
        'MEDICAL DESK CERTIFICATE. Cause: cold exposure. Consistent with a coolant bleed in a closed bay.',
        'AT {FIXTURE}. The bay valve handwheel stands two turns open, with frost on the stem: a coolant bleed.',
        'LINE KEY HOLDERS. Bay valve keys out this shift:', 'LINE KEY READER. Valve key locker opened this shift by passes:'),
      how('current', 'Bridged panel', [2, 3],
        'PLANT LOG, {place}. Breaker held closed by hand. Panel bridged at the bus.',
        'MEDICAL DESK CERTIFICATE. Cause: electrical. Consistent with a bridged panel.',
        'AT {FIXTURE}. The plant panel door is open and a wire lies across the bus: the panel was bridged.',
        'PANEL KEY HOLDERS. Plant panel keys out this shift:', 'PANEL KEY READER. Panel key locker opened this shift by passes:'),
      how('hook', 'Freight hook', [2, 3],
        'FREIGHT CRIB LOG. One hook returned out of sequence, unsigned.',
        'MEDICAL DESK CERTIFICATE. Cause: head injury. The mark matches a freight hook.',
        'AT {FIXTURE}. A freight hook hangs from the rail by its strap, out of its rack order.',
        'FREIGHT CRIB LOANS. Hooks out this shift, signed for by:', 'FREIGHT CRIB READER. Hook rack released this shift to passes:'),
    ]),
    tie: Object.freeze({
      id: 'dealing',
      card: '{dealing}',
      registers: Object.freeze({ n: 'SCHEDULE OF OPEN DEALINGS, {victim}. Counterparties:', p: 'DEALINGS TERMINAL, account of the deceased. Entries open at death:' }),
      // The kinds of dealing a death can resolve: an id, the card's words, and the ledger's short form.
      kinds: Object.freeze([
        ['debt', 'A debt owed to the deceased', 'debt, unpaid'],
        ['lease', 'A berth lease the deceased was contesting', 'lease, contested'],
        ['claim', 'A claim the deceased had lodged', 'claim, pending'],
        ['share', 'A partnership share that passes on death', 'share, survivorship'],
        ['surety', 'A surety the deceased could call in', 'surety, callable'],
        ['witness', 'Testimony the deceased was due to give', 'testimony, listed'],
        ['lien', 'A cargo lien the deceased held', 'lien, held'],
      ]),
    }),
  }),
});

/**
 * The three ways two identity layers can be joined by evidence. The reader join is made live:
 * a reader reads a pass as its holder walks within reach, and the Examiner is there to see who
 * that is. It exists only for a party whose walk today passes a reader.
 */
export const JOINS = Object.freeze({
  booking: Object.freeze({ layers: ['name', 'pass'], on: true }),
  till: Object.freeze({ layers: ['pass', 'body'], on: true }),
  reader: Object.freeze({ layers: ['pass', 'body'], on: true }),
});

/**
 * Difficulty. `parties` is how many people the claim names. `alike` is how many innocents the
 * scene glimpse fails to rule out. `trim` is how many times the generator tries to withdraw a
 * record or blur a description while the case stays provable. `vague` is how many keepers and
 * parties in six notice only one thing about the person they describe, which may fit others. `spare` is how many more records
 * than the culprit an innocent is given when the generator evens out the paperwork. `fraud` is
 * how many claims in six have a copied pass in them.
 */
export const LEVELS = Object.freeze({
  easy: Object.freeze({ id: 'easy', parties: 4, liars: 0, alike: [1, 2], period: [8, 10], trim: 0, blur: 0, vague: 0, spare: [1, 2], fraud: 0 }),
  standard: Object.freeze({ id: 'standard', parties: 5, liars: 1, alike: [2, 3], period: [9, 12], trim: 13, blur: 3, vague: 2, spare: [1, 2], fraud: 3 }),
  hard: Object.freeze({ id: 'hard', parties: 6, liars: 1, alike: [3, 4], period: [10, 14], trim: 20, blur: 6, vague: 3, spare: [1, 2], fraud: 4 }),
});

/** The rules the player is told. A solver may use these and nothing else. */
export const TRUST_RULES = Object.freeze([
  'Records and traces are true, but narrow: each shows one thing at one place.',
  'Bystanders and keepers are honest, but vague about the time and about what they saw.',
  'What a party says about themselves proves nothing.',
  'What a party says about someone else holds, unless the speaker is the one who did it.',
  'One person did it, alone.',
  'A pass reads only in its holder\'s hand. Every person has one body, one pass and one name.',
  'Every extract in a docket concerns the listed parties and nobody else.',
  'What is left at a scene was left by the one who did it.',
  'The port issues a pass once. A read marked ISSUE 2 is of a copy, and a copy is in the hand of the one who did it. Nobody copies their own pass.',
  'A reader reads every pass that comes within reach of it. A party who goes unread has something to hide, and that alone proves nothing.',
]);
