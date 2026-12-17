'use strict';

/* =========================================================
   Speak Up - app pessoal para aprender inglês conversando
   Tudo fica salvo no próprio celular (localStorage).
   A chave da API é digitada por você nos Ajustes.
   ========================================================= */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const LS = {
  get(k, d) {
    try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
  },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Não consegui salvar no aparelho'); return false; }
  }
};

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const DAY = 86400000;

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ---------------- Estado ---------------- */

const DEFAULTS = {
  provider: 'gemini',
  keys: { gemini: '', groq: '' },
  models: { gemini: 'gemini-flash-latest', groq: 'llama-3.3-70b-versatile' },
  level: 'B1',
  voiceURI: '',
  rate: 0.9,
  autoSpeak: true,
  autoSave: true,
  autoSend: false
};

let settings = Object.assign({}, DEFAULTS, LS.get('su_settings', {}));
settings.keys = Object.assign({}, DEFAULTS.keys, settings.keys || {});
settings.models = Object.assign({}, DEFAULTS.models, settings.models || {});
let cards = LS.get('su_cards', []);
let history = LS.get('su_history', []);
let busy = false;
let currentTab = 'chat';

const saveSettings = () => LS.set('su_settings', settings);
const saveCards = () => { LS.set('su_cards', cards); updateBadge(); };
const saveHistory = () => LS.set('su_history', history.slice(-60));

/* ---------------- IA ---------------- */

const LEVEL_HINT = {
  A2: 'A2 (elementary): very simple words and short sentences.',
  B1: 'B1 (intermediate): everyday vocabulary, clear sentences.',
  B2: 'B2 (upper intermediate): natural everyday English, some idioms.',
  C1: 'C1 (advanced): rich, natural, native-like English.'
};

function tutorSystem() {
  return [
    'You are a warm, encouraging English conversation tutor for a Brazilian Portuguese speaker.',
    'Learner level: ' + (LEVEL_HINT[settings.level] || LEVEL_HINT.B1),
    'The learner talks about their day and life. Keep the conversation going naturally.',
    'The learner message may come from speech recognition, so ignore capitalization and punctuation problems. Only correct real language mistakes: wrong tense, wrong preposition, wrong word, unnatural phrasing, missing articles.',
    'Respond with ONLY a JSON object, no markdown, with exactly these keys:',
    '{',
    ' "corrections": [ { "original": "the learner\'s wrong part or sentence", "corrected": "the corrected sentence", "corrected_pt": "tradução da frase corrigida para português do Brasil", "why": "explicação curta em português do Brasil (1 frase) do que estava errado" } ],',
    ' "natural": "the most natural way a native speaker would say the learner\'s whole message (empty string if the message was only a greeting)",',
    ' "natural_pt": "tradução em português do Brasil da versão natural",',
    ' "reply": "your reply in English, 1 to 3 short sentences, reacting to what they said and ending with ONE follow-up question",',
    ' "reply_pt": "tradução em português do Brasil da sua resposta",',
    ' "vocab": [ { "en": "useful word or chunk from the natural version", "pt": "tradução em português", "example": "short example sentence in English" } ]',
    '}',
    'Rules: corrections is an empty array if there are no real mistakes. Give at most 3 corrections and at most 4 vocab items. Prefer useful phrases and collocations over single easy words. Write the explanations in Brazilian Portuguese. Your reply must match the learner level.'
  ].join('\n');
}

function friendlyError(e) {
  const m = String(e && e.message || e);
  if (m === 'NO_KEY') return 'Falta a chave da API. Vá em Ajustes e cole sua chave.';
  if (m.startsWith('HTTP_429')) return 'Você bateu o limite gratuito por agora. Espere um minuto e tente de novo (ou volte amanhã se o limite diário acabou).';
  if (m.startsWith('HTTP_401') || m.startsWith('HTTP_403')) return 'A chave foi recusada. Confira se copiou inteira, sem espaços, e se é do provedor certo.';
  if (m.startsWith('HTTP_400') && /api key|key not valid|API_KEY/i.test(m)) return 'A chave parece inválida. Confira se copiou inteira, sem espaços.';
  if (m.startsWith('HTTP_404')) return 'Esse modelo não foi encontrado. Troque o nome do modelo em Ajustes.';
  if (m === 'BLOCKED') return 'A IA bloqueou essa resposta. Tente falar de outro jeito.';
  if (m === 'BAD_JSON') return 'A IA respondeu num formato estranho. Tente de novo.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão com a internet (ou a chamada foi bloqueada). Verifique e tente de novo.';
  return 'Erro: ' + m.replace(/^HTTP_\d+:?\s*/, '').slice(0, 220);
}

async function callAI(system, messages) {
  const p = settings.provider;
  const key = (settings.keys[p] || '').trim();
  const model = (settings.models[p] || '').trim();
  if (!key) throw new Error('NO_KEY');
  let text = '';

  if (p === 'gemini') {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key);
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })),
      generationConfig: { temperature: 0.7, responseMimeType: 'application/json' }
    };
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('HTTP_' + r.status + ': ' + (await errText(r)));
    const d = await r.json();
    const cand = d.candidates && d.candidates[0];
    if (!cand || !cand.content) throw new Error('BLOCKED');
    text = (cand.content.parts || []).map((x) => x.text || '').join('');
  } else {
    const body = {
      model,
      messages: [{ role: 'system', content: system }].concat(messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content }))),
      temperature: 0.7,
      response_format: { type: 'json_object' }
    };
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error('HTTP_' + r.status + ': ' + (await errText(r)));
    const d = await r.json();
    text = (d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '';
  }
  return parseJSON(text);
}

async function errText(r) {
  try { const j = await r.json(); return (j.error && (j.error.message || j.error.status)) || JSON.stringify(j); } catch (e) { return r.statusText || ''; }
}

