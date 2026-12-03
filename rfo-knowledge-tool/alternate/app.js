'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const all = sel => [...document.querySelectorAll(sel)];
  const state = {entries: [], byId: new Map(), meta: {}, entry: null, detail: 'overview', layout: 'aligned', page: 0, results: [], saved: new Set()};
  const PAGE_SIZE = 20;
  const LABELS = {far: ['Legacy FAR', 'RFO model deviation'], dfars: ['Codified DFARS', 'RFO DFARS class deviation'], afars: ['Legacy AFARS', 'Revised AFARS / PGI'], cas: ['Historical CAS baseline', 'CAS final rule notice']};
  const renumbersFor = raw => ForgeSearch.renumbersFor(raw);
  const queryParts = raw => ForgeSearch.queryParts(raw);
  const excerpt = (entry, query) => ForgeSearch.excerpt(entry, query);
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
    const allowed = state.entries.filter(e => ($('reg').value === 'all' || regType(e) === $('reg').value) && (!$('group').value || e.group === $('group').value) && (!$('savedOnly').checked || state.saved.has(e.id)));
    if (!rawQuery) state.results = allowed;
    else {
      const allow = new Set(allowed.map(e => e.id));
      state.results = ForgeSearch.searchEntries(state.entries, rawQuery).filter(e => allow.has(e.id));
    }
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
    const legacyStored = state.detail === 'full' && !e.summaryOnly && validText(e.legacyText);
    const revisedStored = state.detail === 'full' && !e.summaryOnly && validText(e.rfoText);
    const partialFull = !unavailable && legacyStored !== revisedStored;
    const fullRows=unavailable || partialFull ? [] : comparisonRows(e);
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
    if (partialFull) {
      const pair=element('div','fg-row');
      ['legacy','rfo'].forEach((side,index)=>{
        const stored=side==='legacy'?legacyStored:revisedStored;
        const cell=element('div','fg-cell');
        cell.append(element('div','fg-readinglabel',labels[index]));
        if (stored) {
          const cite=paragraphCite(e,side,'');
          if (cite){cell.append(element('div','para-cite',cite));cell.append(copyCiteButton(cite));}
          appendBlocks(cell, regulatoryBlocks(clean(side==='legacy'?e.legacyText:e.rfoText)), [], side, false);
        } else (e[side]||[]).forEach(item=>cell.append(element('p','',clean(item.t))));
        pair.append(cell);
      });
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
    $('rowCount').textContent = unavailable ? 'Codified text shown · RFO class-deviation text not yet available' : partialFull ? 'Stored source text shown · the other side is not in this knowledge base' : visible+' paired rows shown · '+unmatched+' paragraphs in source groups';
    const fullLoaded=state.detail==='full'&&!e.summaryOnly&&validText(e.legacyText)&&validText(e.rfoText)&&!unavailable;
    const partialNote=partialFull?(revisedStored?'Stored RFO source text is shown. Full legacy source text is not in this knowledge base.':'Stored legacy source text is shown. Full revised source text is not in this knowledge base.'):'';
    $('contentNote').textContent=unavailable?'Codified text is shown. RFO class-deviation text for this section is not yet available.':partialFull?partialNote:overviewFallback?'Full text did not produce paired paragraphs, so the overview is shown. Stored paragraphs remain in the collapsed groups below.':fullLoaded?'Full stored source text · alignment is a reading aid, not a legal determination.':state.detail==='full'?'Full source text is not loaded for this entry. Showing its editorial summary.':'Editorial overview · not regulatory quotations.';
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
      ForgeSearch.prepareEntries(state.entries);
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
  let searchTimer;$('search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if($('search').value.trim()){$('reg').value='all';$('group').value='';$('savedOnly').checked=false;}buildGroups();search();if($('search').value.trim())showPage('search');else showPage('compare');},120);});$('reg').addEventListener('change',()=>{$('group').value='';buildGroups();search();});$('group').addEventListener('change',()=>search());$('savedOnly').addEventListener('change',()=>search());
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
  function askOpen(open){$('askPanel').hidden=!open;$('askToggle').setAttribute('aria-expanded',String(open));(open?$('askInput'):$('askToggle')).focus();}
  $('askToggle').addEventListener('click',()=>askOpen($('askPanel').hidden));$('askClose').addEventListener('click',()=>askOpen(false));$('askPanel').addEventListener('keydown',e=>{if(e.key==='Escape')askOpen(false);});
  let chatBusy = false;
  const DISCLAIMER = ForgeSearch.DISCLAIMER;
  function scrollChat(block){const latest=$('askResults').lastElementChild;if(latest)latest.scrollIntoView({block:block||'start',inline:'nearest'});else $('askBody').scrollTop=$('askBody').scrollHeight;}
  all('[data-ask-prompt]').forEach(b=>b.addEventListener('click',()=>{$('askInput').value=b.dataset.askPrompt;$('askInput').dispatchEvent(new Event('input'));$('askInput').focus();}));
  $('askInput').addEventListener('input',()=>{$('askInput').style.height='56px';$('askInput').style.height=Math.min(120,Math.max(56,$('askInput').scrollHeight))+'px';});
  $('askInput').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!chatBusy)$('askForm').requestSubmit();}});
  function chatMessage(role){$('askWelcome').hidden=true;const message=element('article','chat-message '+role);message.tabIndex=-1;message.append(element('strong','',role==='user'?'You':'Ask FORGE'));$('askResults').append(message);return message;}
  function renderPassages(message, result){
    if(!result.passages.length){message.append(element('p','', 'No stored passage matched that question. Try a section number or fewer words.'));return;}
    const list=element('div','chat-sources');
    list.append(element('span','','Quoted passages'));
    for(const passage of result.passages){
      const card=element('blockquote','passage');
      card.append(element('p','passage-cite',passage.citation));
      card.append(element('p','passage-text',passage.text));
      if(passage.versionNote)card.append(element('p','passage-version',passage.versionNote));
      const actions=element('div','passage-actions');
      const open=element('button','','Open in reader');open.type='button';open.addEventListener('click',()=>{state.detail='full';openEntry(passage.entryId,true);});
      actions.append(open, copyCiteButton(passage.citation));
      card.append(actions);
      list.append(card);
    }
    message.append(list);
  }
  $('askReset').addEventListener('click',()=>{if(chatBusy)return;$('askResults').replaceChildren();$('askWelcome').hidden=false;$('askInput').value='';$('askInput').style.height='56px';$('askInput').focus();});
  function paint(){return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}
  $('summaryToggle').addEventListener('change',async()=>{
    const on=$('summaryToggle').checked;
    $('summaryToggle').setAttribute('aria-checked',String(on));
    if(!on){ForgeSummary.cancel();$('summaryProgress').hidden=true;return;}
    $('summaryProgress').hidden=false;
    $('summaryProgress').textContent=ForgeSummary.sizeNotice();
    await paint();
    try{
      await ForgeSummary.load(report=>{$('summaryProgress').textContent=report.text;});
      if($('summaryToggle').checked)$('summaryProgress').textContent='On-device summary is ready. It uses only the passages quoted for your question.';
    }catch(error){
      $('summaryToggle').checked=false;$('summaryToggle').setAttribute('aria-checked','false');
      $('summaryProgress').textContent='The model did not load. Quoted answers still work. '+(error&&error.message?error.message:'');
    }
  });
  async function setupSummary(){
    $('askSend').disabled=false;
    $('askConnection').textContent='Quoted answers';
    $('askConnection').dataset.state='connected';
    $('askStatus').textContent=DISCLAIMER;
    let config={};
    try{const response=await fetch('./agent-config.json',{cache:'no-cache'});if(response.ok)config=await response.json();}catch{config={};}
    if(config.summaryModel)ForgeSummary.configure(config.summaryModel);
    const support=await ForgeSummary.detect();
    $('summaryToggle').disabled=!support.ok;
    $('summaryToggle').setAttribute('aria-disabled',String(!support.ok));
    $('summarySupport').textContent=support.ok?ForgeSummary.sizeNotice():support.reason;
  }
  $('askForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const question=$('askInput').value.trim();
    if(chatBusy||!question)return;
    chatBusy=true;$('askTyping').hidden=false;$('askSend').disabled=true;$('askReset').disabled=true;
    const you=chatMessage('user');you.append(element('p','',question));
    $('askInput').value='';$('askInput').style.height='56px';scrollChat();
    $('askStatus').textContent='Quoting stored FORGE text…';
    try{
      if(!state.entries.length)throw new Error('The knowledge base is still loading.');
      const result=ForgeSearch.extractiveAnswer(state.entries, question);
      const message=chatMessage('assistant');
      message.append(element('p','answer-note',result.disclaimer));
      let summaryBox=null;
      if($('summaryToggle').checked && !$('summaryToggle').disabled){
        summaryBox=element('div','ai-summary');
        summaryBox.append(element('strong','','AI summary — may contain errors'));
        summaryBox.append(element('p','', 'Generated on this device from the quoted passages only. It is not regulatory text.'));
        const live=element('p','summary-live','Preparing the on-device summary…');
        summaryBox.append(live);
        message.append(summaryBox);
      }
      renderPassages(message, result);
      $('askStatus').textContent=DISCLAIMER;
      message.focus();
      if(summaryBox){
        try{
          const text=await ForgeSummary.summarize(question, result.passages, report=>{$('summaryProgress').hidden=false;$('summaryProgress').textContent=report.text;});
          if($('summaryToggle').checked && summaryBox.querySelector('.summary-live')){
            summaryBox.querySelector('.summary-live').textContent=text || 'The model did not return a summary. Use the quoted passages below.';
          }
        }catch(error){
          const live=summaryBox&&summaryBox.querySelector('.summary-live');
          if($('summaryToggle').checked && live)live.textContent='The on-device summary stopped. Use the quoted passages below. '+(error&&error.message?error.message:'');
        }
      }
    }catch(error){
      const message=chatMessage('assistant');message.classList.add('error');message.append(element('p','',error.message||'No quoted answer was produced.'));
      $('askStatus').textContent=DISCLAIMER;
      message.focus();
    }finally{
      $('askTyping').hidden=true;chatBusy=false;scrollChat();$('askSend').disabled=false;$('askReset').disabled=false;
    }
  });
  setupSummary();
  load();if('serviceWorker'  in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
