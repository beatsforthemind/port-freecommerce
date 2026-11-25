/**
 * The words evidence is written in: forms, logs, notices and clipped testimony. Each kind of
 * record has a few wordings; the text stage picks one. {braces} mark a slot that text.js fills.
 */
export const PHRASES = Object.freeze({
  claim: Object.freeze({
    theft: [
      'CLAIM {ref}. {station}, {office}. Lodged by {claimant}, keeper at {place}. Removed: {item}. {Fixture} stood {state} and unattended from {from} to {to}. The item was in place at {from} and gone at {to}. The act needs {minutes} minutes at {fixture}.',
      'CLAIM {ref}, {office}, {station}. Claimant: {claimant}, {place}. Goods removed: {item}. Premises {state} and unattended {from} to {to}; item present at the first hour, absent at the second. Time required at {fixture}: {minutes} minutes.',
    ],
    killing: [
      'CLAIM {ref}. {station}, {office}. Lodged by the medical desk for the estate of {victim}, pass {victimPass}. Last read alive at {from}. Found at {place} at {to}. The act needs {minutes} minutes at {fixture}.',
      'CLAIM {ref}, {office}, {station}. Deceased: {victim}, pass {victimPass}. Pass last read {from}. Found {to}, {place}. Lodged by the medical desk on behalf of the estate. Time required at {fixture}: {minutes} minutes.',
    ],
  }),
  alleged: ['The claimant believes the means was: {how}. This is belief, not record.', 'Claimant\'s own view of the means: {how}. Unverified.'],
  names: ['PARTIES NAMED. {list}. Each remains on the port until a Finding is filed.', 'PARTIES TO THE CLAIM. {list}. All are held on the port pending a Finding.'],
  passes: ['READER SUMMARY. Passes of the named parties, one to a party: {list}.', 'PASS SUMMARY, attached by the clerk. One pass to each named party: {list}.'],
  figures: ['NOTICE TO PARTIES. Each named party has been told to remain in public areas. They may be approached: {list}.', 'ATTENDANCE. The named parties are on the port today and may be approached: {list}.'],
  ping: ['{time}  PASS {pass}  READ  {place}', '{time}  {place}  READER  PASS {pass}'],
  sale: ['{time}  {place}  TILL  {goods}  PASS {pass}', '{time}  SALE  {goods}  PASS {pass}  {place}'],
  served: [
    'Keeper, {place}: "That sale, between {from} and {to}. {Look}. That is what I noticed."',
    'Keeper, {place}: "I served that one myself, some time from {from} to {to}. {Look}."',
  ],
  seen: [
    'Keeper, {place}: "One of your parties was here between {from} and {to}. {Look}."',
    'Keeper, {place}: "Yes, one of them. Some time from {from} to {to}. {Look}. No more than that."',
  ],
  unit: ['{time}  SERVICE UNIT ({unit})  {place}  FIGURE NOTED: {look}', '{time}  {place}  UNIT LOG ({unit})  ONE PARTY IN VIEW: {look}'],
  glimpse: [
    '{time}  SERVICE UNIT ({unit})  {place}  ONE FIGURE AT {FIXTURE}: {look}. NO FACE RETAINED.',
    '{time}  {place}  UNIT LOG ({unit})  FIGURE WORKING AT {FIXTURE}: {look}. VIEW PARTIAL.',
  ],
  duty: ['DUTY SHEET, {place}. {name}: on post {from} to {to} without relief. Countersigned.', 'POST LOG, {place}. {name} held the post from {from} to {to}. Countersigned at relief.'],
  booking: ['LODGING REGISTER. {name}. Pass of issue: {pass}.', 'PASSAGE LIST. {name}, travelling on pass {pass}.', 'BERTH BOOKING. Name: {name}. Pass: {pass}.'],
  watch: ['Observed at the {place} reader: pass {pass} printed while {body} stood at the post.'],
  absent: [
    'Keeper, {place}: "Between {from} and {to}? No. Nobody like that came to this counter. {Look}: I would have noticed."',
    'Keeper, {place}: "Not here, not from {from} to {to}. {Look}? No one like that."',
  ],
  told: [
    '{Body}: "I saw one of the others at {place}, some time from {from} to {to}. {Look}."',
    '{Body}: "One of the other parties was at {place} between {from} and {to}. {Look}. That is all I can say."',
  ],
  said: ['{Body}: "Where I was: {stays}."', '{Body}: "For the record: {stays}."'],
  stay: ['{place} from {from} to {to}', '{place}, {from} to {to}'],
});

/** How a wardrobe attribute is put into a witness's mouth. */
export const LOOK_WORDS = Object.freeze({
  pack: Object.freeze({ true: 'a travel pack on the back', false: 'no pack' }),
  armband: value => value === 'none' ? 'no armband' : `${value} armbands`,
  head: value => /helmet$/.test(value) ? `a ${value}` : value,
});

/** What a till line says was bought, by the trade of the shop. */
export const GOODS = Object.freeze({
  food: ['broth, one bowl', 'tea, one pot', 'flatbread'],
  noodles: ['long noodle', 'dumplings, five', 'tea, one pot'],
  bar: ['house tea', 'ring water', 'the long one'],
  provisions: ['transit salt', 'ration tin', 'water, five litres'],
  produce: ['dried plum', 'preserved fruit', 'transit salt'],
  parts: ['gasket set', 'seal tape', 'line, per metre'],
  repair: ['bench fee', 'seal test', 'strap rivets'],
  tailoring: ['hem repair', 'collar, fitted', 'cuff patch'],
  outfitter: ['boot resole', 'liner patch', 'seal renewal'],
  charts: ['route sheet', 'chart copy', 'berth index'],
  books: ['charts, used', 'postcards', 'field guide'],
  pharmacy: ['pressure salts', 're-entry kit', 'gravity tablets'],
  luggage: ['strap set', 'case tag', 'hold, one cycle'],
  exchange: ['conversion fee', 'token roll', 'ledger copy'],
  office: ['copy fee', 'form fee', 'seal fee'],
  botany: ['moss jar', 'seed tape', 'herb cuttings'],
  curios: ['mounted sliver', 'polished stone', 'record copy'],
  sensory: ['air sample, two minutes', 'quiet, five minutes', 'view rental'],
  habitat: ['viewing fee', 'key deposit', 'floor plan'],
  salvage: ['fitting, used', 'panel offcut', 'hand tool, used'],
  other: ['sundries'],
});