function parseJSON(t) {
  t = String(t || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('BAD_JSON');
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { throw new Error('BAD_JSON'); }
}

function normalizeTutor(o) {
  const s = (x) => (x == null ? '' : String(x));
  return {
    corrections: Array.isArray(o.corrections) ? o.corrections.filter((c) => c && c.corrected).slice(0, 4).map((c) => ({ original: s(c.original), corrected: s(c.corrected), corrected_pt: s(c.corrected_pt), why: s(c.why) })) : [],
    natural: s(o.natural), natural_pt: s(o.natural_pt),
    reply: s(o.reply), reply_pt: s(o.reply_pt),
    vocab: Array.isArray(o.vocab) ? o.vocab.filter((v) => v && v.en && v.pt).slice(0, 5).map((v) => ({ en: s(v.en), pt: s(v.pt), example: s(v.example) })) : []
  };
}

function contextMessages() {
  let ctx = history.slice(-14).map((h) => h.role === 'user'
    ? { role: 'user', content: h.text }
    : { role: 'model', content: (h.data && h.data.reply) || '' }).filter((m) => m.content);
  while (ctx.length && ctx[0].role !== 'user') ctx.shift();
  return ctx;
}

/* ---------------- Voz ---------------- */

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false, micWanted = false, micRestarts = [], micBase = '';

function getVoices() {
  try { return (window.speechSynthesis && speechSynthesis.getVoices() || []).filter((v) => /^en/i.test(v.lang)); } catch (e) { return []; }
}
function pickVoice() {
  const vs = getVoices();
  return vs.find((v) => v.voiceURI === settings.voiceURI) || vs.find((v) => /en[-_]US/i.test(v.lang)) || vs[0] || null;
}
function speak(text, rate) {
  if (!('speechSynthesis' in window)) { toast('Este navegador não lê em voz alta'); return; }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    u.lang = v ? v.lang : 'en-US';
    if (v) u.voice = v;
    u.rate = rate || settings.rate || 0.9;
    speechSynthesis.speak(u);
  } catch (e) { /* ignore */ }
}

function setMicUI() {
  $('#micBtn').classList.toggle('on', micWanted);
}

// O microfone fica "ligado" até você tocar nele de novo. O Chrome encerra o
// reconhecimento sozinho depois de uns segundos de silêncio, então a gente
// reinicia na hora e continua juntando o texto, assim dá tempo de pensar.
function stopMic() {
  micWanted = false;
  setMicUI();
  if (rec) { try { rec.stop(); } catch (e) { /* ignore */ } }
}

function startRec() {
  const input = $('#input');
  micBase = input.value.trim();
  rec = new SR();
  rec.lang = 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  rec.onstart = () => { listening = true; setMicUI(); };
  rec.onresult = (e) => {
    let t = '';
    for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
    input.value = (micBase ? micBase + ' ' : '') + t.trim();
    autosize();
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { micWanted = false; toast('Permita o microfone para este site (cadeado na barra do Chrome)'); }
    else if (e.error === 'network') { micWanted = false; toast('O reconhecimento de voz precisa de internet'); }
    else if (e.error !== 'no-speech' && e.error !== 'aborted') { micWanted = false; toast('Erro no microfone: ' + e.error); }
    // "no-speech" e "aborted": o onend reinicia se o microfone ainda estiver ligado
  };
  rec.onend = () => {
    listening = false;
    if (micWanted) {
      const now = Date.now();
      micRestarts = micRestarts.filter((t) => now - t < 4000);
      micRestarts.push(now);
      if (micRestarts.length > 6) { micWanted = false; toast('O microfone parou. Toque nele para tentar de novo.'); }
      else { setTimeout(() => { if (micWanted) startRec(); }, 250); return; }
    }
    setMicUI();
    if (settings.autoSend && $('#input').value.trim()) sendFromInput();
  };
  try { rec.start(); } catch (e) { micWanted = false; setMicUI(); toast('Não consegui iniciar o microfone'); }
}

function toggleMic() {
  if (!SR) { toast('Sem reconhecimento de voz aqui. Use o Chrome no Android.'); return; }
  if (micWanted) { stopMic(); return; }
  try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  micWanted = true; micRestarts = [];
  setMicUI();
  startRec();
}

/* ---------------- Cartões e repetição espaçada ---------------- */

function addCards(list) {
  const seen = new Set(cards.map((c) => norm(c.en)));
  let n = 0;
  list.forEach((c) => {
    const key = norm(c.en);
    if (!key || seen.has(key)) return;
    seen.add(key);
    cards.push({
      id: uid(), en: c.en.trim(), pt: (c.pt || '').trim(), note: (c.note || '').trim(), kind: c.kind || 'frase',
      created: Date.now(), due: Date.now(), interval: 0, ease: 2.5, reps: 0, lapses: 0
    });
    n++;
  });
  if (n) saveCards();
  return n;
}

const dueCards = () => cards.filter((c) => c.due <= Date.now()).sort((a, b) => a.due - b.due);

function updateBadge() {
  const n = dueCards().length;
  const b = $('#dueBadge');
  b.textContent = n > 99 ? '99+' : n;
  b.hidden = n === 0;
}

function schedule(c, g) {
  const now = Date.now();
  let interval = c.interval || 0, ease = c.ease || 2.5, reps = c.reps || 0, lapses = c.lapses || 0;
  if (g === 0) {
    return { interval: 0, ease: Math.max(1.3, ease - 0.2), reps: 0, lapses: lapses + 1, due: now + 10 * 60000 };
  }
  if (g === 1) { interval = Math.max(1, Math.round((interval || 1) * 1.2)); ease = Math.max(1.3, ease - 0.15); }
  else if (g === 2) { interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.round(interval * ease); }
  else { interval = reps === 0 ? 3 : Math.max(4, Math.round(interval * ease * 1.3)); ease += 0.15; }
  interval = Math.max(1, interval);
  return { interval, ease, reps: reps + 1, lapses, due: now + interval * DAY };
}

function fmtWait(c, g) {
  if (g === 0) return '10 min';
  const d = schedule(c, g).interval;
  if (d < 30) return d + ' d';
  if (d < 365) return Math.round(d / 30) + ' mês';
  return (d / 365).toFixed(1) + ' ano';
}

/* ---------------- Conversa ---------------- */

