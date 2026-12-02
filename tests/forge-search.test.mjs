import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const alternate = path.join(root, 'rfo-knowledge-tool/alternate');
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(alternate, 'vendor/minisearch.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(alternate, 'compare-core.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(alternate, 'search-core.js'), 'utf8'), context);
const Search = context.ForgeSearch;

function corpus() {
  const base = JSON.parse(fs.readFileSync(path.join(root, 'rfo-knowledge-tool/kb.json'), 'utf8'));
  const updates = JSON.parse(fs.readFileSync(path.join(root, 'rfo-knowledge-tool/updates.json'), 'utf8'));
  const mappings = JSON.parse(fs.readFileSync(path.join(alternate, 'mappings.json'), 'utf8'));
  const map = new Map(base.entries.map(entry => [entry.id, entry]));
  updates.entries.forEach(entry => map.set(entry.id, entry));
  for (const [id, patch] of Object.entries(mappings.entries || {})) {
    if (map.has(id)) map.set(id, {...map.get(id), ...patch});
  }
  return [...map.values()];
}

const entries = corpus();
const started = performance.now();
const sat = Search.searchEntries(entries, 'simplified acquisition threshold');
const exactMs = performance.now() - started;

test('simplified acquisition threshold ranks FAR 2.101 and the snippet shows $350,000', () => {
  assert.equal(sat[0].id, 'far-2-101-thresholds');
  assert.equal(Search.sectionNumber(sat[0]), '2.101');
  assert.match(sat[0].legacyText, /Simplified acquisition threshold means \$350,000/);
  const hit = Search.excerpt(sat[0], 'simplified acquisition threshold');
  assert.match(hit.text, /\$350,000/);
  const center = hit.text.replace(/^…|…$/g, '');
  const at = center.toLowerCase().indexOf('simplified acquisition threshold');
  assert.ok(at >= 0);
  assert.ok(Math.abs(at + 'simplified acquisition threshold'.length / 2 - center.length / 2) < 80);
});

test('clause numbers resolve, including FAR/DFARS prefixes and the 52.204-21 renumber', () => {
  assert.equal(Search.searchEntries(entries, '52.204-21')[0].id, 'far-52-240-93');
  assert.equal(Search.searchEntries(entries, '252.204-7012')[0].id, 'dfars-252-001');
  assert.equal(Search.sectionNumber(Search.searchEntries(entries, '252.204-7012')[0]), '252.204-7012');
  const far = Search.searchEntries(entries, 'FAR 2.101');
  assert.equal(far[0].id, 'far-2-101-thresholds');
  assert.notEqual(Search.sectionNumber(far[0]), '12.101');
  assert.equal(Search.searchEntries(entries, 'DFARS 215.403-1')[0].id, 'dfars-215-001');
  assert.equal(Search.searchEntries(entries, 'dfars215.403-1')[0].id, 'dfars-215-001');
  assert.equal(Search.regType(Search.searchEntries(entries, 'DFARS 215.403-1')[0]), 'dfars');
});

test('quoted phrases stay exact and a typo still finds the threshold section', () => {
  const quoted = Search.searchEntries(entries, '"simplified acquisition threshold means $350,000"');
  assert.equal(quoted[0].id, 'far-2-101-thresholds');
  const reversed = Search.searchEntries(entries, '"threshold means $350,000 simplified"');
  assert.ok(!reversed.some(entry => entry.id === 'far-2-101-thresholds'));
  const typoStarted = performance.now();
  const typo = Search.searchEntries(entries, 'simplifed acquisition threshold');
  const typoMs = performance.now() - typoStarted;
  assert.equal(typo[0].id, 'far-2-101-thresholds');
  assert.ok(typoMs < 5000, 'typo search built the index too slowly: ' + typoMs);
  console.log('SEARCH_TIMING exactMs=' + exactMs.toFixed(0) + ' typoMs=' + typoMs.toFixed(0));
});

test('stemming matches a plural query to the singular stored word', () => {
  const sample = [
    {id:'one', group:'Part 1 — Example', title:'FAR 1.000 — Supply example', summary:'', keywords:[], legacyText:'Agencies buy supplies.', rfoText:'Agencies buy supplies.', legacy:[], rfo:[]},
    {id:'two', group:'Part 1 — Example', title:'FAR 1.001 — Unrelated', summary:'', keywords:[], legacyText:'No purchasing word here.', rfoText:'No purchasing word here.', legacy:[], rfo:[]}
  ];
  const hits = Search.searchEntries(sample, 'supply');
  assert.deepEqual(hits.map(entry => entry.id), ['one']);
});
