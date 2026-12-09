/*! FablesCore kids: drawing the robots. */
// Drawing the robots, in four moods: happy, think, oops and proud. Shared by the Young Learners
// games (CatchFables, TeachFables, FairFables); the robots' names and colors come from kids/robots.js.
// Original drawings, made with Claude. Code: MIT. Drawings: CC BY 4.0, © 2026 Michael A. Heroux.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FablesKids = Object.assign(root.FablesKids || {}, factory());
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LINE = '#3a4a6b';
  const MARKS = {
    star: (c) => `<path d="M64 108l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="${c}"/>`,
    bolt: (c) => `<path d="M67 107l-9 13h7l-4 12 11-15h-7l4-10z" fill="${c}"/>`,
    dot: (c) => `<circle cx="64" cy="120" r="7" fill="${c}"/>`,
    gear: (c) => `<g fill="${c}"><circle cx="64" cy="120" r="6"/><rect x="61" y="109" width="6" height="22" rx="2"/><rect x="53" y="117" width="22" height="6" rx="2"/><rect x="61" y="109" width="6" height="22" rx="2" transform="rotate(45 64 120)"/><rect x="61" y="109" width="6" height="22" rx="2" transform="rotate(-45 64 120)"/></g>`,
  };

  // One robot, as an SVG string. `label` is its accessible name; omit it for a decorative copy.
  function robotSvg(robot, mood = 'happy', label) {
    const c = robot;
    const mouth = {
      happy: '<path d="M52 72 Q64 84 76 72" fill="none" stroke="#bff7f0" stroke-width="4" stroke-linecap="round"/>',
      proud: '<path d="M50 70 Q64 88 78 70 Z" fill="#bff7f0"/>',
      think: '<path d="M56 76 L72 76" fill="none" stroke="#bff7f0" stroke-width="4" stroke-linecap="round"/>',
      oops: '<path d="M54 79 Q64 71 74 79" fill="none" stroke="#bff7f0" stroke-width="4" stroke-linecap="round"/>',
    }[mood] ?? '';
    const eyes = mood === 'think'
      ? '<circle cx="50" cy="54" r="8" fill="#bff7f0"/><circle cx="78" cy="54" r="8" fill="#bff7f0"/><circle cx="53" cy="50" r="3" fill="#22324f"/><circle cx="81" cy="50" r="3" fill="#22324f"/>'
      : mood === 'proud'
        ? '<path d="M42 56 Q50 46 58 56" fill="none" stroke="#bff7f0" stroke-width="4" stroke-linecap="round"/><path d="M70 56 Q78 46 86 56" fill="none" stroke="#bff7f0" stroke-width="4" stroke-linecap="round"/>'
        : '<circle cx="50" cy="54" r="8" fill="#bff7f0"/><circle cx="78" cy="54" r="8" fill="#bff7f0"/><circle cx="52" cy="51" r="3" fill="#fff"/><circle cx="80" cy="51" r="3" fill="#fff"/>';
    const brows = mood === 'oops' ? `<path d="M42 42 L56 38 M86 42 L72 38" stroke="#bff7f0" stroke-width="3" stroke-linecap="round"/>` : '';
    const arms = mood === 'proud'
      ? `<path d="M28 112 L12 92 M100 112 L116 92" stroke="${LINE}" stroke-width="6" stroke-linecap="round"/><circle cx="11" cy="90" r="6" fill="${c.ears}" stroke="${LINE}" stroke-width="3"/><circle cx="117" cy="90" r="6" fill="${c.ears}" stroke="${LINE}" stroke-width="3"/>`
      : `<path d="M28 112 L14 130 M100 112 L114 130" stroke="${LINE}" stroke-width="6" stroke-linecap="round"/><circle cx="13" cy="132" r="6" fill="${c.ears}" stroke="${LINE}" stroke-width="3"/><circle cx="115" cy="132" r="6" fill="${c.ears}" stroke="${LINE}" stroke-width="3"/>`;
    const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
    return `<svg class="kids-robot mood-${mood}" viewBox="0 0 128 170" ${a11y}>
      <line x1="64" y1="22" x2="64" y2="9" stroke="${LINE}" stroke-width="4" stroke-linecap="round"/><circle cx="64" cy="8" r="6" fill="${c.dot}" stroke="${LINE}" stroke-width="2"/>
      ${arms}
      <rect x="18" y="22" width="92" height="70" rx="20" fill="${c.head}" stroke="${LINE}" stroke-width="4"/>
      <rect x="30" y="34" width="68" height="46" rx="14" fill="#22324f"/>
      ${eyes}${brows}${mouth}
      <rect x="9" y="44" width="11" height="24" rx="5" fill="${c.ears}" stroke="${LINE}" stroke-width="3"/><rect x="108" y="44" width="11" height="24" rx="5" fill="${c.ears}" stroke="${LINE}" stroke-width="3"/>
      <rect x="54" y="91" width="20" height="8" fill="${LINE}"/>
      <rect x="28" y="98" width="72" height="54" rx="16" fill="${c.body}" stroke="${LINE}" stroke-width="4"/>
      <rect x="44" y="106" width="40" height="30" rx="8" fill="#fff6e0" stroke="${LINE}" stroke-width="3"/>
      ${MARKS[c.mark] ? MARKS[c.mark]('#ff7a59') : ''}
      <circle cx="50" cy="144" r="3.5" fill="#ff7a59"/><circle cx="64" cy="144" r="3.5" fill="#5ec2c6"/><circle cx="78" cy="144" r="3.5" fill="#22324f"/>
      <rect x="38" y="151" width="16" height="16" rx="5" fill="${LINE}"/><rect x="74" y="151" width="16" height="16" rx="5" fill="${LINE}"/>
    </svg>`;
  }

  // {R} in puzzle text becomes the robot's name.
  const named = (text, robot) => String(text).replaceAll('{R}', robot.name);

  return { robotSvg, named };
});