function renderChat() {
  const box = $('#chat');
  if (!history.some((h) => !h.hidden)) {
    const hasKey = !!(settings.keys[settings.provider] || '').trim();
    box.innerHTML = '<div class="welcome"><h2>Vamos conversar?</h2>' +
      '<p class="muted">Fale (ou escreva) em inglês sobre o seu dia. Eu corrijo, mostro o jeito mais natural de dizer e guardo o que você aprendeu em flashcards.</p>' +
      (hasKey
        ? '<button class="btn primary" id="startBtn">Começar a conversa</button>'
        : '<p>Primeiro, cole sua chave gratuita da IA nos Ajustes.</p><button class="btn primary" id="goSettings">Abrir Ajustes</button>') +
      '</div>';
    return;
  }
  box.innerHTML = history.filter((h) => !h.hidden).map(entryHTML).join('');
  scrollChat();
}

function scrollChat() {
  const c = $('#chat');
  requestAnimationFrame(() => { c.scrollTop = c.scrollHeight; });
}

function savedKey(en) { return cards.some((c) => norm(c.en) === norm(en)); }

function entryHTML(h) {
  if (h.role === 'user') return '<div class="bubble user">' + esc(h.text) + '</div>';
  const d = h.data;
  let html = '<div class="tutor" data-id="' + h.id + '">';

  if (d.corrections.length) {
    html += '<div class="card"><h3>Correções</h3>' + d.corrections.map((c, j) =>
      '<div class="corr">' +
      (c.original ? '<div class="old">' + esc(c.original) + '</div>' : '') +
      '<div class="new">' + esc(c.corrected) + '</div>' +
      (c.corrected_pt ? '<div class="pt">' + esc(c.corrected_pt) + '</div>' : '') +
      (c.why ? '<div class="why">' + esc(c.why) + '</div>' : '') +
      '<div class="actions"><button class="btn small" data-act="speak" data-text="' + esc(c.corrected) + '">Ouvir</button>' +
      '<button class="btn small" data-act="save-corr" data-j="' + j + '"' + (savedKey(c.corrected) ? ' disabled>Salvo' : '>Salvar cartão') + '</button></div></div>'
    ).join('') + '</div>';
  } else if (d.natural) {
    html += '<div class="card"><h3>Correções</h3><div class="new">Sem erros. Boa!</div></div>';
  }

  if (d.natural) {
    html += '<div class="card"><h3>Jeito mais natural</h3><div class="natural-text">' + esc(d.natural) + '</div>' +
      (d.natural_pt ? '<div class="pt">' + esc(d.natural_pt) + '</div>' : '') +
      '<div class="actions"><button class="btn small" data-act="speak" data-text="' + esc(d.natural) + '">Ouvir</button>' +
      '<button class="btn small" data-act="speak-slow" data-text="' + esc(d.natural) + '">Ouvir devagar</button>' +
      '<button class="btn small" data-act="save-natural"' + (savedKey(d.natural) ? ' disabled>Salvo' : '>Salvar cartão') + '</button></div></div>';
  }

  if (d.vocab.length) {
    html += '<div class="card"><h3>Para aprender</h3><div class="chips">' + d.vocab.map((v, j) =>
      '<div class="vocab"><div class="txt"><div class="en">' + esc(v.en) + '</div><div class="pt" style="margin:0">' + esc(v.pt) + '</div>' +
      (v.example ? '<div class="ex">' + esc(v.example) + '</div>' : '') + '</div>' +
      '<div class="row" style="flex-direction:column;gap:6px;align-items:stretch">' +
      '<button class="btn small" data-act="speak" data-text="' + esc(v.en) + '">Ouvir</button>' +
      '<button class="btn small" data-act="save-vocab" data-j="' + j + '"' + (savedKey(v.en) ? ' disabled>Salvo' : '>Salvar') + '</button></div></div>'
    ).join('') + '</div></div>';
  }

  if (d.reply) {
    html += '<div class="card reply"><h3>Tutor</h3><div class="natural-text">' + esc(d.reply) + '</div>' +
      '<div class="pt" data-role="reply-pt" hidden>' + esc(d.reply_pt) + '</div>' +
      '<div class="actions"><button class="btn small" data-act="speak" data-text="' + esc(d.reply) + '">Ouvir</button>' +
      '<button class="btn small" data-act="speak-slow" data-text="' + esc(d.reply) + '">Devagar</button>' +
      '<button class="btn small" data-act="toggle-pt">Traduzir</button></div></div>';
  }
  return html + '</div>';
}

function appendThinking() {
  const box = $('#chat');
  const w = $('.welcome', box); if (w) box.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'thinking'; el.id = 'thinking';
  el.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span><span>pensando...</span>';
  box.appendChild(el);
  scrollChat();
}

function showError(e, retry) {
  const th = $('#thinking'); if (th) th.remove();
  const el = document.createElement('div');
  el.className = 'card err';
  el.innerHTML = '<div>' + esc(friendlyError(e)) + '</div><div class="actions">' +
    (retry ? '<button class="btn small" data-act="retry">Tentar de novo</button>' : '') +
    (String(e && e.message) === 'NO_KEY' ? '<button class="btn small" data-act="to-settings">Ajustes</button>' : '') + '</div>';
  $('#chat').appendChild(el);
  scrollChat();
}

async function runTutorTurn() {
  if (busy) return;
  busy = true; $('#sendBtn').disabled = true;
  appendThinking();
  try {
    const raw = await callAI(tutorSystem(), contextMessages());
    const data = normalizeTutor(raw);
    const entry = { id: uid(), role: 'tutor', data };
    history.push(entry); saveHistory();
    if (settings.autoSave) {
      const list = data.corrections.map((c) => ({ en: c.corrected, pt: c.corrected_pt, note: (c.original ? 'Você disse: ' + c.original + '. ' : '') + c.why, kind: 'correção' }))
        .concat(data.vocab.map((v) => ({ en: v.en, pt: v.pt, note: v.example ? 'Ex.: ' + v.example : '', kind: 'vocabulário' })));
      const n = addCards(list);
      if (n) toast(n + (n === 1 ? ' cartão salvo' : ' cartões salvos'));
    }
    renderChat();
    if (settings.autoSpeak && data.reply) speak(data.reply);
  } catch (e) {
    showError(e, true);
  } finally {
    busy = false; $('#sendBtn').disabled = false;
  }
}

function sendFromInput() {
  const input = $('#input');
  const text = input.value.trim();
  if (!text || busy) return;
  if (micWanted || listening) { micWanted = false; setMicUI(); if (rec) { try { rec.abort(); } catch (e) { /* ignore */ } } }
  input.value = ''; autosize();
  history.push({ id: uid(), role: 'user', text });
  saveHistory();
  renderChat();
  runTutorTurn();
}

