#!/usr/bin/env node
// Builds the published site into dist/: node tools/build-site.js [YYYY-MM-DD]
// The work is FablesCore's (fables-core/build-site.js): only daily puzzles through today, in the
// game's time zone, are published. The repo itself keeps the full bank.
'use strict';
const { join } = require('node:path');
const { siteBuilder } = require('../fables-core/build-site.js');

module.exports = siteBuilder({ root: join(__dirname, '..'), bank: 'SEQUELFABLES_BANK' });

if (require.main === module) {
  const r = module.exports.buildSite(process.argv[2]);
  console.log(`dist/ built for ${r.today}: ${r.daily} daily puzzles and ${r.repeats} repeats published, ${r.unlimited} unlimited.`);
}
