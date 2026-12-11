/*! FablesCore kids: the four robots of the Young Learners games (CatchFables, TeachFables, FairFables). */
// The four robots. Names, colors and order live here only, so they can change (the family is
// voting on a favorite) without touching any puzzle: puzzles store a robot's place in this list,
// and their text says {R} wherever the robot's name goes.
// Code: MIT. The robots themselves (names, colors, drawings): CC BY 4.0, © 2026 Michael A. Heroux.
(function (root, list) {
  if (typeof module === 'object' && module.exports) module.exports = { ROBOTS: list };
  else root.FablesKids = Object.assign(root.FablesKids || {}, { ROBOTS: list });
})(typeof self !== 'undefined' ? self : this, [
  { name: 'Pip', head: '#5ec2c6', body: '#ffc94a', ears: '#ffc94a', dot: '#ff7a59', mark: 'star' },
  { name: 'Bolt', head: '#ff6b5e', body: '#4f8cff', ears: '#ffd23f', dot: '#ffd23f', mark: 'bolt' },
  { name: 'Beep', head: '#a78bfa', body: '#7ddc8c', ears: '#f9a8d4', dot: '#f472b6', mark: 'dot' },
  { name: 'Tinker', head: '#f4a259', body: '#b5835a', ears: '#7bc6a4', dot: '#7bc6a4', mark: 'gear' },
]);