function startConversation() {
  history.push({ id: uid(), role: 'user', hidden: true, text: '(The learner just opened the app. Greet them in one short sentence and ask how their day is going. Leave corrections empty and natural empty.)' });
  saveHistory();
  runTutorTurn();
}

function autosize() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 140) + 'px';
}

function onChatClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  const wrap = b.closest('.tutor');
  const entry = wrap ? history.find((h) => h.id === wrap.dataset.id) : null;

  if (act === 'speak') speak(b.dataset.text);
  else if (act === 'speak-slow') speak(b.dataset.text, 0.6);
  else if (act === 'toggle-pt') {
    const p = $('[data-role="reply-pt"]', wrap);
    p.hidden = !p.hidden; b.textContent = p.hidden ? 'Traduzir' : 'Esconder';
  } else if (act === 'save-corr' && entry) {
    const c = entry.data.corrections[+b.dataset.j];
    if (addCards([{ en: c.corrected, pt: c.corrected_pt, note: (c.original ? 'Você disse: ' + c.original + '. ' : '') + c.why, kind: 'correção' }])) toast('Cartão salvo');
    b.disabled = true; b.textContent = 'Salvo';
  } else if (act === 'save-natural' && entry) {
    const d = entry.data;
    addCards([{ en: d.natural, pt: d.natural_pt, note: '', kind: 'frase' }]);
    toast('Cartão salvo'); b.disabled = true; b.textContent = 'Salvo';
  } else if (act === 'save-vocab' && entry) {
    const v = entry.data.vocab[+b.dataset.j];
    addCards([{ en: v.en, pt: v.pt, note: v.example ? 'Ex.: ' + v.example : '', kind: 'vocabulário' }]);
    toast('Cartão salvo'); b.disabled = true; b.textContent = 'Salvo';
  } else if (act === 'retry') {
    b.closest('.card').remove(); runTutorTurn();
  } else if (act === 'to-settings') switchTab('settings');
}

/* ---------------- Revisão (flashcards) ---------------- */

let rv = { active: false, queue: [], extra: false, mode: LS.get('su_mode', 'pt-en'), revealed: false, total: 0, done: 0, graded: 0 };

function renderReview() {
  const el = $('#reviewBody');
  if (!rv.active) {
    const due = dueCards().length;
    const learned = cards.filter((c) => c.interval >= 21).length;
    el.innerHTML = '<div class="stats"><div class="stat"><b>' + due + '</b><span class="muted small">para revisar</span></div>' +
      '<div class="stat"><b>' + cards.length + '</b><span class="muted small">cartões</span></div>' +
      '<div class="stat"><b>' + learned + '</b><span class="muted small">dominados</span></div></div>' +
      '<h3>Modo</h3><div class="seg" id="modeSeg">' +
      [['pt-en', 'Português para inglês'], ['en-pt', 'Inglês para português'], ['listen', 'Só áudio']].map((m) => '<button data-mode="' + m[0] + '" class="' + (rv.mode === m[0] ? 'active' : '') + '">' + m[1] + '</button>').join('') + '</div>' +
      '<p class="muted small" style="margin-top:2px">' + ({ 'pt-en': 'Veja em português e tente dizer em inglês em voz alta antes de virar.', 'en-pt': 'Veja o inglês e lembre o significado.', listen: 'Ouça a frase e tente entender antes de virar.' })[rv.mode] + '</p>' +
      (cards.length === 0
        ? '<div class="box">Ainda não tem cartões. Converse na aba Conversa e os cartões aparecem aqui.</div>'
        : '<div class="row" style="margin-top:14px"><button class="btn primary grow" id="startReview"' + (due ? '' : ' disabled') + '>Revisar agora (' + due + ')</button></div>' +
          '<div class="row" style="margin-top:10px"><button class="btn grow" id="startExtra">Treinar 10 cartões aleatórios</button></div>' +
          (due === 0 ? '<p class="muted small">Nada vencido agora. Volte mais tarde ou treine alguns extras (não mudam o calendário de revisão).</p>' : ''));
    return;
  }

  if (!rv.queue.length) {
    el.innerHTML = '<div class="welcome"><h2>Sessão concluída</h2><p class="muted">Você passou por ' + rv.done + ' cartões.</p><button class="btn primary" id="endReview">Voltar</button></div>';
    updateBadge();
    return;
  }

  const c = cards.find((x) => x.id === rv.queue[0]);
  if (!c) { rv.queue.shift(); renderReview(); return; }
  const pct = rv.total ? Math.round((rv.done / rv.total) * 100) : 0;
  let front = '', back = '';
  const speakBtn = '<button class="btn small" data-act="speak" data-text="' + esc(c.en) + '">Ouvir</button><button class="btn small" data-act="speak-slow" data-text="' + esc(c.en) + '">Devagar</button>';
  if (rv.mode === 'pt-en') {
    front = '<div class="tag">Como se diz em inglês?</div><div class="big">' + esc(c.pt || c.en) + '</div>';
    back = '<hr><div class="big" style="color:var(--good)">' + esc(c.en) + '</div><div class="row">' + speakBtn + '</div>';
  } else if (rv.mode === 'en-pt') {
    front = '<div class="tag">O que significa?</div><div class="big">' + esc(c.en) + '</div><div class="row">' + speakBtn + '</div>';
    back = '<hr><div class="big" style="color:var(--good)">' + esc(c.pt || '(sem tradução)') + '</div>';
  } else {
    front = '<div class="tag">Ouça e tente entender</div><div class="row">' + speakBtn + '</div>';
    back = '<hr><div class="big">' + esc(c.en) + '</div><div class="pt">' + esc(c.pt) + '</div>';
  }
  const note = c.note ? '<div class="pt">' + esc(c.note) + '</div>' : '';

  el.innerHTML = '<div class="row small muted"><span class="grow">' + (rv.extra ? 'Treino extra' : 'Revisão') + '</span><span>' + rv.done + ' de ' + rv.total + '</span></div>' +
    '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
    '<div class="fcard" id="fcard">' + front + (rv.revealed ? back + note : '') + '</div>' +
    (rv.revealed
      ? '<div class="grades">' + [['De novo', 0], ['Difícil', 1], ['Bom', 2], ['Fácil', 3]].map((g) => '<button class="g' + g[1] + '" data-grade="' + g[1] + '">' + g[0] + '<small>' + (rv.extra ? '' : fmtWait(c, g[1])) + '</small></button>').join('') + '</div>'
      : '<button class="btn primary" style="width:100%" id="reveal">Mostrar resposta</button>') +
    '<div class="row" style="margin-top:14px"><button class="btn small" id="endReview">Encerrar sessão</button></div>';

  if (!rv.revealed && rv.mode === 'listen') speak(c.en);
}

