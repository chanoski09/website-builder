'use strict';
// Client-side retrieval for FORGE. Ranking bonuses from the alternate reader
// (section number, sourced renumber, "means" definitions, title, summary)
// stay in rankScore. MiniSearch adds stemming, typo tolerance, and a field
// boost used when those exact bonuses tie or a word is misspelled.
(function (root) {
  const MiniSearch = root.MiniSearch;
  const DISCLAIMER = 'Answers are quoted from the regulation text in FORGE. Verify against acquisition.gov.';
  const CLAUSE_RE = /\d+\.\d+(?:-\d+)*/g;
  const STOP = new Set('a an the is are was were be been being what who when where why how does do did must shall should may can could would will of to for in on at by from with as into over than then that this these those it its i me my we our you your please explain tell show about and or if not no nor per'.split(' '));
  const SOURCED_RENUMBERS = [
    {from:'52.204-21', toId:'far-52-240-93', toLabel:'52.240-93', note:'OPM class deviation dated May 20, 2026, on acquisition.gov, states: New clause 52.240-93, Basic Safeguarding of Covered Contractor Information Systems, replaces 52.204-21.'},
    {from:'52.204-2', toId:'far-52-240-92', toLabel:'52.240-92', note:'The same OPM deviation states: New clause 52.240-92, Security Requirements, replaces 52.204-2.'},
    {from:'52.204-23', toId:'far-52-240-91', toLabel:'52.240-91', note:'The same OPM deviation states: New clause 52.240-91, Security Prohibitions and Exclusions, replaces 52.204-23.'},
    {from:'52.204-25', toId:'far-52-240-91', toLabel:'52.240-91', note:'The same OPM deviation states: New clause 52.240-91, Security Prohibitions and Exclusions, replaces 52.204-25.'},
    {from:'52.204-27', toId:'far-52-240-91', toLabel:'52.240-91', note:'The same OPM deviation states: New clause 52.240-91, Security Prohibitions and Exclusions, replaces 52.204-27.'},
    {from:'52.204-28', toId:'far-52-240-91', toLabel:'52.240-91', note:'The same OPM deviation states: New clause 52.240-91, Security Prohibitions and Exclusions, replaces 52.204-28.'},
    {from:'52.204-30', toId:'far-52-240-91', toLabel:'52.240-91', note:'The same OPM deviation states: New clause 52.240-91, Security Prohibitions and Exclusions, replaces 52.204-30.'},
    {from:'52.225-13', toId:'far-52-240-91', toLabel:'52.240-91', note:'The same OPM deviation states: New clause 52.240-91, Security Prohibitions and Exclusions, replaces 52.225-13.'},
    {from:'52.240-1', toId:'far-52-240-91', toLabel:'52.240-91', note:'The same OPM deviation states: New clause 52.240-91, Security Prohibitions and Exclusions, replaces 52.240-1.'},
    {from:'52.204-24', toId:'', toLabel:'52.240-90', note:'The same OPM deviation states: New provision 52.240-90, Security Prohibitions and Exclusions Representations and Certifications, replaces 52.204-24. This corpus has no card with that provision title.'},
    {from:'52.204-26', toId:'', toLabel:'52.240-90', note:'The same OPM deviation states: New provision 52.240-90 replaces 52.204-26. This corpus has no card with that provision title.'},
    {from:'52.204-29', toId:'', toLabel:'52.240-90', note:'The same OPM deviation states: New provision 52.240-90 replaces 52.204-29. This corpus has no card with that provision title.'},
    {from:'52.225-20', toId:'', toLabel:'52.240-90', note:'The same OPM deviation states: New provision 52.240-90 replaces 52.225-20. This corpus has no card with that provision title.'},
    {from:'52.225-25', toId:'', toLabel:'52.240-90', note:'The same OPM deviation states: New provision 52.240-90 replaces 52.225-25. This corpus has no card with that provision title.'}
  ];
  let indexState = null;

  function stripMarkers(str) {
    return String(str || '').replace(/\{\{[+\-~](.*?)[+\-~]\}\}/gs, '$1');
  }
  function validText(text) {
    return typeof text === 'string' && text.trim() && !text.startsWith('TODO');
  }
  function regType(e) {
    return e.title.startsWith('CAS') ? 'cas' : e.group.startsWith('DFARS') ? 'dfars' : e.group.startsWith('AFARS') ? 'afars' : 'far';
  }
  function regName(e) {
    const kind = regType(e);
    return kind === 'dfars' ? 'DFARS' : kind === 'afars' ? 'AFARS' : kind === 'cas' ? 'CAS' : 'FAR';
  }
  function sectionNumber(e) {
    return e.title.match(/^(?:FAR|DFARS|AFARS)\s+(\d+\.[\w-]+)/)?.[1] || '';
  }
  function clauseTokens(raw) {
    return String(raw || '').match(CLAUSE_RE) || [];
  }
  function isClause(term) {
    return /^\d+\.\d+(?:-\d+)*$/.test(term);
  }
  function hasClause(text, clause) {
    if (!text || !clause) return false;
    const escaped = clause.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?:^|[^0-9])' + escaped + '(?:$|[^0-9])').test(String(text).toLowerCase());
  }
  function renumbersFor(raw) {
    const tokens = new Set(clauseTokens(raw));
    return SOURCED_RENUMBERS.filter(item => tokens.has(item.from));
  }
  function normalizeQuery(raw) {
    return String(raw || '').replace(/\b(far|dfars|afars|cas)(?=\s*\d)/gi, '$1 ');
  }
  function stem(word) {
    if (!word || word.length < 5 || /\d/.test(word)) return word;
    if (word.endsWith('ies') && word.length > 5) return word.slice(0, -3) + 'y';
    if (word.endsWith('es') && word.length > 5 && !word.endsWith('sses')) return word.slice(0, -2);
    if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) return word.slice(0, -1);
    return word;
  }
  function tokenize(text) {
    const source = String(text || '').toLowerCase();
    const out = [];
    const re = /\d+\.\d+(?:-\d+)*|[a-z0-9]+/g;
    let match;
    while ((match = re.exec(source))) out.push(match[0]);
    return out;
  }
  function processTerm(term) {
    if (!term || term.length < 2) return null;
    if (/\d/.test(term)) return term;
    return stem(term);
  }
  function searchFields(e) {
    return [
      {label:'Title', text:e.title},
      {label:'Summary', text:e.summary},
      ...['legacy', 'rfo'].flatMap(side => (e[side] || []).map(item => ({label:side === 'legacy' ? 'Legacy overview' : 'Revised overview', text:item.t}))),
      {label:'Legacy source text', text:e.legacyText},
      {label:'Revised source text', text:e.rfoText},
      {label:e.supplementalText?.label || 'Supplementary procedure', text:e.supplementalText?.text},
      {label:'Source note', text:e.sourceNote}
    ].filter(field => validText(field.text));
  }
  function prepareEntries(entries) {
    if (entries._forgePrepared) return entries;
    for (const entry of entries) {
      entry.summary = entry.summary || '';
      entry.searchText = [...searchFields(entry).map(field => field.text), entry.group, ...(entry.keywords || [])].filter(Boolean).join(' ').toLowerCase();
    }
    entries._forgePrepared = true;
    return entries;
  }
  function numberField(entry) {
    const aliases = SOURCED_RENUMBERS.filter(item => item.toId === entry.id).map(item => item.from);
    return [sectionNumber(entry), entry.legacyCitation, entry.revisedCitation, ...aliases].filter(Boolean).join(' ');
  }
  function bodyField(entry) {
    return [
      entry.legacyText,
      entry.rfoText,
      ...(entry.legacy || []).map(item => item.t),
      ...(entry.rfo || []).map(item => item.t),
      entry.supplementalText?.text,
      entry.sourceNote
    ].filter(validText).join('\n');
  }
  function ensureMini(entries) {
    prepareEntries(entries);
    if (!indexState || indexState.entries !== entries) indexState = {entries, mini:null, fuzzy:new Map()};
    if (indexState.mini) return indexState;
    if (!MiniSearch) throw new Error('MiniSearch failed to load.');
    const mini = new MiniSearch({
      fields:['number', 'title', 'summary', 'keywords', 'body'],
      storeFields:[],
      tokenize,
      processTerm,
      searchOptions:{
        boost:{number:8, title:5, keywords:3, summary:2, body:1},
        combineWith:'OR',
        fuzzy:term => (/\d/.test(term) || term.length < 5 ? 0 : 0.2),
        prefix:term => term.length >= 5 && !/\d/.test(term)
      }
    });
    mini.addAll(entries.map(entry => ({
      id:entry.id,
      number:numberField(entry),
      title:entry.title || '',
      summary:entry.summary || '',
      keywords:[...(entry.keywords || []), entry.group || ''].join(' '),
      body:bodyField(entry)
    })));
    indexState.mini = mini;
    return indexState;
  }
  function fuzzyHit(entries, term) {
    const state = ensureMini(entries);
    const key = processTerm(term) || term;
    if (state.fuzzy.has(key)) return state.fuzzy.get(key);
    const hits = state.mini.search(term, {
      combineWith:'OR',
      fuzzy:term.length >= 5 && !/\d/.test(term) ? 0.2 : 0,
      prefix:term.length >= 5 && !/\d/.test(term)
    });
    const found = {ids:new Set(hits.map(hit => hit.id)), score:new Map(hits.map(hit => [hit.id, hit.score]))};
    state.fuzzy.set(key, found);
    return found;
  }
  function fuzzyTermsFor(entries, terms) {
    const fuzzy = new Set();
    for (const term of terms) {
      if (isClause(term) || /[.]/.test(term) || term.length < 4) continue;
      if (!entries.some(entry => entry.searchText.includes(term))) fuzzy.add(term);
    }
    return fuzzy;
  }
  function termHit(entries, entry, term, blob, fuzzyTerms) {
    if (isClause(term)) return hasClause(blob, term) || hasClause((sectionNumber(entry) || '').toLowerCase(), term);
    if (blob.includes(term)) return true;
    if (!fuzzyTerms || !fuzzyTerms.has(term)) return false;
    return fuzzyHit(entries, term).ids.has(entry.id);
  }
  function parseSearchQuery(raw) {
    const phrases = [];
    const terms = [];
    const re = /[“"]([^”"]+)[”"]|(\S+)/g;
    let match;
    const source = normalizeQuery(raw);
    while ((match = re.exec(source))) {
      if (match[1] != null) {
        const phrase = match[1].trim().toLowerCase().replace(/\s+/g, ' ');
        if (phrase) phrases.push(phrase);
      } else if (match[2]) {
        const term = match[2].toLowerCase().replace(/^[^a-z0-9$]+|[^a-z0-9]+$/g, '');
        if (term) terms.push(term);
      }
    }
    return {phrases, terms};
  }
  function queryParts(raw) {
    const parsed = parseSearchQuery(raw);
    return [...parsed.phrases, ...parsed.terms];
  }
  function rankScore(entry, raw) {
    const query = normalizeQuery(raw);
    const parsed = parseSearchQuery(query);
    const phrases = parsed.phrases.map(phrase => phrase.replace(/\s+/g, ' '));
    const terms = parsed.terms;
    const title = (entry.title || '').toLowerCase();
    const summary = (entry.summary || '').toLowerCase();
    const number = (sectionNumber(entry) || '').toLowerCase();
    const tokens = new Set(clauseTokens(query.toLowerCase()));
    const blob = ((entry.legacyText || '') + ' ' + (entry.rfoText || '') + ' ' + (entry.legacy || []).map(item => item.t).join(' ') + ' ' + (entry.rfo || []).map(item => item.t).join(' ')).toLowerCase().replace(/\s+/g, ' ');
    let score = 0;
    if (number && (tokens.has(number) || phrases.some(phrase => phrase === number) || terms.some(term => term === number))) score += 100;
    if (renumbersFor(query).some(item => item.toId === entry.id)) score += 90;
    const definitionHit = phrases.some(phrase => blob.includes(phrase + ' means')) || (terms.length && blob.includes(terms.join(' ') + ' means'));
    if (definitionHit) score += 60;
    if (phrases.some(phrase => title.includes(phrase)) || (terms.length && title.includes(terms.join(' ')))) score += 20;
    if (phrases.some(phrase => summary.includes(phrase)) || (terms.length && summary.includes(terms.join(' ')))) score += 5;
    const prefix = query.toLowerCase().match(/\b(far|dfars|afars|cas)\b/);
    if (prefix && clauseTokens(query).length && regType(entry) === prefix[1]) score += 30;
    let titleHits = 0;
    for (const term of terms) {
      if (term.length < 3) continue;
      if (isClause(term) ? hasClause(title, term) : title.includes(term)) titleHits++;
    }
    if (titleHits) score += Math.min(12, titleHits * 4);
    if (/\bdefinitions?\b/.test(title) && titleHits) score += 15;
    return score;
  }
  function miniScore(entries, entry, terms) {
    let score = 0;
    for (const term of terms) {
      if (isClause(term) || term.length < 4 || /[.]/.test(term)) continue;
      const hit = indexState && indexState.mini ? fuzzyHit(entries, term) : null;
      if (hit) score += hit.score.get(entry.id) || 0;
    }
    return score;
  }
  function searchEntries(entries, raw) {
    prepareEntries(entries);
    const query = normalizeQuery(raw).trim();
    const parsed = parseSearchQuery(query);
    if (!parsed.phrases.length && !parsed.terms.length) return entries.slice();
    const renumberIds = new Set(renumbersFor(query).map(item => item.toId).filter(Boolean));
    const fuzzyTerms = fuzzyTermsFor(entries, parsed.terms);
    const hits = entries.filter(entry => {
      if (renumberIds.has(entry.id)) return true;
      const blob = entry.searchText.replace(/\s+/g, ' ');
      if (!parsed.phrases.every(phrase => blob.includes(phrase))) return false;
      return parsed.terms.every(term => termHit(entries, entry, term, blob, fuzzyTerms));
    });
    hits.sort((a, b) => rankScore(b, query) - rankScore(a, query) || miniScore(entries, b, parsed.terms) - miniScore(entries, a, parsed.terms));
    return hits;
  }
  function excerpt(entry, query) {
    const parsed = parseSearchQuery(query);
    const parts = queryParts(query);
    const has = (field, needle) => field.text.toLowerCase().replace(/\s+/g, ' ').includes(needle);
    const fields = searchFields(entry);
    const defines = field => {
      const normalized = field.text.toLowerCase().replace(/\s+/g, ' ');
      return parsed.phrases.some(phrase => normalized.includes(phrase + ' means')) || (parsed.terms.length && normalized.includes(parsed.terms.join(' ') + ' means'));
    };
    const joined = parsed.terms.join(' ');
    const field = fields.find(defines)
      || fields.find(item => joined && has(item, joined))
      || fields.find(item => parsed.phrases.every(phrase => has(item, phrase)) && parsed.terms.every(term => has(item, term)))
      || fields.find(item => parsed.phrases.every(phrase => has(item, phrase)))
      || fields.find(item => parts.some(part => has(item, part)));
    if (!field) return null;
    const text = stripMarkers(field.text).replace(/\s+/g, ' ');
    const lowered = text.toLowerCase();
    const phrase = [...parsed.phrases, joined].filter(Boolean).sort((a, b) => b.length - a.length).find(item => lowered.includes(item));
    const needle = phrase || [...parsed.phrases, ...parsed.terms].sort((a, b) => b.length - a.length).find(item => lowered.includes(item)) || '';
    const exact = lowered.indexOf(needle);
    const defined = needle ? lowered.indexOf(needle + ' means') : -1;
    const at = defined >= 0 ? defined : Math.max(0, exact);
    const matchLength = needle.length + (defined >= 0 ? ' means'.length : 0);
    const middle = at + matchLength / 2;
    const radius = 120;
    const start = Math.max(0, Math.floor(middle - radius));
    const end = Math.min(text.length, Math.ceil(middle + radius));
    return {label:field.label, text:(start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')};
  }
  function questionAnalysis(raw) {
    const question = String(raw || '').toLowerCase();
    const definition = /\b(what is|what are|what does|what do|define|definition of|meaning of)\b/.test(question);
    const threshold = /\bthreshold\b|\bhow much\b|\bdollar limit\b/.test(question);
    const prescription = /\b(who|when)\b/.test(question) && /\b(must|shall|should|required|insert|prescribe)\b/.test(question);
    let intent = 'general';
    if (definition) intent = 'definition';
    else if (threshold) intent = 'threshold';
    else if (prescription) intent = 'prescription';
    return {intent, definition, threshold, prescription};
  }
  function focusTerms(raw) {
    const parsed = parseSearchQuery(raw);
    const terms = parsed.terms.filter(term => isClause(term) || (term.length > 2 && !STOP.has(term)));
    return {phrases:parsed.phrases, terms:terms.length ? terms : parsed.terms.slice()};
  }
  function matchTerms(entries, terms, phrases) {
    const fuzzyTerms = fuzzyTermsFor(entries, terms);
    return entries.filter(entry => {
      const blob = entry.searchText.replace(/\s+/g, ' ');
      if (!phrases.every(phrase => blob.includes(phrase))) return false;
      return terms.every(term => termHit(entries, entry, term, blob, fuzzyTerms));
    });
  }
  function answerScore(entry, focus, analysis) {
    let score = rankScore(entry, focus);
    const title = (entry.title || '').toLowerCase();
    const number = (sectionNumber(entry) || '').toLowerCase();
    const stored = ((entry.legacyText || '') + '\n' + (entry.rfoText || '')).toLowerCase();
    if (analysis.definition) {
      const contentTerms = String(focus || '').toLowerCase().split(/\s+/).filter(Boolean);
      const defined = contentTerms.some(term => !isClause(term) && stored.replace(/[“”"']/g, '').includes(term + ' means'));
      if (defined && (number === '2.101' || /\bdefinitions?\b/.test(title))) score += 80;
      else if (number === '2.101' || /\bdefinitions?\b/.test(title)) score += 15;
      if (defined) score += 25;
    }
    if (analysis.threshold) {
      if (/\$\s?\d/.test(entry.legacyText || '') || /\$\s?\d/.test(entry.rfoText || '')) score += 35;
      if (number === '2.101') score += 25;
    }
    if (analysis.prescription) {
      const head = (title + ' ' + (entry.legacyText || '').slice(0, 700) + ' ' + (entry.rfoText || '').slice(0, 700)).toLowerCase();
      if (/insert the clause|as prescribed in|contracting officer shall|contracting officer must/.test(head)) score += 50;
      if (clauseTokens(focus).some(clause => head.includes(clause) && /insert|prescrib/.test(head))) score += 40;
    }
    if (analysis.definition && focus && stored.includes(focus.toLowerCase() + ' means')) score += 20;
    return score;
  }
  function usableSides(entry) {
    const sides = [];
    if (validText(entry.legacyText)) sides.push({side:'legacy', text:stripMarkers(entry.legacyText), placeholder:/not yet available/i.test(entry.legacyText.slice(0, 220))});
    if (validText(entry.rfoText)) sides.push({side:'rfo', text:stripMarkers(entry.rfoText), placeholder:/not yet available/i.test(entry.rfoText.slice(0, 220)) || entry.revisedStatus === 'unavailable' && sides.some(item => item.side === 'legacy')});
    if (validText(entry.supplementalText?.text)) sides.push({side:'supplement', text:stripMarkers(entry.supplementalText.text), placeholder:false});
    return sides;
  }
  function bestMeans(text, terms) {
    const re = /[^\n.]{0,140}\bmeans\b/gi;
    let match;
    let best = null;
    while ((match = re.exec(text))) {
      const window = match[0].toLowerCase();
      const hits = terms.filter(term => window.includes(term)).length;
      if (!best || hits > best.hits) best = {index:match.index, length:match[0].length, hits};
    }
    return best && best.hits ? best : null;
  }
  function locate(text, terms, analysis) {
    const means = bestMeans(text, terms.filter(term => !isClause(term)));
    if ((analysis.definition || analysis.threshold) && means) return means;
    const lower = text.toLowerCase();
    if (analysis.threshold) {
      const money = lower.search(/\$\s?\d[\d,]*/);
      if (money >= 0) return {index:money, length:1};
    }
    const ordered = [...terms].sort((a, b) => b.length - a.length);
    for (const term of ordered) {
      const at = isClause(term) ? lower.search(new RegExp('(?:^|[^0-9])' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[^0-9])')) : lower.indexOf(term);
      if (at >= 0) return {index:at < 0 ? 0 : at, length:term.length};
    }
    return null;
  }
  function snapSlice(text, found) {
    const end = Math.min(text.length, found.index + found.length + 180);
    let start = found.index;
    const meansAt = text.toLowerCase().indexOf(' means', start);
    if (meansAt >= start && meansAt < start + found.length) {
      let termStart = meansAt;
      const floor = Math.max(0, meansAt - 90);
      while (termStart > floor && /[A-Za-z0-9 ,\-/“”"'’]/.test(text[termStart - 1])) termStart--;
      start = termStart;
    } else {
      start = Math.max(0, found.index - 48);
      if (start > 0 && /\S/.test(text[start - 1]) && /\S/.test(text[start])) {
        const back = text.lastIndexOf(' ', start);
        if (back >= 0 && start - back < 24) start = back + 1;
      }
    }
    return text.slice(start, end).trim();
  }
  function labelFor(text, needle) {
    if (typeof regulatoryBlocks !== 'function' || !needle) return '';
    let blocks = [];
    try { blocks = regulatoryBlocks(text) || []; } catch { return ''; }
    const lower = needle.toLowerCase();
    let best = null;
    for (const block of blocks) {
      const at = String(block.text || '').toLowerCase().indexOf(lower);
      if (at < 0) continue;
      if (!best || at < best.at) best = {at, label:block.label || ''};
    }
    if (!best || best.at > 160 || !/^\([0-9A-Za-z]+\)$/.test(best.label || '')) return '';
    return best.label;
  }
  function versionNote(entry, side, slice) {
    const legacy = validText(entry.legacyText) ? stripMarkers(entry.legacyText) : '';
    const revised = validText(entry.rfoText) ? stripMarkers(entry.rfoText) : '';
    const name = regName(entry);
    const both = legacy && revised;
    const unavailable = entry.revisedStatus === 'unavailable' || /not yet available/i.test((entry.rfoText || '').slice(0, 240));
    if (unavailable && legacy) return 'Quoted from the codified ' + name + ' text. RFO deviation text for this section is not yet available.';
    if (!both) return '';
    const inBoth = slice && legacy.includes(slice) && revised.includes(slice);
    if (name === 'DFARS') {
      return side === 'rfo'
        ? 'Quoted from the RFO DFARS class deviation. Codified DFARS text is also stored for this section.'
        : 'Quoted from codified DFARS. An RFO class-deviation text is also stored for this section.';
    }
    if (name === 'FAR') {
      if (inBoth) return 'This passage is stored in both the codified FAR text and the RFO model deviation.';
      return side === 'rfo'
        ? 'Quoted from the RFO model deviation. Codified FAR text is also stored for this section.'
        : 'Quoted from the codified FAR text. An RFO model deviation is also stored for this section.';
    }
    return 'Both stored versions of this section are in FORGE.';
  }
  function pickPassage(entry, terms, analysis) {
    let best = null;
    for (const item of usableSides(entry)) {
      if (item.placeholder) continue;
      const found = locate(item.text, terms, analysis);
      if (!found) continue;
      const slice = snapSlice(item.text, found);
      if (!item.text.includes(slice)) continue;
      const termCount = terms.filter(term => slice.toLowerCase().includes(term)).length;
      const dollars = (slice.match(/\$\s?\d[\d,]*/g) || []).length;
      const means = /\bmeans\b/i.test(slice) ? 1 : 0;
      const score = termCount * 5 + means * 8 + (analysis.threshold ? dollars * 6 : dollars) + (item.side === 'legacy' ? 0.1 : 0);
      if (!best || score > best.score) best = {item, slice, found, score};
    }
    if (!best) return null;
    const needle = best.slice.toLowerCase().includes('means') ? (best.slice.match(/[^.\n]{0,80}\bmeans\b/i) || [''])[0] : terms.find(term => best.slice.toLowerCase().includes(term)) || '';
    const label = labelFor(best.item.text, needle);
    return {
      entryId:entry.id,
      title:entry.title,
      citation:citationFor(entry, label),
      text:best.slice,
      side:best.item.side,
      versionNote:versionNote(entry, best.item.side, best.slice)
    };
  }
  function citationFor(entry, label) {
    const number = sectionNumber(entry);
    const name = regName(entry);
    if (!number) return entry.title || name;
    return name + ' ' + number + (label || '');
  }
  function extractiveAnswer(entries, question) {
    prepareEntries(entries);
    const analysis = questionAnalysis(question);
    const focused = focusTerms(question);
    let terms = focused.terms.slice();
    let hits = matchTerms(entries, terms, focused.phrases);
    while (!hits.length && terms.some(term => !isClause(term))) {
      let drop = 0;
      let fewest = Infinity;
      terms.forEach((term, index) => {
        if (isClause(term)) return;
        const count = entries.reduce((total, entry) => total + (entry.searchText.includes(term) ? 1 : 0), 0);
        if (count < fewest) { fewest = count; drop = index; }
      });
      terms.splice(drop, 1);
      if (!terms.length) break;
      hits = matchTerms(entries, terms, focused.phrases);
    }
    const focus = [...focused.phrases, ...terms].join(' ');
    hits.sort((a, b) => answerScore(b, focus, analysis) - answerScore(a, focus, analysis));
    const passages = [];
    const seen = new Set();
    for (const entry of hits) {
      if (passages.length >= 3) break;
      const passage = pickPassage(entry, terms, analysis);
      if (!passage || seen.has(passage.entryId + '\n' + passage.text)) continue;
      seen.add(passage.entryId + '\n' + passage.text);
      passages.push(passage);
    }
    return {disclaimer:DISCLAIMER, intent:analysis.intent, passages};
  }

  root.ForgeSearch = {
    DISCLAIMER,
    prepareEntries,
    parseSearchQuery,
    queryParts,
    rankScore,
    renumbersFor,
    sectionNumber,
    regType,
    searchEntries,
    excerpt,
    questionAnalysis,
    extractiveAnswer
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
