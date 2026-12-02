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
const strip = context.stripMarkers;

function corpus() {
  const base = JSON.parse(fs.readFileSync(path.join(root, 'rfo-knowledge-tool/kb.json'), 'utf8'));
  const updates = JSON.parse(fs.readFileSync(path.join(root, 'rfo-knowledge-tool/updates.json'), 'utf8'));
  const mappings = JSON.parse(fs.readFileSync(path.join(alternate, 'mappings.json'), 'utf8'));
  const map = new Map(base.entries.map(entry => [entry.id, entry]));
  updates.entries.forEach(entry => map.set(entry.id, entry));
  for (const [id, patch] of Object.entries(mappings.entries || {})) {
    if (map.has(id)) map.set(id, {...map.get(id), ...patch});
  }
  return map;
}

const byId = corpus();
const entries = [...byId.values()];

function stored(entry) {
  return [entry.legacyText, entry.rfoText, entry.supplementalText?.text].filter(Boolean).map(strip);
}

test('a definition question quotes FAR 2.101 and the stored threshold', () => {
  const answer = Search.extractiveAnswer(entries, 'What is the simplified acquisition threshold?');
  assert.equal(answer.disclaimer, 'Answers are quoted from the regulation text in FORGE. Verify against acquisition.gov.');
  assert.equal(answer.intent, 'definition');
  assert.ok(answer.passages.length >= 2 && answer.passages.length <= 3);
  const first = answer.passages[0];
  assert.equal(first.citation, 'FAR 2.101');
  assert.match(first.text, /Simplified acquisition threshold means \$350,000/);
  assert.ok(stored(byId.get(first.entryId)).some(text => text.includes(first.text)));
  assert.match(first.versionNote, /codified FAR/i);
  assert.match(first.versionNote, /RFO/i);
  for (const passage of answer.passages) {
    assert.match(passage.citation, /^(FAR|DFARS|AFARS|CAS) /);
    assert.ok(stored(byId.get(passage.entryId)).some(text => text.includes(passage.text)), passage.citation);
  }
});

test('a clause question cites DFARS 252.204-7012(a) verbatim and notes the missing deviation', () => {
  const answer = Search.extractiveAnswer(entries, 'What is adequate security under DFARS 252.204-7012?');
  const passage = answer.passages[0];
  assert.equal(passage.citation, 'DFARS 252.204-7012(a)');
  assert.match(passage.text, /Adequate security/);
  assert.match(passage.text, /means/);
  assert.ok(strip(byId.get('dfars-252-001').legacyText).includes(passage.text));
  assert.match(passage.versionNote, /codified DFARS/i);
  assert.match(passage.versionNote, /not yet available/i);
});

test('a who/when must question quotes the clause prescription', () => {
  const answer = Search.extractiveAnswer(entries, 'When must the clause at 52.202-1 be inserted?');
  assert.equal(answer.intent, 'prescription');
  const passage = answer.passages.find(item => item.citation.startsWith('FAR 2.201'));
  assert.ok(passage, answer.passages.map(item => item.citation).join(', '));
  assert.match(passage.text, /Insert the clause at 52\.202-1/);
  assert.ok(strip(byId.get(passage.entryId).legacyText).includes(passage.text));
});