function startReview(extra) {
  let q;
  if (extra) q = shuffle(cards).slice(0, 10).map((c) => c.id);
  else q = dueCards().slice(0, 30).map((c) => c.id);
  if (!q.length) return;
  rv = Object.assign(rv, { active: true, queue: q, extra: !!extra, revealed: false, total: q.length, done: 0 });
  renderReview();
}

function gradeCard(g) {
  const id = rv.queue.shift();
  const c = cards.find((x) => x.id === id);
  if (c && !rv.extra) { Object.assign(c, schedule(c, g)); saveCards(); }
  if (g === 0) { rv.queue.push(id); } else { rv.done++; }
  if (g === 0 && rv.queue.length === 1) { /* único restante: segue direto */ }
  rv.revealed = false;
  renderReview();
}

function onReviewClick(e) {
  const t = e.target;
  const m = t.closest('[data-mode]');
  if (m) { rv.mode = m.dataset.mode; LS.set('su_mode', rv.mode); renderReview(); return; }
  const act = t.closest('[data-act]');
  if (act) {
    if (act.dataset.act === 'speak') speak(act.dataset.text);
    else if (act.dataset.act === 'speak-slow') speak(act.dataset.text, 0.6);
    return;
  }
  if (t.closest('#startReview')) return startReview(false);
  if (t.closest('#startExtra')) return startReview(true);
  if (t.closest('#endReview')) { rv.active = false; renderReview(); updateBadge(); return; }
  if (t.closest('#reveal')) {
    rv.revealed = true; renderReview();
    if (rv.mode === 'pt-en') { const c = cards.find((x) => x.id === rv.queue[0]); if (c) speak(c.en); }
    return;
  }
  const g = t.closest('[data-grade]');
  if (g) gradeCard(+g.dataset.grade);
}

/* ---------------- Quiz ---------------- */

let qz = { items: [], i: 0, score: 0, missed: [], answered: false, loading: false, title: '' };

function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

function makeLocalQuestion(c, pool) {
  const types = ['mc-pt-en', 'mc-en-pt', 'type'];
  const type = types[Math.floor(Math.random() * types.length)];
  if (!c.pt) {
    // sem tradução salva: ditado (ouça e escreva)
    return { id: c.id, kind: 'type', prompt: 'Ouça e escreva o que você ouviu:', q: 'Toque em Ouvir', answer: c.en, speakQuestion: c.en, speakAnswer: c.en };
  }
  const others = pool.filter((x) => x.id !== c.id);
  if (type === 'mc-pt-en') {
    const key = 'en';
    const d = others.sort((a, b) => Math.abs(a.en.length - c.en.length) - Math.abs(b.en.length - c.en.length)).slice(0, 8);
    const opts = shuffle(shuffle(d).slice(0, 3).map((x) => x[key]).concat(c.en));
    return { id: c.id, kind: 'mc', prompt: 'Como se diz em inglês?', q: c.pt || c.en, options: opts, answer: c.en, speakAnswer: c.en };
  }
  if (type === 'mc-en-pt') {
    const withPt = others.filter((x) => x.pt);
    const d = withPt.sort((a, b) => Math.abs(a.pt.length - c.pt.length) - Math.abs(b.pt.length - c.pt.length)).slice(0, 8);
    const opts = shuffle(shuffle(d).slice(0, 3).map((x) => x.pt).concat(c.pt));
    return { id: c.id, kind: 'mc', prompt: 'O que significa?', q: c.en, options: opts, answer: c.pt, speakQuestion: c.en, speakAnswer: c.en };
  }
  return { id: c.id, kind: 'type', prompt: 'Escreva em inglês:', q: c.pt, answer: c.en, speakAnswer: c.en };
}

function startLocalQuiz() {
  const usable = cards.filter((c) => c.en);
  if (usable.length < 4) { toast('Precisa de pelo menos 4 cartões'); return; }
  const pool = usable.filter((c) => c.pt);
  const pick = shuffle(usable).slice(0, 10);
  const items = pick.map((c) => makeLocalQuestion(c, pool.length >= 4 ? pool : usable)).filter((q) => q.kind === 'type' || (q.options && new Set(q.options).size === q.options.length && q.options.length >= 2));
  qz = { items, i: 0, score: 0, missed: [], answered: false, loading: false, title: 'Quiz dos seus cartões' };
  renderQuiz();
}

async function startAIQuiz() {
  if (qz.loading) return;
  if (cards.length < 3) { toast('Salve alguns cartões primeiro'); return; }
  qz.loading = true; renderQuiz();
  try {
    const sample = shuffle(cards).slice(0, 14).map((c) => '- ' + c.en).join('\n');
    const sys = 'You create English practice quizzes for a Brazilian Portuguese speaker (level ' + settings.level + '). Respond with ONLY a JSON object: {"questions":[{"sentence":"an English sentence with exactly one blank written as ____","options":["A","B","C","D"],"answer":0,"explain_pt":"explicação curta em português do Brasil"}]}. "answer" is the 0-based index of the correct option. Exactly one option must be correct; wrong options must be plausible (same word type, tempting mistakes).';
    const user = 'Here are phrases the learner is studying:\n' + sample + '\n\nCreate 6 fill-in-the-blank questions that reuse these words, phrases and the grammar they show (tenses, prepositions, collocations), in new sentences about everyday life.';
    const raw = await callAI(sys, [{ role: 'user', content: user }]);
    const qs = (raw.questions || []).filter((q) => q && q.sentence && Array.isArray(q.options) && q.options.length >= 3 && Number.isInteger(q.answer) && q.options[q.answer] != null);
    if (!qs.length) throw new Error('BAD_JSON');
    const items = qs.slice(0, 8).map((q) => {
      const right = String(q.options[q.answer]);
      return { kind: 'mc', prompt: 'Complete a frase:', q: String(q.sentence), options: shuffle(q.options.map(String)), answer: right, explain: String(q.explain_pt || ''), speakAnswer: String(q.sentence).replace('____', right) };
    });
    qz = { items, i: 0, score: 0, missed: [], answered: false, loading: false, title: 'Quiz com IA' };
  } catch (e) {
    qz.loading = false;
    toast(friendlyError(e));
  }
  renderQuiz();
}

