/**
 * The case generator: the pure-logic core of the Examiner's game. Nothing here draws, reads
 * the page, keeps time or rolls its own dice. See docs/case-generator.md.
 */
export { generateCase, CASE_VERSION } from './generate.js';
export { solve } from './solve.js';
export { check, possibleFindings } from './check.js';
export { playerView } from './view.js';
export { initialState, reduce, availableTopics, availableAt, tracesAt, liveAt, FILINGS_ALLOWED } from './state.js';
export { evaluate, cardsHeld, findingFault } from './evaluate.js';
export { plain, describeLook } from './text.js';
export { save, load, caseText } from './serialize.js';
export { stationOf, LOOK_KEYS } from './station.js';
export { FRAMES, LEVELS, JOINS, SLOTS, TRUST_RULES } from './data/frames.js';
