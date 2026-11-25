/**
 * What the player can read of a case: everything except the truth and the generator's own
 * notes. The checker is given this and nothing more.
 */
export function playerView(made) {
  const { truth: _truth, meta: _meta, ...view } = made;
  return view;
}