function renderQuiz() {
  const el = $('#quizBody');
  if (qz.loading) { el.innerHTML = '<div class="welcome"><div class="thinking" style="justify-content:center"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div><p class="muted">Criando o quiz com seus cartões...</p></div>'; return; }

  if (!qz.items.length) {
    el.innerHTML = '<h2>Quiz</h2><p class="muted">Teste o que você já salvou. Você pode fazer um quiz direto dos cartões ou deixar a IA criar frases novas com lacunas usando o que você está estudando.</p>' +
      '<div class="row" style="margin-top:12px"><button class="btn primary grow" id="qLocal">Quiz dos meus cartões</button></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn grow" id="qAI">Quiz com IA (lacunas)</button></div>' +
      '<p class="muted small">' + cards.length + ' cartões salvos. O quiz dos cartões precisa de pelo menos 4.</p>';
    return;
  }

  if (qz.i >= qz.items.length) {
    const total = qz.items.length;
    el.innerHTML = '<div class="score">' + qz.score + '/' + total + '</div><p style="text-align:center" class="muted">' + qz.title + '</p>' +
      (qz.missed.length ? '<h3>Para rever</h3>' + qz.missed.map((m) => '<div class="item"><div class="txt"><div class="en">' + esc(m.answer) + '</div><div class="meta">' + esc(m.q) + '</div></div></div>').join('') : '<div class="box">Gabaritou! Muito bom.</div>') +
      '<div class="row" style="margin-top:14px"><button class="btn primary grow" id="qLocal">Novo quiz dos cartões</button><button class="btn grow" id="qAI">Quiz com IA</button></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn small" id="qExit">Sair</button></div>';
    return;
  }

  const q = qz.items[qz.i];
  const pct = Math.round((qz.i / qz.items.length) * 100);
  let body = '<div class="row small muted"><span class="grow">' + esc(qz.title) + '</span><span>' + (qz.i + 1) + ' de ' + qz.items.length + '</span></div><div class="progress"><i style="width:' + pct + '%"></i></div>' +
    '<div class="tag muted small" style="margin-top:12px">' + esc(q.prompt) + '</div><div class="qprompt">' + esc(q.q) + '</div>' +
    (q.speakQuestion ? '<button class="btn small" data-act="speak" data-text="' + esc(q.speakQuestion) + '">Ouvir</button>' : '');
  if (q.kind === 'mc') {
    body += q.options.map((o, k) => '<button class="opt" data-opt="' + k + '"' + (qz.answered ? ' disabled' : '') + '>' + esc(o) + '</button>').join('');
  } else {
    body += '<input class="typed" id="typed" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Digite a frase em inglês"' + (qz.answered ? ' disabled' : '') + '>' +
      (qz.answered ? '' : '<button class="btn primary" style="width:100%" id="check">Conferir</button>');
  }
  body += '<div id="fb"></div>';
  el.innerHTML = body;
  if (qz.answered && qz.last) paintFeedback(qz.last);
}

function paintFeedback(f) {
  const q = qz.items[qz.i];
  if (q.kind === 'mc') {
    $$('.opt').forEach((b) => {
      const txt = q.options[+b.dataset.opt];
      if (txt === q.answer) b.classList.add('right');
      else if (txt === f.chosen) b.classList.add('wrong');
    });
  } else {
    const t = $('#typed'); if (t) t.value = f.chosen;
  }
  $('#fb').innerHTML = '<div class="feedback ' + (f.ok ? 'ok' : 'no') + '"><b>' + (f.ok ? (f.close ? 'Certo (quase, confira a grafia)' : 'Correto!') : 'Não foi dessa vez') + '</b>' +
    '<div style="margin-top:4px">' + esc(q.answer) + '</div>' +
    (q.explain ? '<div class="why">' + esc(q.explain) + '</div>' : '') +
    '<div class="actions"><button class="btn small" data-act="speak" data-text="' + esc(q.speakAnswer || q.answer) + '">Ouvir</button></div></div>' +
    '<button class="btn primary" style="width:100%;margin-top:6px" id="qNext">' + (qz.i + 1 >= qz.items.length ? 'Ver resultado' : 'Próxima') + '</button>';
}

function answerQuiz(chosen) {
  if (qz.answered) return;
  const q = qz.items[qz.i];
  let ok = false, close = false;
  if (q.kind === 'mc') ok = chosen === q.answer;
  else {
    const a = norm(chosen), b = norm(q.answer);
    ok = a === b;
    if (!ok && a && b.length > 6 && lev(a, b) <= 1) { ok = true; close = true; }
  }
  qz.answered = true;
  qz.last = { ok, close, chosen };
  if (ok) qz.score++;
  else {
    qz.missed.push(q);
    const c = q.id && cards.find((x) => x.id === q.id);
    if (c && c.due > Date.now()) { c.due = Date.now(); saveCards(); }
  }
  renderQuiz();
}

function onQuizClick(e) {
  const t = e.target;
  const act = t.closest('[data-act]');
  if (act) { if (act.dataset.act === 'speak') speak(act.dataset.text); return; }
  if (t.closest('#qLocal')) return startLocalQuiz();
  if (t.closest('#qAI')) return startAIQuiz();
  if (t.closest('#qExit')) { qz = { items: [], i: 0, score: 0, missed: [], answered: false, loading: false, title: '' }; renderQuiz(); return; }
  if (t.closest('#qNext')) { qz.i++; qz.answered = false; qz.last = null; renderQuiz(); return; }
  if (t.closest('#check')) { const v = $('#typed').value.trim(); if (v) answerQuiz(v); return; }
  const o = t.closest('[data-opt]');
  if (o && !qz.answered) answerQuiz(qz.items[qz.i].options[+o.dataset.opt]);
}

