'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const all = sel => [...document.querySelectorAll(sel)];
  const state = {entries: [], byId: new Map(), meta: {}, entry: null, detail: 'overview', layout: 'aligned', page: 0, results: [], saved: new Set()};
  const PAGE_SIZE = 20;
  const LABELS = {far: ['Legacy FAR', 'RFO model deviation'], dfars: ['Codified DFARS', 'RFO DFARS class deviation'], afars: ['Legacy AFARS', 'Revised AFARS / PGI'], cas: ['Historical CAS baseline', 'CAS final rule notice']};
  // Clause replacements stated in the OPM Part 40 class deviation dated May 20, 2026, on acquisition.gov. A card is linked only when its title is that new clause.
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
  function clauseTokens(raw){return String(raw||'').match(/\d+\.\d+(?:-\d+)?/g)||[];}
  function renumbersFor(raw){const tokens=new Set(clauseTokens(raw));return SOURCED_RENUMBERS.filter(r=>tokens.has(r.from));}
  const element = (tag, cls, text) => {const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e;};
  const regType = e => e.title.startsWith('CAS') ? 'cas' : e.group.startsWith('DFARS') ? 'dfars' : e.group.startsWith('AFARS') ? 'afars' : 'far';
  const clean = text => stripMarkers(String(text || ''));
  const validText = text => typeof text === 'string' && text.trim() && !text.startsWith('TODO');
  const sectionNumber = e => e.title.match(/^(?:FAR|DFARS|AFARS)\s+(\d+\.[\w-]+)/)?.[1];
  const announce = text => {$('announcement').textContent = text;};
  function link(label, url) {
    try {const parsed = new URL(url); if (!['https:', 'http:'].includes(parsed.protocol)) return null;
      const a = element('a', '', label + ' ↗'); a.href = parsed.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a;
    } catch {return null;}
  }
  function copyCiteButton(cite){const b=element('button','copy-cite','Copy citation');b.type='button';b.setAttribute('aria-label','Copy citation '+cite);b.addEventListener('click',async ev=>{ev.stopPropagation();let copied=false;try{await navigator.clipboard.writeText(cite);copied=true;}catch{}toast(copied?'Citation copied: '+cite:'Citation: '+cite);});return b;}
  let toastTimer;function toast(text){const box=$('toast');if(!box){announce(text);return;}box.hidden=false;box.textContent=text;announce(text);clearTimeout(toastTimer);toastTimer=setTimeout(()=>{box.hidden=true;box.textContent='';},4000);}
  function showPage(page) {
    all('[data-screen]').forEach(e => e.hidden = e.dataset.screen !== page);
    all('[data-page]').forEach(e => e.setAttribute('aria-pressed', String(e.dataset.page === page)));
  }
  function buildGroups() {
    const previous = $('group').value; $('group').replaceChildren(new Option('All parts', ''));
    const groups = [...new Set(state.entries.filter(e => $('reg').value === 'all' || regType(e) === $('reg').value).map(e => e.group))];
    groups.sort((a,b) => a.localeCompare(b, undefined, {numeric:true})).forEach(g => $('group').add(new Option(g, g)));
    if (groups.includes(previous)) $('group').value = previous;
  }
  function searchFields(e) {
    return [{label:'Title',text:e.title},{label:'Summary',text:e.summary},...['legacy','rfo'].flatMap(side=>(e[side]||[]).map(x=>({label:side==='legacy'?'Legacy overview':'Revised overview',text:x.t}))),{label:'Legacy source text',text:e.legacyText},{label:'Revised source text',text:e.rfoText},{label:e.supplementalText?.label||'Supplementary procedure',text:e.supplementalText?.text},{label:'Source note',text:e.sourceNote}].filter(x=>validText(x.text));
  }
  function parseSearchQuery(raw) {
    const phrases = [], terms = [];
    const re = /[“"]([^”"]+)[”"]|(\S+)/g;
    let match;
    while ((match = re.exec(String(raw || '')))) {
      if (match[1] != null) {
        const phrase = match[1].trim().toLowerCase().replace(/\s+/g, ' ');
        if (phrase) phrases.push(phrase);
      } else if (match[2]) terms.push(match[2].toLowerCase());
    }
    return {phrases, terms};
  }
  function queryParts(raw) {
    const parsed = parseSearchQuery(raw);
    return [...parsed.phrases, ...parsed.terms];
  }
  function queryMatches(e, raw) {
    const parsed = parseSearchQuery(raw);
    const blob = e.searchText.replace(/\s+/g, ' ');
    if(renumbersFor(raw).some(r=>r.toId&&r.toId===e.id))return true;
    return parsed.phrases.every(phrase => blob.includes(phrase)) && parsed.terms.every(term => e.searchText.includes(term));
  }
  function rankScore(e, raw){
    const parsed=parseSearchQuery(raw);
    const phrases=parsed.phrases.map(p=>p.replace(/\s+/g,' '));
    const terms=parsed.terms;
    const title=(e.title||'').toLowerCase();
    const summary=(e.summary||'').toLowerCase();
    const number=(sectionNumber(e)||'').toLowerCase();
    const tokens=new Set(clauseTokens(raw.toLowerCase()));
    const blob=((e.legacyText||'')+' '+(e.rfoText||'')+' '+(e.legacy||[]).map(x=>x.t).join(' ')+' '+(e.rfo||[]).map(x=>x.t).join(' ')).toLowerCase().replace(/\s+/g,' ');
    let score=0;
    if(number&&(tokens.has(number)||phrases.some(p=>p===number)||terms.some(t=>t===number)))score+=100;
    if(renumbersFor(raw).some(r=>r.toId===e.id))score+=90;
    const definitionHit=phrases.some(p=>blob.includes(p+' means'))||(terms.length&&blob.includes(terms.join(' ')+' means'));
    if(definitionHit)score+=60;
    if(phrases.some(p=>title.includes(p))||(terms.length&&title.includes(terms.join(' '))))score+=20;
    if(phrases.some(p=>summary.includes(p))||(terms.length&&summary.includes(terms.join(' '))))score+=5;
    return score;
  }
  function excerpt(e, query) {
    const parsed = parseSearchQuery(query);
    const parts = queryParts(query);
    const has = (field, needle) => field.text.toLowerCase().replace(/\s+/g, ' ').includes(needle);
    const fields = searchFields(e);
    const defines = x => {const n=x.text.toLowerCase().replace(/\s+/g,' ');return parsed.phrases.some(p=>n.includes(p+' means'))||(parsed.terms.length&&n.includes(parsed.terms.join(' ')+' means'));};
    const joined = parsed.terms.join(' ');
    const field = fields.find(defines)
      || fields.find(x => joined && has(x, joined))
      || fields.find(x => parsed.phrases.every(p => has(x, p)) && parsed.terms.every(t => has(x, t)))
      || fields.find(x => parsed.phrases.every(p => has(x, p)))
      || fields.find(x => parts.some(t => has(x, t)));
    if (!field) return null;
    const text = clean(field.text).replace(/\s+/g, ' ');
    const lowered = text.toLowerCase();
    const phrase = [...parsed.phrases, joined].filter(Boolean).sort((a,b)=>b.length-a.length).find(t=>lowered.includes(t));
    const needle = phrase || [...parsed.phrases, ...parsed.terms].sort((a, b) => b.length - a.length).find(t => lowered.includes(t)) || '';
    const i = Math.max(0, lowered.indexOf(needle));
    const start = Math.max(0, i - 100);
    const end = Math.min(text.length, i + needle.length + 100);
    return {label: field.label, text: (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')};
  }
  function highlighted(text,query) {
    const span=element('span');const terms=queryParts(query).sort((a,b)=>b.length-a.length);
    if(!terms.length){span.textContent=text;return span;}
    const escaped=terms.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));const re=new RegExp('('+escaped.join('|')+')','gi');
    let last=0;for(const match of text.matchAll(re)){span.append(document.createTextNode(text.slice(last,match.index)),element('mark','',match[0]));last=match.index+match[0].length;}span.append(document.createTextNode(text.slice(last)));return span;
  }
  function resultButton(e,query) {
    const b=element('button','search-result');b.type='button';b.dataset.entry=e.id;b.append(element('strong','',e.title));const hit=excerpt(e,query);
    if(hit){b.append(element('span','fg-small',hit.label),highlighted(hit.text,query));}else b.append(element('span','fg-small',e.summary));
    b.addEventListener('click',()=>{if(query)state.detail='full';openEntry(e.id,true);});return b;
  }
  function search(resetPage = true) {
    if (resetPage) state.page = 0;
    const rawQuery = $('search').value.trim();
    state.results = state.entries.filter(e => ($('reg').value === 'all' || regType(e) === $('reg').value) && (!$('group').value || e.group === $('group').value) && (!$('savedOnly').checked || state.saved.has(e.id)) && queryMatches(e, rawQuery));
    state.results.sort((a,b) => {if(!rawQuery)return 0;return rankScore(b, rawQuery)-rankScore(a, rawQuery);});
    state.page = Math.max(0, Math.min(state.page, Math.ceil(state.results.length/PAGE_SIZE)-1)); renderList();
  }
  function renderList() {
    $('resultCount').textContent = state.results.length.toLocaleString() + ' matching sections';
    const nav = $('sectionList'); nav.replaceChildren();
    const list = state.results.slice(state.page*PAGE_SIZE,(state.page+1)*PAGE_SIZE);
    if (!list.length) nav.append(element('p', 'fg-small', $('savedOnly').checked ? 'No saved sections match. Save a section or clear the filters.' : 'No matches. Try a topic or clear the filters.'));
    list.forEach(e => {const b = element('button'); b.type = 'button'; b.dataset.entry = e.id; b.setAttribute('aria-current',String(e.id === state.entry?.id));
      const citation = sectionNumber(e); b.append(element('span','',citation ? regType(e).toUpperCase() + ' ' + citation : e.title), element('span','fg-small',citation ? e.title.split(' — ').slice(1).join(' — ') || e.title : e.group));
      const query=$('search').value.trim();if(query){const hit=excerpt(e,query);if(hit){b.append(element('span','fg-small',hit.label),highlighted(hit.text,query));}}b.addEventListener('click',()=>{if(query)state.detail='full';openEntry(e.id,true);});nav.append(b);
    });
    const pages = Math.max(1,Math.ceil(state.results.length/PAGE_SIZE)); $('pageCount').textContent = (state.page+1) + ' / ' + pages;
    const query=$('search').value.trim();$('searchResults').replaceChildren();$('searchScope').textContent=state.results.length+' sections match across stored titles, summaries, and source text. Filters: '+$('reg').selectedOptions[0].textContent+($('group').value?' · '+$('group').value:'');if(query){renumbersFor(query).forEach(r=>{const note=element('p','renumber-note',r.note);if(r.toId&&state.byId.has(r.toId)){const b=element('button','','Open '+r.toLabel);b.type='button';b.addEventListener('click',()=>{state.detail='overview';openEntry(r.toId,true);});note.append(document.createTextNode(' '),b);}$('searchResults').append(note);});list.forEach(e=>$('searchResults').append(resultButton(e,query)));const parts=queryParts(query);const matchesParts=text=>parts.every(t=>text.toLowerCase().replace(/\s+/g,' ').includes(t));for(const note of state.meta.updates||[]){const text=[note.title,note.summary,...note.details||[]].join(' ');if(matchesParts(text)){const b=element('button','search-result');b.append(element('strong','','Update: '+note.title),highlighted(note.summary,query));b.addEventListener('click',()=>showPage('updates'));$('searchResults').append(b);}}for(const r of RESOURCES){if(matchesParts(r.label+' '+r.url)){const a=link(r.label,r.url);if(a)$('searchResults').append(a);}}if(!$('searchResults').children.length)$('searchResults').append(element('p','','No matching text. Try fewer words or clear filters.'));}
    $('prev').disabled = state.page === 0; $('next').disabled = state.page+1 >= pages;
  }
  function openEntry(id, focus = false) {
    const entry = state.byId.get(id); if (!entry) return;
    state.entry = entry; showPage('compare');
    history.replaceState(null,'','#' + encodeURIComponent(id)); renderEntry(); renderList();
    if (focus) { $('workspace').focus({preventScroll:true}); $('workspace').scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}); }
  }
  function overviewRows(e) {
    // Editorial bullets describe the same section; compare them in their stored order.
    // This is distinct from paragraph-level legal-text alignment.
    const legacy=e.legacy||[], revised=e.rfo||[];
    return Array.from({length:Math.max(legacy.length,revised.length)},(_,i)=>({
      kind:legacy[i]&&revised[i]?'matched':legacy[i]?'legacy-only':'rfo-only',
      legacy:legacy[i]?{label:'',text:clean(legacy[i].t)}:null,
      rfo:revised[i]?{label:'',text:clean(revised[i].t)}:null
    }));
  }
  function mappedRows(e,legacy,revised) {
    if(!e.paragraphMappings)return alignByLabel(legacy,revised);
    const usedLegacy=new Set(),usedRevised=new Set(),rows=[];
    const combine=(paragraphs,labels,used)=>{const found=paragraphs.filter(p=>labels.includes(p.label)&&!used.has(p));found.forEach(p=>used.add(p));return found.length?{label:found.map(p=>p.label).join(' + '),text:found.map(p=>p.text).join('\n\n')}:null;};
    for(const mapping of e.paragraphMappings){const l=combine(legacy,mapping.legacyLabels,usedLegacy),r=combine(revised,mapping.revisedLabels,usedRevised);if(l||r)rows.push({kind:l&&r?'mapped':l?'legacy-only':'rfo-only',legacy:l,rfo:r});}
    // Keep unreviewed preambles/unpaired source paragraphs without guessing matches.
    legacy.filter(p=>!usedLegacy.has(p)).forEach(p=>rows.push({kind:'legacy-only',legacy:p,rfo:null}));
    revised.filter(p=>!usedRevised.has(p)).forEach(p=>rows.push({kind:'rfo-only',legacy:null,rfo:p}));
    return rows;
  }
  function comparisonRows(e) {
    if (state.detail === 'full' && !e.summaryOnly && validText(e.legacyText) && validText(e.rfoText)) return mappedRows(e,parseFarSubparas(clean(e.legacyText)),parseFarSubparas(clean(e.rfoText)));
    return overviewRows(e);
  }
  // Exact original text is preserved on each side, including capitalization.
  // Long blocks use a bounded whole-block diff rather than an unbounded LCS.
  function fillText(p, row, side, ops, isChanged) {
    const own = side === 'legacy' ? row.legacy : row.rfo;
    if (!own) {p.className = 'no-match';p.textContent = 'No directly aligned counterpart. Text may be new, renumbered, or consolidated; verify the source.';return;}
    if (!$('highlight').checked || !isChanged) {p.textContent = own.text; return;}
    if (!ops) {p.className='fg-highlight'+(side==='rfo'?' after':'');p.textContent=own.text; return;}
    for (const op of ops) {
      if (op.type === 'eq') p.append(document.createTextNode(side==='legacy'?op.legacyText:op.text));
      else if ((side==='legacy'&&op.type==='rem')||(side==='rfo'&&op.type==='add')) p.append(element(side==='legacy'?'del':'ins','',op.text));
    }
  }
  function paragraphCite(e, side, label) {
    const kind = regType(e);
    const name = kind === 'dfars' ? 'DFARS' : kind === 'afars' ? 'AFARS' : kind === 'cas' ? 'CAS' : 'FAR';
    const number = side === 'legacy' ? (e.legacyCitation || sectionNumber(e)) : (e.revisedCitation || e.legacyCitation || sectionNumber(e));
    if (!number && !label) return '';
    return (number ? name + ' ' + number : name) + (label || '');
  }
  function appendBlocks(cell, blocks, otherBlocks, side, highlight) {
    const queue = new Map();
    (otherBlocks || []).forEach(block => {
      const key = block.depth + ':' + block.label;
      if (!queue.has(key)) queue.set(key, []);
      queue.get(key).push(block);
    });
    blocks.forEach(block => {
      const row = element('div', 'reg-block');
      if (block.depth) row.style.marginLeft = Math.min(block.depth, 6) * 16 + 'px';
      if (block.label){row.append(element('span', 'para-label', block.label));const cite=paragraphCite(state.entry, side, block.label);if(cite)row.append(copyCiteButton(cite));}
      const p = element('p');
      const other = queue.get(block.depth + ':' + block.label)?.shift();
      if (highlight && other && other.text !== block.text) {
        const legacyText = side === 'legacy' ? block.text : other.text;
        const revisedText = side === 'rfo' ? block.text : other.text;
        const ops = diffTokens(diffTokenize(legacyText), diffTokenize(revisedText));
        for (const op of ops) {
          if (op.type === 'eq') p.append(document.createTextNode(side === 'legacy' ? op.legacyText : op.text));
          else if ((side === 'legacy' && op.type === 'rem') || (side === 'rfo' && op.type === 'add')) p.append(element(side === 'legacy' ? 'del' : 'ins', '', op.text));
        }
      } else if (highlight && block.text && (!other || other.text !== block.text)) {
        p.className = 'fg-highlight' + (side === 'rfo' ? ' after' : '');
        p.textContent = block.text;
      } else p.textContent = block.text;
      row.append(p);
      cell.append(row);
    });
  }
  function renderEntry() {
    const e = state.entry; if (!e) return;
    const reg = regType(e), labels = [...LABELS[reg]]; if(e.legacyCitation)labels[0]+=' '+e.legacyCitation; if(e.revisedCitation)labels[1]+=' '+e.revisedCitation; const versions = e.sourceEditions || state.meta.versions?.[reg] || {};
    $('breadcrumb').textContent = e.group; $('entryTitle').textContent = e.title; $('entrySubtitle').textContent = e.summaryOnly ? 'Source notice · summary comparison' : labels[0] + ' → ' + labels[1];
    $('summaryText').textContent = e.summary || 'Compare the source text below.';
    $('save').disabled=false;$('save').setAttribute('aria-pressed',String(state.saved.has(e.id)));$('save').textContent=state.saved.has(e.id)?'Saved':'Save';$('share').disabled=false;$('print').disabled=false;
    all('[data-detail]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.detail===state.detail)));all('[data-layout]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.layout===state.layout)));
    const comparison=$('comparison'); comparison.replaceChildren();comparison.classList.toggle('fg-reading',state.layout==='reading');
    const heads=element('div','fg-columnheads'); labels.forEach((name,i)=>{const head=element('div','fg-columnhead'+(i?' fg-rfo-heading':''));head.append(element('strong','',name),element('div','fg-small',i ? versions.revised || (e.effectiveDate?'Effective '+e.effectiveDate:'See official source') : versions.legacy || 'Historical baseline'));heads.append(head);});comparison.append(heads);
    const unavailable = e.revisedStatus === 'unavailable' && state.detail === 'full' && validText(e.legacyText);
    const fullRows=unavailable ? [] : comparisonRows(e);
    const overviewFallback=!unavailable && state.detail==='full' && fullRows.length>0 && !fullRows.some(row=>row.legacy&&row.rfo);
    const rows=overviewFallback ? overviewRows(e) : fullRows; let visible=0,changed=0;
    const unaligned = {legacy:[], rfo:[]};
    if(e.comparisonNote)comparison.append(element('div','mapping-note',e.comparisonNote));
    if(e.id==='far-2-101-thresholds' && state.detail==='full' && !overviewFallback){const lead=element('div','threshold-values');lead.append(element('h2','','Values stated in both opened texts'));overviewRows(e).forEach(row=>{if(!row.legacy||!row.rfo)return;const pair=element('div','fg-row');['legacy','rfo'].forEach((side,index)=>{const cell=element('div','fg-cell');cell.append(element('div','fg-readinglabel',labels[index]),element('p','',row[side].text));pair.append(cell);});lead.append(pair);});comparison.append(lead);}
    if (unavailable) {
      const pair=element('div','fg-row');
      const left=element('div','fg-cell');
      left.append(element('div','fg-readinglabel',labels[0]));
      const cite=paragraphCite(e,'legacy','');
      if (cite){left.append(element('div','para-cite',cite));left.append(copyCiteButton(cite));}
      appendBlocks(left, regulatoryBlocks(clean(e.legacyText)), [], 'legacy', false);
      const right=element('div','fg-cell');
      right.append(element('div','fg-readinglabel',labels[1]));
      right.append(element('div','unavailable-note', e.rfoText));
      pair.append(left, right);
      comparison.append(pair);
      visible = 1;
    }
    rows.forEach(row=>{const isChanged=row.kind!=='matched'||row.legacy.text!==row.rfo.text||row.legacy.label!==row.rfo.label;if (isChanged) changed++;
      if (!row.legacy || !row.rfo) {if(row.legacy)unaligned.legacy.push(row.legacy);if(row.rfo)unaligned.rfo.push(row.rfo);return;}
      if ($('changesOnly').checked&&!isChanged) return;visible++;
      const pair=element('div','fg-row');
      ['legacy','rfo'].forEach((side,index)=>{const own=row[side],other=row[side==='legacy'?'rfo':'legacy'];const cell=element('div','fg-cell');cell.append(element('div','fg-readinglabel',labels[index]));
        let status=!isChanged?'Unchanged':row.kind==='mapped'?'Reviewed topic mapping':row.kind==='relocated'?'Likely renumbered · verify':row.kind==='matched'?'Changed':own?'Unmatched source text':'No aligned counterpart';
        const head=element('div','para-head');
        const cite=paragraphCite(e, side, own?.label || '');
        if (cite){head.append(element('span','para-cite', cite));head.append(copyCiteButton(cite));}
        head.append(element('span','fg-status change-tag'+(isChanged?(index?' after':' before'):''), status));
        if ((row.kind==='relocated'||row.kind==='mapped') && other?.label) head.append(element('span','para-cite','counterpart '+other.label));
        cell.append(head);
        appendBlocks(cell, regulatoryBlocks(own.text), other ? regulatoryBlocks(other.text) : [], side, isChanged && $('highlight').checked);
        pair.append(cell);
      });comparison.append(pair);
    });
    if(overviewFallback)fullRows.forEach(row=>{if(row.legacy)unaligned.legacy.push(row.legacy);if(row.rfo)unaligned.rfo.push(row.rfo);});
    const unmatched=unaligned.legacy.length+unaligned.rfo.length;
    if(unmatched){
      comparison.append(element('p','alignment-note','Some paragraphs could not be paired reliably. They are preserved below; this does not establish that a requirement was added or removed.'));
      const groups=element('div','unaligned-groups');
      ['legacy','rfo'].forEach((side,index)=>{if(!unaligned[side].length)return;const detail=element('details','unaligned-group');detail.append(element('summary','',labels[index]+': '+unaligned[side].length+' paragraphs not aligned'));
        unaligned[side].forEach(para=>{const block=element('div','unaligned-paragraph');const cite=paragraphCite(e, side, para.label);if(cite)block.append(element('span','para-cite',cite));appendBlocks(block, regulatoryBlocks(para.text), [], side, false);detail.append(block);});groups.append(detail);});comparison.append(groups);
    }
    if (!visible && !overviewFallback) comparison.append(element('p','alignment-note',unmatched?'No paired paragraphs in this view. Expand the source groups to read the preserved text.':'No changed rows in this view. Turn off “Changes only” to see all text.'));
    $('rowCount').textContent = unavailable ? 'Codified text shown · RFO class-deviation text not yet available' : visible+' paired rows shown · '+unmatched+' paragraphs in source groups';
    const fullLoaded=state.detail==='full'&&!e.summaryOnly&&validText(e.legacyText)&&validText(e.rfoText)&&!unavailable;
    $('contentNote').textContent=unavailable?'Codified text is shown. RFO class-deviation text for this section is not yet available.':overviewFallback?'Full text did not produce paired paragraphs, so the overview is shown. Stored paragraphs remain in the collapsed groups below.':fullLoaded?'Full stored source text · alignment is a reading aid, not a legal determination.':state.detail==='full'?'Full source text is not loaded for this entry. Showing its editorial summary.':'Editorial overview · not regulatory quotations.';
    if(overviewFallback)all('[data-detail]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.detail==='overview')));
    $('procedures').hidden=!e.supplementalText?.text;$('procedureTitle').textContent=e.supplementalText?.label || 'Supplementary procedure';$('procedureText').textContent=e.supplementalText?.text || '';
    renderSources(e,reg);renderRelated(e);announce(e.title+' selected.');
  }
  function renderSources(e,reg) {
    const body=$('sourceBody');body.replaceChildren();
    if(e.comparisonNote) body.append(element('p','',e.comparisonNote));
    if(e.sourceNote) body.append(element('p','',e.sourceNote));
    if(e.effectiveDate) body.append(element('p','','Entry effective date: '+e.effectiveDate));
    if(reg==='far'){const part=e.group.match(/^Part (\d+)/)?.[1];const dates=state.meta.partDates?.[part];if(dates)body.append(element('p','','Part source issued '+dates.issued+(dates.updated?'; updated '+dates.updated:'')));
      body.append(element('p','','RFO model deviations require applicable agency implementation. Project update dates do not establish blanket regulatory effective dates.'));
    }
    (e.sources||[]).forEach((s,i)=>body.append(element('p','',(i===0?'Legacy / baseline: ':i===1?'Revised source: ':'Source: ')+s)));
    $('entrySources').replaceChildren();sectionLinks(e,reg).forEach(s=>{const a=link(s.label,s.url);if(a)body.append(a);const visible=link(s.label,s.url);if(visible)$('entrySources').append(visible);});
    if(state.meta.currencyNote)body.append(element('p','',state.meta.currencyNote));
  }
  const RESOURCES=[
    {label:'DARS — Defense Acquisition Regulations System',url:'https://www.acq.osd.mil/dpap/dars/index.html'},
    {label:'DARS — current DFARS and PGI',url:'https://www.acq.osd.mil/dpap/dars/dfarspgi/current/index.html'},
    {label:'DARS — current class deviations',url:'https://www.acq.osd.mil/dpap/dars/class_deviations.html'},
    {label:'DARS — DFARS RFO class deviations',url:'https://www.acq.osd.mil/dpap/dars/dfars_far_overhaul_class_deviations.html'},
    {label:'Acquisition.gov — FAR',url:'https://www.acquisition.gov/browse/index/far'},
    {label:'Acquisition.gov — FAR overhaul',url:'https://www.acquisition.gov/far-overhaul'},
    {label:'Army — AFARS and PGI',url:'https://www.army.mil/armycontracting'},
    {label:'Acquisition.gov — DFARS publication index',url:'https://www.acquisition.gov/dfars'},
    {label:'Acquisition.gov — DFARS PGI publication index',url:'https://www.acquisition.gov/dfarspgi'},
    {label:'FAR Companion v3.0 — non-regulatory advisory guidance (October 30, 2026)',url:'https://www.acquisition.gov/sites/default/files/page_file_uploads/far-companion.pdf'}
  ];
  function sectionLinks(e,reg) {
    const links=[...e.deepLinks||[]],number=e.legacyCitation||sectionNumber(e);
    if(number&&reg==='far')links.push({label:'Codified FAR '+number,url:'https://www.acquisition.gov/far/'+number});
    if(number&&reg==='dfars')links.push({label:'Acquisition.gov DFARS '+number,url:'https://www.acquisition.gov/dfars/'+number},RESOURCES[1],RESOURCES[2],RESOURCES[3]);
    if(number&&reg==='far'){const part=Number((e.revisedCitation||sectionNumber(e)).split('.')[0]);links.push({label:'RFO model deviation — Part '+part,url:'https://www.acquisition.gov/far-overhaul/far-part-deviation-guide/far-overhaul-part-'+part},RESOURCES[3]);}
    if(reg==='afars')links.push(RESOURCES[6]);
    const seen=new Set();return links.filter(x=>{if(seen.has(x.url))return false;seen.add(x.url);return true;});
  }
  function renderRelated(e) {
    $('related').replaceChildren();const number=sectionNumber(e);if(!number)return;
    const partOf = x => {const p=sectionNumber(x)?.split('.')[0] || '';return regType(x)==='afars'?p.replace(/^51/,''):regType(x)==='dfars'?p.replace(/^2/,''):p;}; const stem=partOf(e);
    const related=state.entries.filter(x=>x.id!==e.id&&regType(x)!==regType(e)&&sectionNumber(x)&&partOf(x)===stem).slice(0,5);
    if(related.length){$('related').append(element('span','fg-small','Related part topics:'));related.forEach(x=>{const b=element('button','',x.title);b.type='button';b.addEventListener('click',()=>openEntry(x.id,true));$('related').append(b);});}
  }
  function updateStamp(note) {
    const raw = note.date || note.effectiveDate || note.sourceDate || '';
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  function renderUpdates() {
    $('releaseNotes').replaceChildren();$('updatesDate').textContent='Stored text review: '+(state.meta.lastUpdated||'See source notes')+(state.meta.resourceReview?' · Resource check: '+state.meta.resourceReview.checkedOn+' ('+state.meta.resourceReview.status+')':'');
    const notes = [{id:'interface-2026-10-09',date:'2026-10-09',status:'project',title:'October 9 — Search, guide, and official resources',summary:'Search now shows highlighted matches from stored text across FORGE. Added a first-use guide, clearer light/dark controls, DARS resources, section source links, and the no-token Ask FORGE database finder. Biweekly resource review scheduled; no regulatory text was revalidated in this interface release.'},...(state.meta.updates||[])].sort((a,b)=>updateStamp(b)-updateStamp(a)||String(b.date||'').localeCompare(String(a.date||'')));
    for (const note of notes) {
      const article=element('article','fg-update'); article.dataset.date=note.date||note.effectiveDate||note.sourceDate||''; const meta=element('div','fg-update-meta');meta.append(element('span','fg-state '+(note.status==='proposed'?'fg-proposed':note.status==='effective'?'fg-effective':''),note.status==='proposed'?'Proposed — not final':note.status==='effective'?'Effective source':note.status==='model-deviation'?'Model deviation — agency adoption required':note.status==='review-partial'?'Partial source review':note.status==='guidance'?'Non-regulatory guidance':'Project update'),element('span','',note.effectiveDate?'Effective '+note.effectiveDate:note.sourceDate?'Source '+note.sourceDate:note.date||''));
      article.append(meta,element('h2','',note.title),element('p','',note.summary));
      if(note.details?.length){const d=element('details');d.append(element('summary','','Details'));const list=element('ul');note.details.forEach(text=>list.append(element('li','',text)));d.append(list);article.append(d);}
      const links=element('div','update-links');(note.links||[]).forEach(s=>{const a=link(s.label,s.url);if(a)links.append(a);});article.append(links);
      (note.entryIds||[]).forEach(id=>{if(state.byId.has(id)){const b=element('button','','Compare '+state.byId.get(id).title);b.type='button';b.addEventListener('click',()=>openEntry(id,true));article.append(b);}});$('releaseNotes').append(article);
    }
  }
  async function load() {
    $('loadError').hidden=true;document.querySelector('[data-screen=compare]').setAttribute('aria-busy','true');
    try {
      async function fetchFirst(urls){let last;for(const url of urls){try{const response=await fetch(url,{cache:'no-cache'});if(response.ok)return response;last=response;}catch{last=null;}}return last||{ok:false};}
      const inAlternate=location.pathname.replace(/index\.html$/,'').endsWith('/alternate/');
      const dataUrl=name=>inAlternate?['../'+name,'./'+name]:['./'+name,'../'+name];
      const responses=await Promise.all([fetchFirst(dataUrl('kb.json')),fetchFirst(dataUrl('updates.json')),fetchFirst(dataUrl('mappings.json'))]);
      if(responses.some(r=>!r.ok))throw new Error('Knowledge-base request failed. Check your connection and retry.');
      const [base,updates,mappings]=await Promise.all(responses.map(r=>r.json()));
      if(!Array.isArray(base.entries)||!Array.isArray(updates.entries)||!updates.meta)throw new Error('Invalid knowledge-base format.');
      const map=new Map(base.entries.map(e=>[e.id,e]));updates.entries.forEach(e=>map.set(e.id,e));for(const [id,patch] of Object.entries(mappings.entries||{})){if(map.has(id))map.set(id,{...map.get(id),...patch});}state.entries=[...map.values()];state.byId=map;state.meta={...updates.meta,resourceReview:mappings.resourceReview,updates:[...(mappings.updates||[]),...(updates.meta.updates||[]).filter(note=>!(mappings.updates||[]).some(override=>override.id===note.id))]};
      state.entries.forEach(e=>{e.summary=e.summary||'';e.searchText=[...searchFields(e).map(x=>x.text),e.group,...e.keywords||[]].filter(Boolean).join(' ').toLowerCase();});
      $('dataStatus').textContent=state.entries.length.toLocaleString()+' sections · reviewed '+state.meta.lastUpdated;
      buildGroups();search();renderUpdates();
      let id;try{id=decodeURIComponent(location.hash.slice(1));}catch{id='';}
      openEntry(state.byId.has(id)?id:state.entries[0].id);
      document.querySelector('[data-screen=compare]').setAttribute('aria-busy','false');
    } catch(error) {$('loadError').hidden=false;$('errorText').textContent=error.message;all('[data-screen]').forEach(e=>e.hidden=true);$('resultCount').textContent='Data unavailable';announce('Unable to load knowledge base.');}
  }
  try {const stored=JSON.parse(localStorage.getItem('forge-alt-saved')||'[]');if(Array.isArray(stored))state.saved=new Set(stored.filter(x=>typeof x==='string'));const theme=localStorage.getItem('forge-alt-theme');if(['light','dark'].includes(theme))document.documentElement.dataset.theme=theme;} catch { /* Storage is optional. */ }
  all('[data-page]').forEach(b=>b.addEventListener('click',()=>{if($('search').value.trim())search(false);showPage(b.dataset.page==='compare'&&$('search').value.trim()?'search':b.dataset.page);}));
  all('[data-detail]').forEach(b=>b.addEventListener('click',()=>{state.detail=b.dataset.detail;renderEntry();}));all('[data-layout]').forEach(b=>b.addEventListener('click',()=>{state.layout=b.dataset.layout;renderEntry();}));
  ['changesOnly','highlight'].forEach(id=>$(id).addEventListener('change',renderEntry));
  let searchTimer;$('search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{$('reg').value='all';$('group').value='';$('savedOnly').checked=false;buildGroups();search();if($('search').value.trim())showPage('search');else showPage('compare');},120);});$('reg').addEventListener('change',()=>{$('group').value='';buildGroups();search();});$('group').addEventListener('change',()=>search());$('savedOnly').addEventListener('change',()=>search());
  $('clear').addEventListener('click',()=>{$('search').value='';$('reg').value='all';$('group').value='';$('savedOnly').checked=false;buildGroups();search();showPage('compare');});
  $('prev').addEventListener('click',()=>{state.page--;search(false);});$('next').addEventListener('click',()=>{state.page++;search(false);});
  $('save').addEventListener('click',()=>{if(!state.entry)return;const id=state.entry.id;state.saved.has(id)?state.saved.delete(id):state.saved.add(id);let persisted=true;try{localStorage.setItem('forge-alt-saved',JSON.stringify([...state.saved]));}catch{persisted=false;}renderEntry();search(false);announce((state.saved.has(id)?'Section saved':'Section removed from saved')+(persisted?' on this device.':' for this session only; device storage is unavailable.'));});
  $('share').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(location.href);announce('Section link copied.');}catch{announce('Copy is unavailable. Select and copy the address-bar link.');}});$('print').addEventListener('click',()=>window.print());
  $('theme').addEventListener('click',()=>{const dark=document.documentElement.dataset.theme==='dark'||(!document.documentElement.dataset.theme&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=dark?'light':'dark';try{localStorage.setItem('forge-alt-theme',document.documentElement.dataset.theme);}catch{}announce('Switched to '+document.documentElement.dataset.theme+' theme.');});
  $('retry').addEventListener('click',()=>{showPage('compare');load();});window.addEventListener('hashchange',()=>{try{openEntry(decodeURIComponent(location.hash.slice(1)));}catch{}});
  document.addEventListener('keydown',e=>{if(e.key==='/'&&!document.querySelector('dialog[open]')&&!/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)){e.preventDefault();$('search').focus();}});
  function syncTheme(){const dark=document.documentElement.dataset.theme==='dark'||(!document.documentElement.dataset.theme&&window.matchMedia('(prefers-color-scheme: dark)').matches);$('theme').textContent=dark?'☀ Switch to Light':'☾ Switch to Dark';$('theme').setAttribute('aria-label',$('theme').textContent);}
  $('theme').addEventListener('click',syncTheme);syncTheme();
  RESOURCES.forEach(r=>{const a=link(r.label,r.url);if(a)$('resourceLinks').append(a);});
  const guide=$('welcome');let guideFocus;
  function openGuide(){if(news.open||news.hasAttribute('open'))return;guideFocus=document.activeElement;if(guide.showModal)guide.showModal();else guide.setAttribute('open','');$('startGuide').focus();}
  function closeGuide(){if(!guide.open&&!guide.hasAttribute('open'))return;if(guide.close)guide.close();else guide.removeAttribute('open');try{localStorage.setItem('forge-alt-guide-v1','seen');}catch{}guideFocus?.focus();}
  $('help').addEventListener('click',openGuide);$('closeGuide').addEventListener('click',closeGuide);$('startGuide').addEventListener('click',closeGuide);guide.addEventListener('cancel',e=>{e.preventDefault();closeGuide();});
  const news=$('whatsNew');const WHATS_NEW_KEY='forge-whatsnew-2026-12';let newsFocus;
  function focusable(root){return [...root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(el=>!el.disabled);}
  function trapDialog(event){if(event.key!=='Tab')return;const items=focusable(event.currentTarget);if(!items.length)return;const first=items[0],last=items[items.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
  function openNews(){newsFocus=document.activeElement;if(news.showModal)news.showModal();else news.setAttribute('open','');$('closeWhatsNew').focus();}
  function closeNews(){if(!news.open&&!news.hasAttribute('open'))return;if(news.close)news.close();else news.removeAttribute('open');try{localStorage.setItem(WHATS_NEW_KEY,'seen');}catch{}const back=newsFocus;newsFocus=null;if(back&&back.focus)back.focus();}
  $('closeWhatsNew').addEventListener('click',closeNews);news.addEventListener('keydown',trapDialog);news.addEventListener('cancel',e=>{e.preventDefault();closeNews();});guide.addEventListener('keydown',trapDialog);
  let showNews=true;try{showNews=localStorage.getItem(WHATS_NEW_KEY)!=='seen';}catch{showNews=true;}
  if(showNews)openNews();
  function originalHref(){const path=location.pathname.replace(/index\.html$/,'');return path.endsWith('/alternate/')?'../original/':'original/';}
  const original=originalHref();if($('originalLink'))$('originalLink').href=original;if($('originalFallback'))$('originalFallback').href=original;
  function askOpen(open){$('askPanel').hidden=!open;$('askToggle').setAttribute('aria-expanded',String(open));(open?$('askInput'):$('askToggle')).focus();}
  $('askToggle').addEventListener('click',()=>askOpen($('askPanel').hidden));$('askClose').addEventListener('click',()=>askOpen(false));$('askPanel').addEventListener('keydown',e=>{if(e.key==='Escape')askOpen(false);});
  let agentEndpoint='',chat=[],chatBusy=false,agentBlocked=false;
  function scrollChat(){$('askBody').scrollTop=$('askBody').scrollHeight;}
  all('[data-ask-prompt]').forEach(b=>b.addEventListener('click',()=>{$('askInput').value=b.dataset.askPrompt;$('askInput').dispatchEvent(new Event('input'));$('askInput').focus();}));
  $('askInput').addEventListener('input',()=>{$('askInput').style.height='56px';$('askInput').style.height=Math.min(120,Math.max(56,$('askInput').scrollHeight))+'px';});
  $('askInput').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!chatBusy&&agentEndpoint)$('askForm').requestSubmit();}});
  async function connectAgent(){try{const r=await fetch('./agent-config.json',{cache:'no-cache'});if(!r.ok)throw new Error();const config=await r.json();if(!config.endpoint){$('askStatus').textContent='AI activation pending: the secure backend is not connected yet.';return;}const endpoint=new URL(config.endpoint);if(endpoint.protocol!=='https:')throw new Error();agentEndpoint=endpoint.href;$('askSend').disabled=false;$('askConnection').textContent='Connected';$('askConnection').dataset.state='connected';$('askStatus').textContent='Ask a question to get started. Answers include FORGE sources.';}catch{$('askStatus').textContent='AI service configuration is unavailable.';}}
  function chatMessage(role,text){$('askWelcome').hidden=true;const message=element('article','chat-message '+role);message.append(element('strong','',role==='user'?'You':'Ask FORGE'),element('p','',text));$('askResults').append(message);message.scrollIntoView({block:'nearest'});return message;}
  $('askReset').addEventListener('click',()=>{if(chatBusy)return;chat=[];$('askResults').replaceChildren();$('askWelcome').hidden=false;$('askInput').value='';$('askInput').style.height='56px';$('askInput').focus();});
  $('askForm').addEventListener('submit',async e=>{e.preventDefault();const question=$('askInput').value.trim();if(!agentEndpoint||chatBusy||agentBlocked||!question)return;chatBusy=true;$('askTyping').hidden=false;$('askConnection').textContent='Reading sources';$('askSend').disabled=true;$('askReset').disabled=true;chatMessage('user',question);$('askInput').value='';$('askInput').style.height='56px';scrollChat();$('askStatus').textContent='Reviewing FORGE sources and preparing an answer…';
    const messages=[...chat,{role:'user',content:question}].slice(-9);const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),120000);
    try{const r=await fetch(agentEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages,sectionId:state.entry?.id}),signal:controller.signal});const result=await r.json();if(!r.ok){const error=new Error(result.error||'AI service unavailable.');error.code=result.code;throw error;}if(typeof result.answer!=='string'||!Array.isArray(result.sources))throw new Error('Invalid AI response.');const message=chatMessage('assistant',result.answer);const sources=element('div','chat-sources');if(result.sources.length)sources.append(element('span','','Sources for this answer'));for(const source of result.sources){if(typeof source.id!=='string'||!state.byId.has(source.id))continue;const b=element('button','',state.byId.get(source.id).title);b.type='button';b.addEventListener('click',()=>{state.detail='full';openEntry(source.id,true);});sources.append(b);}message.append(sources);$('askConnection').textContent='Connected';chat=[...messages,{role:'assistant',content:result.answer.slice(0,3000)}].slice(-8);$('askStatus').textContent='Answer based on stored FORGE sources · review '+(result.reviewed||'date unavailable')+'. Verify official applicability.';
     }catch(error){const message=chatMessage('assistant',error.name==='AbortError'?'That took a little too long. Please try again.':error.message);message.classList.add('error');
      agentBlocked=['AI_CREDITS','AI_QUOTA','AI_AUTH','AI_ACCESS','AI_REQUEST_REJECTED'].includes(error.code);
      const retry=element('button','chat-retry',agentBlocked?'Browse FORGE sections':'Try again');retry.type='button';retry.addEventListener('click',()=>{if(chatBusy)return;if(agentBlocked){askOpen(false);$('search').focus();return;}$('askInput').value=question;$('askForm').requestSubmit();});message.append(retry);
      $('askConnection').textContent=agentBlocked?'AI replies paused':error.code==='AI_BUSY'?'Try again shortly':'Service needs attention';$('askConnection').dataset.state=agentBlocked?'paused':error.code==='AI_BUSY'?'busy':'error';
      $('askStatus').textContent=agentBlocked?'AI replies need the site owner’s attention. Search and comparison still work. Refresh after the account is updated.':error.code==='AI_BUSY'?'The AI service is busy. Your question is saved above; retry shortly.':'No answer completed. Check the message above before retrying.';
    }finally{clearTimeout(timer);$('askTyping').hidden=true;chatBusy=false;scrollChat();$('askSend').disabled=agentBlocked;$('askReset').disabled=false;$('askInput').focus();}
  });
  connectAgent();
  load();if('serviceWorker'  in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
