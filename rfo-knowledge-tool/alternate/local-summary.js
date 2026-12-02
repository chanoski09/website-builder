'use strict';
// Optional on-device summary. The model runtime is imported only after the
// visitor turns the summary on. Weights stay in the browser cache.
(function (root) {
  const state = {
    modelId: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC',
    weightsHost: 'huggingface.co',
    weightsMB: 285,
    libraryMB: 6,
    engine: null,
    loading: null,
    cancelled: false
  };
  function configure(model) {
    if (!model || typeof model !== 'object') return;
    if (typeof model.id === 'string' && model.id) state.modelId = model.id;
    if (typeof model.weightsHost === 'string' && model.weightsHost) state.weightsHost = model.weightsHost.replace(/^https?:\/\//, '');
    if (Number.isFinite(model.weightsMB)) state.weightsMB = model.weightsMB;
    if (Number.isFinite(model.libraryMB)) state.libraryMB = model.libraryMB;
  }
  function sizeNotice() {
    return 'About ' + state.weightsMB + ' MB of model weights download from Hugging Face (' + state.weightsHost + '), plus a ' + state.libraryMB + ' MB WebGPU library from GitHub (raw.githubusercontent.com). Files are cached in this browser. No API key is used.';
  }
  async function detect() {
    const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;
    const ua = navigator.userAgent || '';
    const phone = narrow || /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || !!(navigator.userAgentData && navigator.userAgentData.mobile);
    if (phone) return {ok:false, reason:'On-device summary is off on phones so FORGE does not download a large model. Quoted answers still work.'};
    const memory = navigator.deviceMemory;
    if (typeof memory === 'number' && memory > 0 && memory < 4) return {ok:false, reason:'This browser reports too little memory for a 0.5B on-device model. Quoted answers still work.'};
    let webgpu = false;
    try {
      if (navigator.gpu && typeof navigator.gpu.requestAdapter === 'function') webgpu = !!(await navigator.gpu.requestAdapter());
    } catch { webgpu = false; }
    if (!webgpu) return {ok:false, reason:'This browser does not expose WebGPU, so the on-device summary stays off. Quoted answers still work.'};
    return {ok:true, reason:''};
  }
  function cancel() { state.cancelled = true; }
  async function load(onProgress) {
    state.cancelled = false;
    if (state.engine) return state.engine;
    if (state.loading) return state.loading;
    const report = onProgress || function () {};
    state.loading = (async () => {
      report({progress:0, text:sizeNotice()});
      const runtime = await import('./vendor/web-llm.js');
      if (state.cancelled) throw new Error('Download cancelled.');
      const engine = await runtime.CreateMLCEngine(state.modelId, {
        initProgressCallback(progress) {
          const pct = Math.max(0, Math.min(100, Math.round((progress.progress || 0) * 100)));
          report({progress:progress.progress || 0, text:(progress.text || 'Downloading the model') + ' — ' + pct + '%'});
        }
      });
      if (!state.cancelled) state.engine = engine;
      return engine;
    })();
    try { return await state.loading; }
    finally { state.loading = null; }
  }
  async function summarize(question, passages, onProgress) {
    const engine = state.engine || await load(onProgress);
    if (state.cancelled) throw new Error('On-device summary is off.');
    const body = (passages || []).map(passage => '[' + passage.citation + ']\n' + passage.text).join('\n\n');
    const reply = await engine.chat.completions.create({
      temperature: 0,
      max_tokens: 280,
      messages: [
        {role:'system', content:'You summarize only the regulation passages in the user message. Use only that text. Do not add rules, dollar amounts, citations, or exceptions that are not written in the passages. Cite the bracketed citation labels. If the passages do not answer the question, say so. Do not invent regulatory text.'},
        {role:'user', content:'Question: ' + question + '\n\nPassages:\n' + body}
      ]
    });
    const text = reply && reply.choices && reply.choices[0] && reply.choices[0].message && reply.choices[0].message.content;
    return String(text || '').trim();
  }
  root.ForgeSummary = {configure, sizeNotice, detect, load, summarize, cancel};
})(typeof globalThis !== 'undefined' ? globalThis : this);