/* ---------------- Lista de cartões ---------------- */

let cardFilter = '';

function renderCards() {
  const el = $('#cardsBody');
  const f = norm(cardFilter);
  const list = cards.slice().sort((a, b) => b.created - a.created).filter((c) => !f || norm(c.en).includes(f) || norm(c.pt).includes(f));
  el.innerHTML = '<h2>Meus cartões</h2>' +
    '<input class="field" id="cardSearch" placeholder="Buscar..." value="' + esc(cardFilter) + '">' +
    '<details class="box"><summary>Adicionar cartão manualmente</summary>' +
    '<label class="lbl">Inglês</label><input class="field" id="newEn" placeholder="e.g. I woke up late">' +
    '<label class="lbl">Português (deixe vazio para a IA traduzir)</label><input class="field" id="newPt" placeholder="Acordei tarde">' +
    '<div class="row" style="margin-top:10px"><button class="btn primary" id="addCard">Adicionar</button></div></details>' +
    (list.length ? list.map((c) => '<div class="item"><div class="txt"><div class="en">' + esc(c.en) + '</div><div class="pt" style="margin:2px 0 0">' + esc(c.pt) + '</div>' +
      (c.note ? '<div class="meta">' + esc(c.note) + '</div>' : '') +
      '<div class="meta">' + esc(c.kind) + ' - ' + (c.due <= Date.now() ? 'para revisar' : 'próxima revisão em ' + Math.max(1, Math.round((c.due - Date.now()) / DAY)) + ' d') + '</div></div>' +
      '<div class="row" style="flex-direction:column;gap:6px"><button class="btn small" data-act="speak" data-text="' + esc(c.en) + '">Ouvir</button><button class="btn small danger" data-del="' + c.id + '">Apagar</button></div></div>').join('')
      : '<p class="muted">' + (cards.length ? 'Nada encontrado.' : 'Ainda não há cartões. Converse na aba Conversa para criar alguns.') + '</p>');
  const s = $('#cardSearch');
  if (cardFilter) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
}

async function onCardsClick(e) {
  const t = e.target;
  const act = t.closest('[data-act]');
  if (act) { if (act.dataset.act === 'speak') speak(act.dataset.text); return; }
  const del = t.closest('[data-del]');
  if (del) { cards = cards.filter((c) => c.id !== del.dataset.del); saveCards(); renderCards(); toast('Cartão apagado'); return; }
  if (t.closest('#addCard')) {
    const en = $('#newEn').value.trim();
    let pt = $('#newPt').value.trim();
    if (!en) { toast('Escreva a frase em inglês'); return; }
    const btn = t.closest('#addCard');
    if (!pt) {
      btn.disabled = true; btn.textContent = 'Traduzindo...';
      try {
        const r = await callAI('Translate the English text to Brazilian Portuguese. Respond with ONLY JSON: {"pt":"..."}', [{ role: 'user', content: en }]);
        pt = String(r.pt || '');
      } catch (err) { toast(friendlyError(err)); btn.disabled = false; btn.textContent = 'Adicionar'; return; }
    }
    const n = addCards([{ en, pt, kind: 'manual' }]);
    toast(n ? 'Cartão adicionado' : 'Esse cartão já existe');
    renderCards();
  }
}

/* ---------------- Ajustes ---------------- */

let installEvt = null;

function renderSettings() {
  const el = $('#settingsBody');
  const p = settings.provider;
  const voices = getVoices();
  const sw = (id, label, hint) => '<div class="sw"><div><div>' + label + '</div>' + (hint ? '<div class="muted small">' + hint + '</div>' : '') + '</div><input type="checkbox" id="' + id + '"' + (settings[id] ? ' checked' : '') + '></div>';
  el.innerHTML = '<h2>IA</h2>' +
    '<label class="lbl">Provedor (os dois têm camada gratuita)</label>' +
    '<select class="field" id="provider"><option value="gemini"' + (p === 'gemini' ? ' selected' : '') + '>Google Gemini</option><option value="groq"' + (p === 'groq' ? ' selected' : '') + '>Groq</option></select>' +
    '<label class="lbl">Chave da API</label><input class="field" id="apiKey" type="password" autocomplete="off" placeholder="Cole sua chave aqui" value="' + esc(settings.keys[p]) + '">' +
    '<p class="muted small">' + (p === 'gemini'
      ? 'Crie grátis em <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>.'
      : 'Crie grátis em <a href="https://console.groq.com/keys" target="_blank" rel="noopener">console.groq.com/keys</a>.') +
    ' A chave fica só neste aparelho.</p>' +
    '<label class="lbl">Modelo</label><input class="field" id="model" autocapitalize="off" spellcheck="false" value="' + esc(settings.models[p]) + '">' +
    '<div class="row" style="margin-top:10px"><button class="btn" id="testBtn">Testar conexão</button><button class="btn small" id="resetModel">Modelo padrão</button></div>' +
    '<h2>Estudo</h2>' +
    '<label class="lbl">Seu nível de inglês</label><select class="field" id="level">' + ['A2', 'B1', 'B2', 'C1'].map((l) => '<option' + (settings.level === l ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
    sw('autoSave', 'Salvar cartões automaticamente', 'Correções e vocabulário viram flashcards sozinhos') +
    sw('autoSpeak', 'Ler a resposta do tutor em voz alta') +
    sw('autoSend', 'Enviar ao terminar de falar', 'Se estiver desligado, você confere o texto e toca em enviar') +
    '<h2>Voz</h2>' +
    '<label class="lbl">Voz em inglês</label><select class="field" id="voice"><option value="">Automática</option>' + voices.map((v) => '<option value="' + esc(v.voiceURI) + '"' + (settings.voiceURI === v.voiceURI ? ' selected' : '') + '>' + esc(v.name + ' (' + v.lang + ')') + '</option>').join('') + '</select>' +
    '<label class="lbl">Velocidade: <span id="rateVal">' + Number(settings.rate).toFixed(2) + '</span></label><input type="range" id="rate" min="0.5" max="1.2" step="0.05" value="' + settings.rate + '" style="width:100%">' +
    '<div class="row" style="margin-top:8px"><button class="btn small" id="voiceTest">Testar voz</button></div>' +
    '<h2>Dados</h2><p class="muted small">Tudo fica no navegador deste celular. Se limpar os dados do Chrome, os cartões somem. Faça backup de vez em quando.</p>' +
    '<div class="row"><button class="btn" id="exportBtn">Exportar backup</button><button class="btn" id="importBtn">Importar backup</button><input type="file" id="importFile" accept="application/json" hidden></div>' +
    '<div class="row" style="margin-top:10px"><button class="btn danger small" id="clearChat">Limpar conversa</button></div>' +
    (installEvt ? '<div class="row" style="margin-top:14px"><button class="btn primary" id="installBtn">Instalar o app na tela inicial</button></div>' : '') +
    '<p class="muted small" style="margin-top:16px">Dica: o reconhecimento de voz às vezes corrige sua gramática sozinho. Se quiser ver seus erros de verdade, confira o texto antes de enviar ou escreva à mão de vez em quando.</p>';
}

function onSettingsEvent(e) {
  const t = e.target;
  if (e.type === 'change' || e.type === 'input') {
    if (t.id === 'provider') { settings.provider = t.value; saveSettings(); renderSettings(); return; }
    if (t.id === 'apiKey') { settings.keys[settings.provider] = t.value.trim(); saveSettings(); return; }
    if (t.id === 'model') { settings.models[settings.provider] = t.value.trim(); saveSettings(); return; }
    if (t.id === 'level') { settings.level = t.value; saveSettings(); return; }
    if (t.id === 'voice') { settings.voiceURI = t.value; saveSettings(); return; }
    if (t.id === 'rate') { settings.rate = +t.value; $('#rateVal').textContent = (+t.value).toFixed(2); saveSettings(); return; }
    if (['autoSave', 'autoSpeak', 'autoSend'].includes(t.id)) { settings[t.id] = t.checked; saveSettings(); return; }
    if (t.id === 'importFile' && t.files[0]) importBackup(t.files[0]);
    return;
  }
  if (e.type === 'click') {
    if (t.closest('#testBtn')) testConnection(t.closest('#testBtn'));
    else if (t.closest('#resetModel')) { settings.models[settings.provider] = DEFAULTS.models[settings.provider]; saveSettings(); renderSettings(); }
    else if (t.closest('#voiceTest')) speak('Hi! This is how I will sound. Tell me about your day.');
    else if (t.closest('#exportBtn')) exportBackup();
    else if (t.closest('#importBtn')) $('#importFile').click();
    else if (t.closest('#clearChat')) { if (confirm('Apagar o histórico da conversa? Seus cartões não serão apagados.')) { history = []; saveHistory(); toast('Conversa limpa'); } }
    else if (t.closest('#installBtn')) { installEvt.prompt(); installEvt = null; }
  }
}

async function testConnection(btn) {
  btn.disabled = true; const old = btn.textContent; btn.textContent = 'Testando...';
  try {
    const r = await callAI('Respond with ONLY this JSON: {"ok":true}', [{ role: 'user', content: 'ping' }]);
    toast(r && r.ok ? 'Conexão funcionando!' : 'Conectou, mas a resposta veio diferente');
  } catch (e) { toast(friendlyError(e)); }
  btn.disabled = false; btn.textContent = old;
}

function exportBackup() {
  const s = Object.assign({}, settings, { keys: { gemini: '', groq: '' } });
  const blob = new Blob([JSON.stringify({ app: 'speak-up', version: 1, exported: new Date().toISOString(), settings: s, cards, history: history.slice(-60) }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'speak-up-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Backup salvo (sem a chave da API)');
}

function importBackup(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const d = JSON.parse(fr.result);
      if (d.app !== 'speak-up' || !Array.isArray(d.cards)) throw new Error('x');
      const before = cards.length;
      addCards(d.cards.map((c) => c));
      // restaura o agendamento dos cartões importados
      d.cards.forEach((c) => { const m = cards.find((x) => norm(x.en) === norm(c.en)); if (m && c.due) Object.assign(m, { due: c.due, interval: c.interval, ease: c.ease, reps: c.reps, lapses: c.lapses, created: c.created || m.created }); });
      saveCards(); renderCards();
      toast((cards.length - before) + ' cartões importados');
    } catch (e) { toast('Esse arquivo não parece um backup do Speak Up'); }
  };
  fr.readAsText(file);
}

/* ---------------- Navegação e inicialização ---------------- */

function switchTab(name) {
  currentTab = name;
  $$('.tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + name));
  $$('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'chat') renderChat();
  else if (name === 'review') renderReview();
  else if (name === 'quiz') renderQuiz();
  else if (name === 'cards') renderCards();
  else if (name === 'settings') renderSettings();
}

function init() {
  $('#tabbar').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (b) switchTab(b.dataset.tab); });
  $('#chat').addEventListener('click', (e) => {
    if (e.target.closest('#startBtn')) return startConversation();
    if (e.target.closest('#goSettings')) return switchTab('settings');
    onChatClick(e);
  });
  $('#reviewBody').addEventListener('click', onReviewClick);
  $('#quizBody').addEventListener('click', onQuizClick);
  $('#quizBody').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'typed') { const v = e.target.value.trim(); if (v && !qz.answered) answerQuiz(v); } });
  $('#cardsBody').addEventListener('click', onCardsClick);
  $('#cardsBody').addEventListener('input', (e) => { if (e.target.id === 'cardSearch') { cardFilter = e.target.value; renderCards(); } });
  ['click', 'change', 'input'].forEach((ev) => $('#settingsBody').addEventListener(ev, onSettingsEvent));

  $('#micBtn').addEventListener('click', toggleMic);
  $('#sendBtn').addEventListener('click', sendFromInput);
  $('#input').addEventListener('input', autosize);
  $('#input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); sendFromInput(); } });

  if (window.speechSynthesis) speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', () => { if (currentTab === 'settings') renderSettings(); });

  if (window.visualViewport) {
    const base = window.innerHeight;
    visualViewport.addEventListener('resize', () => document.body.classList.toggle('kb-open', visualViewport.height < base - 150));
  }

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});

  updateBadge();
  renderChat();
}

document.addEventListener('DOMContentLoaded', init);
