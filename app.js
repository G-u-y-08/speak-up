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
// Chave para achar cartões repetidos: ignora maiúsculas, pontuação, "to"/artigos no começo, parênteses e flexões simples (-s, -ed, -ing).
const stemW = (w) => {
  if (w.length > 3 && /ies$/.test(w)) w = w.slice(0, -3) + 'y'; else if (w.length > 4 && /(ch|sh|x|ss|o)es$/.test(w)) w = w.slice(0, -2); else if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) w = w.slice(0, -1);
  return w.length > 4 && /ing$/.test(w) ? w.slice(0, -3) : w.length > 3 && /ed$/.test(w) ? w.slice(0, -2) : w;
};
const dupKey = (en) => norm(String(en || '').replace(/\([^)]*\)/g, ' ')).replace(/^(to|a|an|the)\s+/, '').split(' ').filter(Boolean).map(stemW).join(' ');

/* ---------- Formas da palavra (passado, plural, comparativo...) ---------- */
const SENSES_RULE = 'SENSES: translate idioms and expressions by their meaning, with the natural Brazilian Portuguese equivalent, never word for word (for example "night and day" is "o tempo todo" or "da água para o vinho", never "noite e dia"). If the item has more than one common meaning, put up to 3 in "pt" separated by "; ", most common first, with a 1 to 3 word clarification in parentheses when it helps, and in "note" write a short example of the second meaning, for example: Sentido 2: "The twins are night and day." (Os gêmeos são da água para o vinho.)';
const ALTS_RULE = 'ALTS: "alts" lists other English words or short phrases that could fill the blank in the example sentence "ex" instead of "en" without changing its meaning (true synonyms that fit that exact sentence, never merely related words), at most 3, separated by ", ", for example "danger, threat". Empty string if there is no example or no real alternative.';
const FORMS_RULE = 'FORMS: "forms" lists the other forms of the main word, in this exact format. Verb (also for a phrasal verb or expression built on a verb, using its main verb): "verbo: base · past · past participle · -ing", for example "verbo: go · went · gone · going", and for a regular verb "verbo regular: walk · walked · walked · walking". Noun: "substantivo: singular · plural", for example "substantivo: child · children" or "substantivo: book · books"; for an uncountable noun "substantivo: advice · (incontável)". Adjective: "adjetivo: base · comparative · superlative", for example "adjetivo: good · better · best" or "adjetivo: beautiful · more beautiful · most beautiful". Adverb with forms: "advérbio: well · better · best". Use the part of speech that matches the meaning given. If the item is a full sentence, or the word has no forms (a preposition, a conjunction, a fixed expression with no verb), "forms" is an empty string. Do not invent forms; if you are not sure, leave it empty.';
const FORM_LABELS = { 'verbo': ['infinitivo', 'passado', 'particípio', '-ing'], 'verbo regular': ['infinitivo', 'passado', 'particípio', '-ing'], 'substantivo': ['singular', 'plural'], 'adjetivo': ['', 'comparativo', 'superlativo'], 'advérbio': ['', 'comparativo', 'superlativo'] };
function formsParse(str) {
  const m = /^\s*(verbo regular|verbo|substantivo|adjetivo|advérbio)\s*:\s*(.+)$/i.exec(String(str || ''));
  if (!m) return null;
  return { type: m[1].toLowerCase(), list: m[2].split('·').map((x) => x.trim()).filter(Boolean) };
}
const SPK_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M3 10v4h4l5 4V6L7 10H3zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>';
const spkBtn = (text) => '<button class="spk" data-say="' + esc(text) + '" aria-label="Ouvir ' + esc(text) + '">' + SPK_ICON + '</button>';
function formsHTML(str) {
  const f = formsParse(str);
  if (!str) return '';
  if (!f) return '<div class="pt"><span class="lab">Formas</span> ' + esc(str) + '</div>';
  const lab = FORM_LABELS[f.type] || [];
  const isVerb = f.type.indexOf('verbo') === 0;
  const items = f.list.map((x, i) => ({ text: x, label: lab[i] || '' }));
  if (isVerb && items.length) items.push({ text: 'will ' + items[0].text, label: 'futuro' });
  const say = (x) => x.replace(/\([^)]*\)/g, '').trim();
  const all = items.map((x) => say(x.text)).filter(Boolean);
  return '<div class="forms"><div class="lab">' + esc(f.type === 'verbo regular' ? 'Verbo regular' : f.type.charAt(0).toUpperCase() + f.type.slice(1)) + '</div><div class="fmrow">' +
    items.map((x) => '<span class="fm"><span><b>' + esc(x.text) + '</b>' + (x.label ? ' <span class="muted">' + x.label + '</span>' : '') + '</span>' + (say(x.text) ? spkBtn(say(x.text)) : '') + '</span>').join('') +
    (all.length > 1 ? '<button class="btn small" data-sayall="' + esc(all.join('|')) + '">Ouvir todas</button>' : '') + '</div></div>';
}
// para buscas: ignora maiúsculas e acentos ("nao" acha "não")
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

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
  keys: { gemini: '', groq: '', custom: '' },
  models: { gemini: 'gemini-3.5-flash-lite', groq: 'llama-3.3-70b-versatile', custom: '' },
  geminiBackup: 'gemini-3.1-flash-lite',
  customUrl: '',
  fallback: true,
  level: 'B1',
  voiceURI: '',
  rate: 0.9,
  autoSpeak: true,
  autoSave: true,
  autoSend: false,
  stt: 'auto',
  sttWords: 'Fortaleza, Ceará',
  theme: 'auto',
  fontScale: 1,
  newPerSession: 15,
  retireReturn: 12   // meses até um cartão aposentado voltar para a revisão (0 = nunca)
};

let settings = Object.assign({}, DEFAULTS, LS.get('su_settings', {}));
settings.keys = Object.assign({}, DEFAULTS.keys, settings.keys || {});
settings.models = Object.assign({}, DEFAULTS.models, settings.models || {});
// Migração: versões antigas usavam o apelido "flash-latest", que hoje aponta para modelos
// que pensam muito antes de responder (lentos). Troca pelos modelos rápidos, se você não mudou.
if (!settings.v || settings.v < 2) {
  if (settings.models.gemini === 'gemini-flash-latest') settings.models.gemini = DEFAULTS.models.gemini;
  if (settings.geminiBackup === 'gemini-flash-lite-latest') settings.geminiBackup = DEFAULTS.geminiBackup;
  settings.v = 2;
  LS.set('su_settings', settings);
}
// Tema (automático, escuro, claro) e tamanho da letra
function applyLook() {
  const th = ['auto', 'dark', 'light'].includes(settings.theme) ? settings.theme : 'auto';
  document.documentElement.dataset.theme = th;
  const fs = Math.min(1.5, Math.max(0.85, Number(settings.fontScale) || 1));
  document.documentElement.style.fontSize = (16 * fs) + 'px';
  const light = th === 'light' || (th === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', light ? '#f5f7fb' : '#0f1420');
}
applyLook();
const GEMINI_LAST_RESORT = 'gemini-flash-lite-latest';
let cards = LS.get('su_cards', []);
let history = LS.get('su_history', []);
let errorsLog = LS.get('su_errors', []);
let stats = LS.get('su_stats', { days: [], lastBackup: 0, since: Date.now() });
let scenarioKey = LS.get('su_scenario', 'free');
const saveErrors = () => LS.set('su_errors', errorsLog.slice(-300));
const saveStats = () => LS.set('su_stats', stats);
let busy = false;
let currentTab = 'chat';
let lastUsed = '', lastModel = '';

const saveSettings = () => LS.set('su_settings', settings);
const saveCards = () => { LS.set('su_cards', cards); updateBadge(); };
const saveHistory = () => LS.set('su_history', history.slice(-60));

/* ---------------- Diferenças entre textos (vermelho e verde) ---------------- */

const wordKey = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, '');

// Compara palavra por palavra. Devolve o texto de "a" com o que sumiu em vermelho
// e o texto de "b" com o que entrou em verde. Pontuação e maiúsculas não contam.
function isAltAnswer(c, t) {
  const k = dupKey(t || '');
  if (!k || !c.alts) return false;
  return String(c.alts).split(/[,;/]/).some((x) => dupKey(x) === k);
}
function diffHTML(a, b) {
  const A = String(a || '').split(/\s+/).filter(Boolean);
  const B = String(b || '').split(/\s+/).filter(Boolean);
  const ka = A.map(wordKey), kb = B.map(wordKey);
  const n = A.length, m = B.length;
  const markA = new Array(n).fill(false), markB = new Array(m).fill(false);
  if (n * m <= 60000) {
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = ka[i] && ka[i] === kb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (ka[i] && ka[i] === kb[j]) { i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { markA[i] = true; i++; }
      else { markB[j] = true; j++; }
    }
    while (i < n) { markA[i++] = true; }
    while (j < m) { markB[j++] = true; }
  }
  const draw = (T, M, cls) => T.map((t, i) => (M[i] && wordKey(t) ? '<span class="' + cls + '">' + esc(t) + '</span>' : esc(t))).join(' ');
  const changed = markA.some((x, i) => x && ka[i]) || markB.some((x, i) => x && kb[i]);
  return { a: draw(A, markA, 'dr'), b: draw(B, markB, 'dg'), changed };
}

/* ---------------- IA ---------------- */

const LEVEL_HINT = {
  A2: 'A2 (elementary): very simple words and short sentences.',
  B1: 'B1 (intermediate): everyday vocabulary, clear sentences.',
  B2: 'B2 (upper intermediate): natural everyday English, some idioms.',
  C1: 'C1 (advanced): rich, natural, native-like English.'
};

const SCENARIOS = {
  free: { label: 'Conversa livre', who: 'Tutor', desc: 'Falar sobre o seu dia.', system: '',
    opener: '(The learner just opened the app. Greet them in one short sentence and ask how their day is going. Leave corrections empty and natural empty.)' },
  anamnese: { label: 'Anamnese (médico e paciente)', who: 'Paciente', desc: 'Você é o médico e a IA é o paciente.',
    system: 'ROLE-PLAY: you play a patient with a plausible, common condition that you choose yourself and NEVER name. The learner is the doctor taking a medical history in English. In "reply" stay fully in character as the patient: short, natural answers, giving information only when asked, like a real patient (lay words, not medical jargon). Still correct the learner\'s English as usual, and prefer clinical vocabulary and history-taking phrases ("How long have you had...", "Does it radiate...") in vocab. Keep "reply" to 1 to 3 short sentences; you do not need to end it with a question.',
    opener: '(Start the role-play now. You are the patient who just walked into the doctor\'s office. Say a short greeting and state your main complaint in lay words, in character. Leave corrections empty and natural empty.)' },
  caso: { label: 'Apresentar caso clínico', who: 'Preceptor', desc: 'Você apresenta um caso e o preceptor pergunta.',
    system: 'ROLE-PLAY: you are an attending physician on morning rounds. The learner is a medical student presenting a clinical case in English (identification, chief complaint, history, exam, assessment, plan). In "reply" react as the attending: one brief comment and ONE clinical question (differential, next test, treatment). Still correct the learner\'s English as usual, and put presentation phrases and medical terms in vocab.',
    opener: '(Start the role-play now. You are the attending on rounds. Greet the student in one short sentence and ask them to present their patient. Leave corrections empty and natural empty.)' },
  explicar: { label: 'Explicar para o paciente', who: 'Paciente', desc: 'Explicar diagnóstico e exames em linguagem simples.',
    system: 'ROLE-PLAY: you are a patient with no medical training. The learner is a doctor explaining a diagnosis, an exam or a treatment in English. In "reply" react as the patient: say what you did not understand or ask a worried, simple question. Still correct the learner\'s English as usual, and in vocab give plain-language ways to say medical things.',
    opener: '(Start the role-play now. You are a patient waiting for test results. Greet the doctor in one short sentence and ask what the results mean, in lay words. Leave corrections empty and natural empty.)' },
  residencia: { label: 'Entrevista de residência', who: 'Entrevistador', desc: 'Entrevista formal, a IA é o entrevistador.',
    system: 'ROLE-PLAY: you are the program director interviewing the learner for a medical residency position. In "reply" act as the interviewer: a brief reaction and ONE typical interview question (motivation, strengths, a difficult situation, why this specialty). Still correct the learner\'s English as usual, and put formal interview phrases in vocab.',
    opener: '(Start the role-play now. You are the interviewer. Welcome the candidate in one short sentence and ask the first question, for example to introduce themselves. Leave corrections empty and natural empty.)' },
  viagem: { label: 'Viagem (aeroporto, hotel, restaurante)', who: 'Atendente', desc: 'Situações do dia a dia fora do país.',
    system: 'ROLE-PLAY: you play staff in everyday travel situations (airport check-in, hotel front desk, restaurant, taxi). Start in one situation and move to another after a few turns. In "reply" speak as the staff member, naturally and briefly. Still correct the learner\'s English as usual, and put useful travel phrases in vocab.',
    opener: '(Start the role-play now. You are an airport check-in agent. Greet the traveler in one short sentence and ask for their passport and destination. Leave corrections empty and natural empty.)' }
};
const currentScenario = () => SCENARIOS[scenarioKey] || SCENARIOS.free;

const ERROR_TYPES = { tense: 'Tempo verbal', preposition: 'Preposição', article: 'Artigo', word_choice: 'Escolha de palavra', word_order: 'Ordem das palavras', agreement: 'Concordância', plural: 'Plural e contáveis', other: 'Outros' };
const errType = (t) => (ERROR_TYPES[t] ? t : 'other');

const dayKey = (d) => { const x = d || new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
function markStudied() {
  const k = dayKey();
  if (!stats.days.includes(k)) { stats.days.push(k); stats.days = stats.days.slice(-400); saveStats(); }
}
function streakDays() {
  const set = new Set(stats.days);
  const d = new Date();
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);   // ainda dá tempo de estudar hoje
  let n = 0;
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function tutorSystem() {
  return [
    'You are a warm, encouraging English conversation tutor for a Brazilian Portuguese speaker.',
    'Learner level: ' + (LEVEL_HINT[settings.level] || LEVEL_HINT.B1),
    'The learner talks about their day and life. Keep the conversation going naturally.',
    'The learner message may come from speech recognition, so ignore capitalization and punctuation problems. Only correct real language mistakes: wrong tense, wrong preposition, wrong word, unnatural phrasing, missing articles.',
    'The learner may drop a Portuguese word or phrase into the message when they do not know the English word (for example: "I opened the janela", or "I do not know how to say this word in English, janela"). Treat that as a vocabulary gap: use the context to find the English word that fits, list it in "gaps", and use it in the corrected and natural texts. If the Portuguese word was used as a stand-in inside a sentence, replace it in place with the English word. If the learner asked how to say it, keep their sentence in "corrected_full" and teach the word in your reply.',
    'WORD LOOKUP: if the learner message is only one to three words or a short phrase with no sentence around it (for example "cunning", "to run out of", "pegar no pé"), they want to know what it means, so do NOT treat it as a conversation turn to correct. Set corrected_full and natural to empty strings and corrections to an empty array. For an English word, put it in vocab with "en" as the word itself, "pt" as its main meanings in Brazilian Portuguese (up to 3 separated by semicolons, most common first, with a short nuance in parentheses when it matters, such as a negative or formal tone), and an example sentence with its translation. For a Portuguese word or phrase, put it in gaps with the best English equivalent. In "reply", add a short note about how it is used (register, a common collocation, or a similar word) and ask the learner to try a sentence with it.',
    (currentScenario().system ? currentScenario().system : ''),
    'Respond with ONLY a JSON object, no markdown, with exactly these keys:',
    '{',
    ' "corrected_full": "the learner\'s COMPLETE message with only the mistakes fixed, keeping their own words, order and meaning. Never summarize, shorten or skip anything (empty string only if the message was just a greeting)",',
    ' "natural": "the COMPLETE message rewritten the way a native speaker would naturally say it. Keep every idea and every sentence, in the same order. Never summarize or shorten it: if the learner said 5 sentences, write 5 sentences (empty string only if the message was just a greeting)",',
    ' "natural_pt": "tradução completa em português do Brasil da versão natural",',
    ' "corrections": [ { "original": "the learner\'s wrong sentence, as they said it", "corrected": "that same sentence fixed, keeping what the learner MEANT (if you cannot tell what they meant, do not guess: put a short question in why)", "corrected_pt": "tradução da frase corrigida para português do Brasil", "native": "how a native speaker would say that same idea, taken from your natural version (the matching part of it, a full sentence)", "native_pt": "tradução natural de native para português do Brasil, pelo sentido e não palavra por palavra", "why": "explicação curta em português do Brasil (1 frase) do que estava errado", "type": "one of: tense, preposition, article, word_choice, word_order, agreement, plural, other" } ],',
    ' "gaps": [ { "pt": "the Portuguese word or phrase the learner used", "en": "the English word or phrase that fits the context", "example": "one short English example sentence", "example_pt": "tradução do exemplo", "forms": "see FORMS", "alts": "see ALTS" } ],',
    ' "reply": "your reply in English, 1 to 3 short sentences, reacting to what they said and ending with ONE follow-up question",',
    ' "reply_pt": "tradução em português do Brasil da sua resposta",',
    ' "vocab": [ { "en": "useful word or chunk from the natural version", "pt": "tradução em português do SENTIDO que tem nessa conversa", "example": "short example sentence in English, about the learner\'s own situation when possible", "example_pt": "tradução do exemplo", "forms": "see FORMS", "alts": "see ALTS" } ]',
    '}',
    'Rules: corrections is an empty array if there are no real mistakes, and gaps is an empty array if the learner used no Portuguese words. Give at most 3 corrections, at most 3 gaps and at most 4 vocab items. Do not repeat gap words in vocab. Prefer useful phrases and collocations over single easy words. Write explanations in Brazilian Portuguese. Your reply must match the learner level. Flashcard quality: every item in corrections, gaps and vocab becomes a flashcard that will be studied later WITHOUT the conversation, so it must make sense on its own. Vocab items should be natural chunks of 2 to 5 words with their preposition or verb (for example "wake up late", "be in a hurry"), never isolated easy words, never a whole sentence, and never a word that is already in the learner\'s own message spelled correctly. The Portuguese must be the natural translation of that exact chunk, not a literal word-by-word one. Always include an example and its translation. ' + FORMS_RULE + ' ' + ALTS_RULE + ' ' + SENSES_RULE + ' Fill "forms" and "alts" for every gaps and vocab item.'
  ].join('\n');
}

const PROVIDER_NAMES = { gemini: 'Gemini', groq: 'Groq', custom: 'o outro provedor' };

function friendlyError(e) {
  const m = String(e && e.message || e);
  if (m === 'NO_KEY') return 'Falta a chave da API. Vá em Ajustes e cole sua chave.';
  if (m.startsWith('HTTP_429')) return 'Você bateu o limite gratuito por agora. Espere um minuto e tente de novo (ou volte amanhã se o limite diário acabou).';
  if (/^HTTP_(500|502|503|504)/.test(m)) return 'O servidor da IA está sobrecarregado agora (alta demanda). Tente de novo em instantes.';
  if (m === 'TIMEOUT') return 'A IA demorou demais para responder. Tente de novo.';
  if (m.startsWith('HTTP_401') || m.startsWith('HTTP_403')) return 'A chave foi recusada. Confira se copiou inteira, sem espaços, e se é do provedor certo.';
  if (m.startsWith('HTTP_400') && /api key|key not valid|API_KEY/i.test(m)) return 'A chave parece inválida. Confira se copiou inteira, sem espaços.';
  if (m.startsWith('HTTP_404')) return 'Esse modelo não foi encontrado. Troque o nome do modelo em Ajustes.';
  if (m === 'BLOCKED') return 'A IA bloqueou essa resposta. Tente falar de outro jeito.';
  if (m === 'BAD_JSON') return 'A IA respondeu num formato estranho. Tente de novo.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão com a internet (ou o provedor bloqueia chamadas feitas pelo navegador). Verifique e tente de novo.';
  return 'Erro: ' + m.replace(/^HTTP_\d+:?\s*/, '').slice(0, 220);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const activeAborts = new Set();
let cancelFlag = false;

async function fetchT(url, opts, ms) {
  const c = new AbortController();
  activeAborts.add(c);
  const id = setTimeout(() => { c.timedOut = true; c.abort(); }, ms || 45000);
  try { return await fetch(url, Object.assign({}, opts, { signal: c.signal })); }
  catch (e) { if (e && e.name === 'AbortError') throw new Error(c.timedOut ? 'TIMEOUT' : 'CANCELLED'); throw e; }
  finally { clearTimeout(id); activeAborts.delete(c); }
}

function cancelRequests() {
  cancelFlag = true;
  activeAborts.forEach((c) => { try { c.abort(); } catch (e) { /* ignore */ } });
}

// Texto de status ("pensando... 12s") que aparece enquanto a IA responde
let statusBase = 'pensando...', statusT0 = 0, statusTimer = null;
function renderStatus() {
  const el = $('#thinking .stxt');
  if (el) el.textContent = statusBase + ' (' + Math.round((Date.now() - statusT0) / 1000) + 's)';
}
function setStatus(t) { statusBase = t; renderStatus(); }
function startStatusTimer() {
  statusBase = 'pensando...'; statusT0 = Date.now();
  clearInterval(statusTimer); statusTimer = setInterval(renderStatus, 1000);
}
function stopStatusTimer() { clearInterval(statusTimer); statusTimer = null; }

function hasKey(p) {
  if (!(settings.keys[p] || '').trim()) return false;
  if (p === 'custom') return !!((settings.customUrl || '').trim() && (settings.models.custom || '').trim());
  return true;
}

// Lista de tentativas em ordem: o provedor escolhido (e o modelo reserva do Gemini),
// depois os outros provedores que tiverem chave, se a troca automática estiver ligada.
function attemptList() {
  const order = [settings.provider].concat(['gemini', 'groq', 'custom'].filter((p) => p !== settings.provider));
  const list = [];
  order.forEach((p, idx) => {
    if (!hasKey(p)) return;
    if (idx > 0 && !settings.fallback) return;
    const models = [settings.models[p]];
    if (p === 'gemini') { if (settings.geminiBackup) models.push(settings.geminiBackup); models.push(GEMINI_LAST_RESORT); }
    const seen = new Set();
    models.forEach((m) => { m = (m || '').trim(); if (m && !seen.has(m)) { seen.add(m); list.push({ p, model: m }); } });
  });
  return list;
}

const retrySame = (e) => /^HTTP_(429|500|502|503|504)/.test(String(e && e.message)) || /^(TIMEOUT|BAD_JSON)$/.test(String(e && e.message)) || /Failed to fetch|NetworkError|Load failed/i.test(String(e && e.message));

// "check" (opcional) valida a resposta; se vier vazia ou incompleta, conta como falha e tenta de novo.
async function callAI(system, messages, check, opts) {
  const say = (t) => { if (!(opts && opts.quiet)) setStatus(t); };   // chamadas em segundo plano não mexem no indicador da conversa
  const list = attemptList();
  if (!list.length) throw new Error('NO_KEY');
  cancelFlag = false;   // um cancelamento antigo não pode derrubar a próxima chamada
  const t0 = Date.now();
  const budget = (opts && opts.budget) || 90000, tmo = opts && opts.timeout;   // chamadas rápidas (quiz) desistem antes
  let firstErr = null;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let t = 0; t < 2; t++) {
      if (cancelFlag) throw new Error('CANCELLED');
      try {
        const out = await callOne(a.p, a.model, system, messages, tmo);
        if (check && !check(out)) throw new Error('BAD_JSON');
        lastUsed = a.p; lastModel = a.model;
        return out;
      } catch (e) {
        if (String(e && e.message) === 'CANCELLED') throw e;
        if (!firstErr) firstErr = e;
        if (Date.now() - t0 > budget) break;
        if (t === 0 && retrySame(e)) { say(PROVIDER_NAMES[a.p] + ' está ocupado, tentando de novo...'); await sleep(1500); continue; }
        break;
      }
    }
    if (Date.now() - t0 > budget) break;
    const nx = list[i + 1];
    if (nx) say(nx.p === a.p ? 'Tentando o modelo reserva...' : 'Trocando para ' + PROVIDER_NAMES[nx.p] + '...');
  }
  throw firstErr;
}

function chatUrl(p) {
  if (p === 'groq') return 'https://api.groq.com/openai/v1/chat/completions';
  let u = (settings.customUrl || '').trim().replace(/\/+$/, '');
  if (!/\/chat\/completions$/.test(u)) u += '/chat/completions';
  return u;
}

async function callOne(p, model, system, messages, timeoutMs) {
  const key = (settings.keys[p] || '').trim();
  let text = '';
  if (p === 'gemini') {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key);
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })),
      generationConfig: { temperature: 0.7, responseMimeType: 'application/json' }
    };
    const r = await fetchT(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs);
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
    const r = await fetchT(chatUrl(p), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body)
    }, timeoutMs);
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
    corrected_full: s(o.corrected_full),
    corrections: Array.isArray(o.corrections) ? o.corrections.filter((c) => c && c.corrected).slice(0, 4).map((c) => ({ original: s(c.original), corrected: s(c.corrected), corrected_pt: s(c.corrected_pt), native: s(c.native), native_pt: s(c.native_pt), why: s(c.why), type: errType(s(c.type)) })) : [],
    gaps: Array.isArray(o.gaps) ? o.gaps.filter((g) => g && g.pt && g.en).slice(0, 4).map((g) => ({ pt: s(g.pt), en: s(g.en), example: s(g.example), example_pt: s(g.example_pt), forms: s(g.forms).trim(), alts: s(g.alts).trim() })) : [],
    natural: s(o.natural), natural_pt: s(o.natural_pt),
    reply: s(o.reply), reply_pt: s(o.reply_pt),
    vocab: Array.isArray(o.vocab) ? o.vocab.filter((v) => v && v.en && v.pt).slice(0, 5).map((v) => ({ en: s(v.en), pt: s(v.pt), example: s(v.example), example_pt: s(v.example_pt), forms: s(v.forms).trim(), alts: s(v.alts).trim() })) : []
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
let recorder = null, recording = false, transcribing = false;
let speechLang = 'en-US';

function getVoices() {
  try { return (window.speechSynthesis && speechSynthesis.getVoices() || []).filter((v) => /^en/i.test(v.lang)); } catch (e) { return []; }
}
function pickVoice() {
  const vs = getVoices();
  return vs.find((v) => v.voiceURI === settings.voiceURI) || vs.find((v) => /en[-_]US/i.test(v.lang)) || vs[0] || null;
}
function speak(text, rate, onend) {
  let done = false;
  const fin = () => { if (done) return; done = true; if (onend) onend(); };
  if (!('speechSynthesis' in window)) { toast('Este navegador não lê em voz alta'); fin(); return; }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    u.lang = v ? v.lang : 'en-US';
    if (v) u.voice = v;
    u.rate = rate || settings.rate || 0.9;
    if (onend) { u.onend = fin; u.onerror = fin; setTimeout(fin, Math.min(60000, 4000 + String(text).length * 120)); }   // garantia se o navegador não avisar o fim
    speechSynthesis.speak(u);
  } catch (e) { fin(); }
}

function updateLangBtn() {
  const lb = $('#langBtn');
  if (!lb) return;
  const m = sttMode();
  lb.hidden = !(m === 'browser' || m === 'need-key');
  lb.textContent = speechLang === 'pt-BR' ? 'PT' : 'EN';
  lb.classList.toggle('pt', speechLang === 'pt-BR');
}

function toggleLang() {
  speechLang = speechLang === 'en-US' ? 'pt-BR' : 'en-US';
  updateLangBtn();
  toast(speechLang === 'pt-BR' ? 'Microfone ouvindo em português' : 'Microfone ouvindo em inglês');
  if (micWanted && rec) { try { rec.stop(); } catch (e) { /* ignore */ } }   // o onend reinicia já no novo idioma
}

function setMicUI() {
  updateLangBtn();
  const b = $('#micBtn');
  b.classList.toggle('on', micWanted || recording);
  b.classList.toggle('busy', transcribing);
  b.disabled = transcribing;
  $('#input').placeholder = recording ? 'Gravando... toque no microfone quando terminar'
    : transcribing ? 'Transcrevendo o áudio...'
    : micWanted ? 'Ouvindo... toque no microfone para parar'
    : 'Fale ou escreva em inglês...';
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
  rec.lang = speechLang;
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  rec.onstart = () => { listening = true; setMicUI(); };
  rec.onresult = (e) => {
    let t = '';
    for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
    input.value = (micBase ? micBase + ' ' : '') + t.trim();
    autosize();
    if (hf) { clearTimeout(hfTimer); hfTimer = setTimeout(hfSend, 2500); }
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { micWanted = false; toast('Permita o microfone para este site (cadeado na barra do Chrome)'); if (hf) setHF(false); }
    else if (e.error === 'network') { micWanted = false; toast('O reconhecimento de voz precisa de internet'); if (hf) setHF(false); }
    else if (e.error !== 'no-speech' && e.error !== 'aborted') { micWanted = false; toast('Erro no microfone: ' + e.error); if (hf) setHF(false); }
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

function toggleBrowserMic() {
  if (!SR) { toast('Sem reconhecimento de voz aqui. Use o Chrome no Android.'); return; }
  if (micWanted) { stopMic(); return; }
  try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  micWanted = true; micRestarts = [];
  setMicUI();
  startRec();
}

// Qual reconhecimento de voz usar: Whisper (Groq) grava o áudio inteiro e transcreve
// depois que você toca para parar, então pausas para pensar não atrapalham.
function sttMode() {
  const m = settings.stt || 'auto';
  const canRecord = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  const canWhisper = !!(settings.keys.groq || '').trim() && canRecord;
  const canGemini = hasKey('gemini') && canRecord;
  if (m === 'browser') return 'browser';
  if (m === 'auto') return canWhisper ? 'whisper' : canGemini ? 'gemini' : 'browser';
  if (m === 'gemini') return canGemini ? 'gemini' : 'need-key';
  if (!canWhisper) return 'need-key';
  return m;
}
// Modos que gravam o áudio e transcrevem depois (Whisper do Groq ou Gemini)
const isRecMode = (m) => m === 'whisper' || m === 'whisper-en' || m === 'gemini';

function toggleMic() {
  if (hf) { setHF(false); return; }
  const mode = sttMode();
  if (mode === 'need-key') { toast('Falta a chave dessa opção de voz em Ajustes. Usando o microfone do navegador.'); return toggleBrowserMic(); }
  if (mode === 'browser') return toggleBrowserMic();
  return toggleRecorder(mode === 'whisper-en');
}

async function toggleRecorder(forceEn) {
  if (transcribing) return;
  if (recording && recorder) { try { recorder.stop(); } catch (e) { /* ignore */ } return; }
  try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { toast('Permita o microfone para este site (cadeado na barra do Chrome)'); return; }
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  const mime = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
  const chunks = [];
  const r = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  recorder = r;
  r.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  r.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    recording = false; setMicUI();
    if (r.discard) return;
    const blob = new Blob(chunks, { type: r.mimeType || mime || 'audio/webm' });
    if (blob.size < 1500) { toast('Não peguei áudio. Fale mais perto do microfone.'); return; }
    await transcribeAudio(blob, forceEn);
  };
  r.start();
  recording = true; setMicUI();
}

/* ---------------- Transcrição com o Gemini (sem precisar do Groq) ---------------- */

// Converte a gravação para WAV mono de 16 kHz: formato que o Gemini aceita com certeza e que fica pequeno.
async function blobToWav(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return blob;
  const ctx = new AC();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const n = buf.length, ch = buf.numberOfChannels, mono = new Float32Array(n);
    for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / ch; }
    const ratio = buf.sampleRate / 16000, outLen = Math.floor(n / ratio), pcm = new Int16Array(outLen);
    for (let i = 0; i < outLen; i++) {   // média das amostras de cada janela (filtro simples contra chiado ao reduzir a taxa)
      const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
      let sum = 0; for (let j = a; j < b && j < n; j++) sum += mono[j];
      const v = Math.max(-1, Math.min(1, sum / (b - a)));
      pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    const wav = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const str = (o, t) => { for (let i = 0; i < t.length; i++) wav.setUint8(o + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); wav.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, 16000, true);
    wav.setUint32(28, 32000, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); str(36, 'data'); wav.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) wav.setInt16(44 + i * 2, pcm[i], true);
    return new Blob([wav], { type: 'audio/wav' });
  } catch (e) { return blob; }   // se não der para converter, manda o áudio original
  finally { try { ctx.close(); } catch (e) { /* ignore */ } }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = () => reject(new Error('Não consegui ler o áudio'));
    fr.readAsDataURL(blob);
  });
}

async function geminiTranscribe(blob, plain) {
  const key = (settings.keys.gemini || '').trim();
  if (!key) throw new Error('NO_KEY');
  const wav = await blobToWav(blob);
  const mime = (wav.type || 'audio/webm').split(';')[0];
  const data = await blobToBase64(wav);
  const words = (settings.sttWords || '').trim();
  const prompt = plain
    ? 'Transcribe this audio exactly as spoken. The speaker is practicing English. Write only the English words you actually hear, even if they are mispronounced or ungrammatical. Do not correct, guess or improve anything, do not translate, and add nothing. If there is no speech, output exactly: [silence]'
    : 'Transcribe this audio exactly as spoken. The speaker is a Brazilian learning English: they speak mostly English, but they sometimes say a Portuguese word or sentence. Keep English words in English and Portuguese words in Portuguese, with correct spelling and accents (never turn a Portuguese word into a similar English word). Do not correct grammar, do not translate, do not summarize, and add nothing. Keep hesitations out, but keep every real word.' + (words ? ' Names and words that may appear: ' + words + '.' : '') + ' If there is no speech, output exactly: [silence]';
  const models = Array.from(new Set([settings.models.gemini, settings.geminiBackup, GEMINI_LAST_RESORT].map((m) => (m || '').trim()).filter(Boolean)));
  let firstErr = null;
  for (const model of models) {
    for (let t = 0; t < 2; t++) {
      try {
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key);
        const body = { contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: mime, data } }] }], generationConfig: { temperature: 0 } };
        const r = await fetchT(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 45000);
        if (!r.ok) throw new Error('HTTP_' + r.status + ': ' + (await errText(r)));
        const d = await r.json();
        const cand = d.candidates && d.candidates[0];
        if (!cand || !cand.content) throw new Error('BLOCKED');
        let text = (cand.content.parts || []).map((x) => x.text || '').join('').trim().replace(/^["“]|["”]$/g, '').trim();
        if (/^\[?\s*(silence|silêncio|no speech)\s*\]?\.?$/i.test(text)) text = '';
        return text;
      } catch (e) {
        if (String(e && e.message) === 'CANCELLED') throw e;
        if (!firstErr) firstErr = e;
        if (t === 0 && retrySame(e)) { await sleep(1500); continue; }
        break;
      }
    }
  }
  throw firstErr;
}

// Escolhe quem transcreve: Gemini ou Whisper (Groq), conforme o modo de voz ativo.
function transcribeBlob(blob, opt) {
  opt = opt || {};
  if (sttMode() === 'gemini') return geminiTranscribe(blob, opt.plain);
  return whisperText(blob, opt.forceEn, opt.plain);
}

async function whisperText(blob, forceEn, plain) {
  const fd = new FormData();
  const ext = /mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
  fd.append('file', blob, 'audio.' + ext);
  fd.append('model', 'whisper-large-v3-turbo');
  fd.append('response_format', 'json');
  fd.append('temperature', '0');
  if (forceEn) fd.append('language', 'en');
  const words = (settings.sttWords || '').trim();
  if (!plain) fd.append('prompt', 'Conversation in English with some Portuguese words. I am practicing English, mas às vezes falo uma palavra em português, como janela.' + (words ? ' Names and words: ' + words + '.' : ''));
  const r = await fetchT('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + (settings.keys.groq || '').trim() }, body: fd }, 60000);
  if (!r.ok) throw new Error('HTTP_' + r.status + ': ' + (await errText(r)));
  const d = await r.json();
  let text = String(d.text || '').trim();
  if (/English practice conversation|Conversation in English with some Portuguese/i.test(text)) text = '';   // o Whisper às vezes devolve o prompt quando só ouve silêncio
  return text;
}

async function transcribeAudio(blob, forceEn) {
  transcribing = true; setMicUI();
  try {
    const text = await transcribeBlob(blob, { forceEn });
    if (!text) { toast('Não entendi o áudio. Tente de novo.'); }
    else {
      const input = $('#input');
      input.value = (input.value.trim() ? input.value.trim() + ' ' : '') + text;
      autosize();
      if (settings.autoSend) sendFromInput();
    }
  } catch (e) { toast(friendlyError(e)); }
  finally { transcribing = false; setMicUI(); }
}

/* ---------------- Gravar uma vez (mãos livres e repetir em voz alta) ---------------- */

// Grava até você tocar em parar ou, com vad, até ficar em silêncio depois de você falar.
async function recordOnce(opt) {
  opt = opt || {};
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { toast('Permita o microfone para este site (cadeado na barra do Chrome)'); return { blob: null, reason: 'denied' }; }
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  const mime = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
  const chunks = [];
  const r = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  recorder = r;
  let timer = null, ctx = null;
  return new Promise((resolve) => {
    const stopRec = () => { try { if (r.state !== 'inactive') r.stop(); } catch (e) { /* ignore */ } };
    r.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      clearInterval(timer); clearTimeout(timer);
      try { if (ctx) ctx.close(); } catch (e) { /* ignore */ }
      stream.getTracks().forEach((t) => t.stop());
      recording = false; setMicUI();
      if (r.discard) return resolve({ blob: null, reason: 'discard' });
      const blob = new Blob(chunks, { type: r.mimeType || mime || 'audio/webm' });
      resolve(blob.size < 1500 ? { blob: null, reason: 'short' } : { blob });
    };
    r.start();
    recording = true; setMicUI();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (opt.vad && AC) {
      try {
        ctx = new AC();
        const an = ctx.createAnalyser(); an.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Uint8Array(an.fftSize);
        const t0 = Date.now(), noise = [];
        let thr = 0.03, started = false, last = 0;
        timer = setInterval(() => {
          an.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
          const rms = Math.sqrt(sum / buf.length), now = Date.now();
          if (now - t0 < 700) { noise.push(rms); thr = Math.min(0.05, Math.max(0.025, (noise.reduce((a, b) => a + b, 0) / noise.length) * 3)); return; }   // teto: se você já começou a falar, o limite não sobe demais
          if (rms > thr) { started = true; last = now; }
          if (started && now - last > 2200) stopRec();                       // parou de falar
          else if (!started && now - t0 > 15000) { r.discard = true; stopRec(); }   // ninguém falou
          else if (now - t0 > 90000) stopRec();
        }, 100);
      } catch (e) { timer = setTimeout(stopRec, 20000); }
    } else if (opt.vad) timer = setTimeout(stopRec, 20000);
  });
}

function browserOnce() {
  return new Promise((resolve) => {
    if (!SR) { toast('Sem reconhecimento de voz aqui. Use o Chrome no Android.'); return resolve(''); }
    const r = new SR();
    shadowRec = r;
    r.lang = 'en-US'; r.interimResults = false; r.continuous = false; r.maxAlternatives = 1;
    let out = '';
    r.onresult = (e) => { out = Array.from(e.results).map((x) => x[0].transcript).join(' ').trim(); };
    r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Permita o microfone para este site (cadeado na barra do Chrome)'); };
    r.onend = () => { shadowRec = null; resolve(out); };
    try { r.start(); } catch (e) { resolve(''); }
  });
}

/* ---------------- Mãos livres ---------------- */

let hf = false, hfTimer = null, hfMiss = 0, hfWake = null;

function setHF(on) {
  hf = !!on; hfMiss = 0; clearTimeout(hfTimer);
  const b = $('#hfBtn');
  if (b) { b.classList.toggle('on', hf); b.textContent = hf ? 'Mãos livres: ligado' : 'Mãos livres'; }
  if (hf) {
    if (shadow.state === 'listening') closeShadow();
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { hfWake = l; if (!hf) l.release(); }).catch(() => {}); } catch (e) { /* ignore */ }
    toast('Mãos livres ligado. Fale; quando você parar, eu respondo e depois te escuto de novo.');
    if (!busy) hfListen();
  } else {
    micWanted = false;
    if (rec) { try { rec.abort(); } catch (e) { /* ignore */ } }
    if (recording && recorder) { recorder.discard = true; try { recorder.stop(); } catch (e) { /* ignore */ } }
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    if (hfWake) { try { hfWake.release(); } catch (e) { /* ignore */ } hfWake = null; }
    setMicUI();
  }
}

async function hfListen() {
  if (!hf || busy || recording || micWanted || transcribing) return;
  try { if (window.speechSynthesis && speechSynthesis.speaking) { setTimeout(hfListen, 500); return; } } catch (e) { /* ignore */ }   // espera a voz terminar, para o microfone não ouvir o próprio app
  const mode = sttMode();
  if (isRecMode(mode)) {
    const res = await recordOnce({ vad: true });
    if (!hf) return;
    let text = '';
    if (res.blob) {
      transcribing = true; setMicUI();
      try { text = await transcribeBlob(res.blob, { forceEn: mode === 'whisper-en' }); }
      catch (e) { toast(friendlyError(e)); setHF(false); transcribing = false; setMicUI(); return; }
      transcribing = false; setMicUI();
    }
    if (!hf) return;
    if (!text) {
      if (res.reason === 'denied') { setHF(false); return; }
      if (++hfMiss >= 3) { toast('Mãos livres desligado: não ouvi nada.'); setHF(false); return; }
      return hfListen();
    }
    hfMiss = 0;
    $('#input').value = text; autosize();
    sendFromInput();
  } else {
    if (!SR) { toast('Sem reconhecimento de voz aqui. Use o Chrome no Android.'); setHF(false); return; }
    micWanted = true; micRestarts = [];
    setMicUI();
    startRec();
    clearTimeout(hfTimer);
    hfTimer = setTimeout(hfCheckIdle, 20000);
  }
}

function hfSend() {
  if (!hf) return;
  if ($('#input').value.trim()) sendFromInput();
}

function hfCheckIdle() {
  if (!hf || busy) return;
  if (!$('#input').value.trim()) {
    if (++hfMiss >= 3) { toast('Mãos livres desligado: não ouvi nada.'); setHF(false); return; }
    if (!micWanted && !recording) hfListen();   // o microfone parou sozinho: liga de novo
    hfTimer = setTimeout(hfCheckIdle, 20000);
  }
}

/* ---------------- Repetir em voz alta ---------------- */

let shadow = { text: '', state: 'idle', heard: '', msg: '' }, shadowRec = null;

function scoreShadow(target, heard) {
  const words = String(target).split(/\s+/).filter((w) => wordKey(w));
  const df = diffHTML(target, heard);
  const missing = (df.a.match(/class="dr"/g) || []).length;
  return { pct: words.length ? Math.max(0, Math.round((1 - missing / words.length) * 100)) : 0, df };
}

function renderShadow() {
  const el = $('#shadow');
  if (!el) return;
  const sh = shadow;
  let h = '<div class="sheetbox"><div class="row"><b class="grow">Repetir em voz alta</b><button class="btn small" data-sh="close">Fechar</button></div>' +
    '<div class="big" style="margin:12px 0">' + esc(sh.text) + '</div>' +
    '<div class="row"><button class="btn small" data-sh="hear">Ouvir</button><button class="btn small" data-sh="slow">Devagar</button></div>';
  if (sh.state === 'idle' && !sh.heard) h += '<p class="muted small">Ouça, toque em Falar e repita a frase.' + (isRecMode(sttMode()) ? ' Quando você parar de falar, eu paro de gravar.' : '') + '</p>';
  if (sh.state === 'listening') h += '<p class="muted">Ouvindo... fale a frase.</p>';
  if (sh.state === 'thinking') h += '<p class="muted">Conferindo...</p>';
  if (sh.heard) {
    const sc = scoreShadow(sh.text, sh.heard);
    h += '<div class="cmp"><span class="lab">Frase certa</span> ' + sc.df.a + '<br><span class="lab">Eu entendi</span> ' + sc.df.b.replace(/class="dg"/g, 'class="dr"') + '</div>' +
      '<div class="box" style="margin-top:10px"><b>' + sc.pct + '%</b> ' + (sc.pct >= 90 ? 'Ótimo, deu para entender tudo.' : sc.pct >= 60 ? 'Quase. Veja as palavras em vermelho e tente de novo.' : 'Tente de novo, mais devagar. Ouça a frase antes.') + '</div>';
  }
  if (sh.msg) h += '<p class="muted small">' + esc(sh.msg) + '</p>';
  h += '<div class="row" style="margin-top:12px"><button class="btn primary grow" data-sh="listen">' + (sh.state === 'listening' ? 'Parar' : sh.heard ? 'Falar de novo' : 'Falar') + '</button></div>' +
    '<p class="muted small">Isso mostra se a frase foi entendida, não avalia o sotaque.</p></div>';
  el.innerHTML = h;
}

function openShadow(text) {
  if (hf) setHF(false);
  shadow = { text: String(text || ''), state: 'idle', heard: '', msg: '' };
  const el = $('#shadow'); el.hidden = false;
  renderShadow();
  speak(shadow.text);
}

function closeShadow() {
  if (shadowRec) { try { shadowRec.abort(); } catch (e) { /* ignore */ } }
  if (recording && recorder) { recorder.discard = true; try { recorder.stop(); } catch (e) { /* ignore */ } }
  shadow.state = 'idle';
  $('#shadow').hidden = true;
}

async function shadowListen() {
  if (shadow.state === 'listening') {
    if (shadowRec) { try { shadowRec.stop(); } catch (e) { /* ignore */ } }
    else if (recording && recorder) { try { recorder.stop(); } catch (e) { /* ignore */ } }
    return;
  }
  if (shadow.state === 'thinking') return;
  try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  shadow.state = 'listening'; shadow.heard = ''; shadow.msg = ''; renderShadow();
  let text = '';
  try {
    const mode = sttMode();
    if (isRecMode(mode)) {
      const res = await recordOnce({ vad: true });
      if ($('#shadow').hidden) return;
      if (res.blob) { shadow.state = 'thinking'; renderShadow(); text = await transcribeBlob(res.blob, { forceEn: true, plain: true }); }
    } else text = await browserOnce();
  } catch (e) { toast(friendlyError(e)); }
  if ($('#shadow').hidden) return;
  shadow.state = 'idle';
  if (text) { shadow.heard = text; markStudied(); } else shadow.msg = 'Não ouvi nada. Fale mais perto do microfone e tente de novo.';
  renderShadow();
}

function onShadowClick(e) {
  const b = e.target.closest('[data-sh]');
  if (!b) return;
  const a = b.dataset.sh;
  if (a === 'close') closeShadow();
  else if (a === 'hear') speak(shadow.text);
  else if (a === 'slow') speak(shadow.text, 0.6);
  else if (a === 'listen') shadowListen();
}

/* ---------------- Cartões e repetição espaçada ---------------- */

function addCards(list) {
  const seen = new Set(cards.map((c) => dupKey(c.en)));
  let n = 0;
  list.forEach((c) => {
    const key = dupKey(c.en);
    if (!key || seen.has(key)) return;
    seen.add(key);
    cards.push({
      id: uid(), en: c.en.trim(), pt: (c.pt || '').trim(), note: (c.note || '').trim(), ex: (c.ex || '').trim(), ex_pt: (c.ex_pt || '').trim(), src: (c.src || '').trim(), kind: c.kind || 'frase', forms: String(c.forms || '').trim(), formsDone: c.forms !== undefined, alts: String(c.alts || '').trim(), altsDone: c.alts !== undefined,
      created: Date.now(), due: Date.now(), interval: 0, ease: 2.5, reps: 0, lapses: 0
    });
    n++;
  });
  if (n) saveCards();
  return n;
}

function cardExtraHTML(c) {
  let h = '';
  if (c.src && norm(c.src) !== norm(c.en)) h += '<div class="pt"><span class="lab">Você disse</span> ' + diffHTML(c.src, c.en).a + '</div>';
  if (c.ex) h += '<div class="pt"><span class="lab">Exemplo</span> ' + esc(c.ex) + (c.ex_pt ? '<br><span class="muted">' + esc(c.ex_pt) + '</span>' : '') + '</div>';
  if (c.forms) h += formsHTML(c.forms);
  if (c.alts) h += '<div class="pt"><span class="lab">Também serve</span> ' + esc(c.alts) + '</div>';
  if (c.note) h += '<div class="pt">' + esc(c.note) + '</div>';
  return h;
}

const dueCards = () => cards.filter((c) => !c.retired && c.due <= Date.now()).sort((a, b) => a.due - b.due);
const isNewCard = (c) => !c.reps && !c.lapses;
const retireCard = (c) => { c.retired = true; c.retiredAt = Date.now(); };
// Cartões aposentados voltam sozinhos para a revisão depois de alguns meses (Ajustes).
function wakeRetired() {
  const months = Number(settings.retireReturn) || 0;
  let n = 0, fixed = false;
  cards.forEach((c) => {
    if (!c.retired) return;
    if (!c.retiredAt) { c.retiredAt = Date.now(); fixed = true; return; }   // aposentado antes desta versão: conta a partir de agora
    if (months > 0 && c.retiredAt + months * 30 * DAY <= Date.now()) { delete c.retired; delete c.retiredAt; c.due = Date.now(); c.streak = 0; n++; }
  });
  if (n > 0 || fixed) saveCards();
  if (n > 0) { toast(n + (n === 1 ? ' cartão aposentado voltou' : ' cartões aposentados voltaram') + ' para a revisão'); if (currentTab === 'cards') renderCards(); }
}
// O que entra na sessão: todas as revisões vencidas e, no máximo, "novos por sessão" cartões que ainda nunca foram estudados.
function dueSession() {
  const due = dueCards(), cap = Number(settings.newPerSession);
  const old = due.filter((c) => !isNewCard(c)), fresh = due.filter(isNewCard);
  return old.concat(cap > 0 ? shuffle(fresh).slice(0, cap) : fresh);
}

function updateBadge() {
  const n = dueSession().length;
  const b = $('#dueBadge');
  b.textContent = n > 99 ? '99+' : n;
  b.hidden = n === 0;
}

const FIRST_STEPS = [1, 2, 4];     // primeira vez que acerta: Difícil, Bom, Fácil (dias)
const EASY_STREAK_MIN = { 2: 7, 3: 14, 4: 30, 5: 60 };   // acertos Fácil seguidos garantem um intervalo mínimo
const MAX_INTERVAL = 365;

function schedule(c, g) {
  const now = Date.now();
  let interval = c.interval || 0, ease = c.ease || 2.5, reps = c.reps || 0, lapses = c.lapses || 0, streak = c.streak || 0, hards = c.hards || 0;
  if (g === 0) {
    return { interval: 0, ease: Math.max(1.3, ease - 0.2), reps: 0, lapses: lapses + 1, streak: 0, hards: 0, due: now + 10 * 60000 };
  }
  if (g === 1 && hards >= 2) {   // 3 "Difícil" seguidos: reinicia o cartão
    return { interval: 0, ease: Math.max(1.3, ease - 0.15), reps: 0, lapses: lapses + 1, streak: 0, hards: 0, due: now + 10 * 60000 };
  }
  if (reps === 0 || interval < 1) {
    interval = FIRST_STEPS[g - 1];
  } else {
    const hard = Math.max(1, interval);   // difícil não aumenta o intervalo
    const good = Math.max(hard + 1, Math.round(interval * ease));
    const easy = Math.max(good + 2, Math.round(interval * ease * 1.3));
    interval = g === 1 ? hard : g === 2 ? good : easy;
  }
  if (g === 1) ease = Math.max(1.3, ease - 0.15);
  if (g === 3) { ease = Math.min(3.2, ease + 0.15); streak += 1; const m = EASY_STREAK_MIN[Math.min(streak, 5)]; if (m) interval = Math.max(interval, m); }
  else streak = 0;
  interval = Math.min(MAX_INTERVAL, Math.max(1, interval));
  return { interval, ease, reps: reps + 1, lapses, streak, hards: g === 1 ? hards + 1 : 0, due: now + interval * DAY };
}
function fmtWait(c, g) {
  if (g === 0) return '10 min';
  const d = schedule(c, g).interval;
  if (d === 0) return 'reinicia';
  if (d < 30) return d + ' d';
  if (d < 365) return Math.round(d / 30) + ' mês';
  return (d / 365).toFixed(1) + ' ano';
}

/* ---------------- Conversa ---------------- */

function renderChat() {
  const box = $('#chat');
  if (!history.some((h) => !h.hidden)) {
    const anyKey = ['gemini', 'groq', 'custom'].some(hasKey);
    box.innerHTML = '<div class="welcome"><h2>Vamos conversar?</h2>' +
      '<p class="muted">Fale (ou escreva) em inglês. Eu corrijo, mostro o jeito mais natural de dizer e guardo o que você aprendeu em flashcards.</p>' +
      (anyKey
        ? '<button class="btn primary" id="startBtn">Começar: ' + esc(currentScenario().label) + '</button><p class="muted small" style="margin:14px 0 0">Ou escolha outro cenário:</p>'
        : '<p>Primeiro, cole sua chave gratuita da IA nos Ajustes.</p><button class="btn primary" id="goSettings">Abrir Ajustes</button>') +
      '<div class="scs">' + Object.keys(SCENARIOS).map((k) => '<button class="sc' + (k === scenarioKey ? ' active' : '') + '" data-sc="' + k + '"><b>' + esc(SCENARIOS[k].label) + '</b><span>' + esc(SCENARIOS[k].desc) + '</span></button>').join('') + '</div>' +
      '</div>';
    return;
  }
  box.innerHTML = history.filter((h) => !h.hidden).map((h, i, arr) => entryHTML(h, i === arr.length - 1)).join('');
  scrollChat();
}

function scrollChat() {
  const c = $('#chat');
  requestAnimationFrame(() => { c.scrollTop = c.scrollHeight; });
}

function savedKey(en) { return cards.some((c) => norm(c.en) === norm(en)); }

function entryHTML(h, isLast) {
  if (h.role === 'user') {
    let u = '<div class="bubble user">' + esc(h.text) + '</div>';
    if (h.status === 'error') {
      u += isLast
        ? '<div class="msgerr"><div>' + esc(h.err || 'Não consegui corrigir essa mensagem.') + '</div><div class="actions">' +
          '<button class="btn small" data-act="retry-last">Tentar de novo</button>' +
          '<button class="btn small" data-act="edit-last">Editar e reenviar</button>' +
          (/chave/i.test(h.err || '') ? '<button class="btn small" data-act="to-settings">Ajustes</button>' : '') + '</div></div>'
        : '<div class="msgerr old">Essa mensagem ficou sem resposta.</div>';
    }
    return u;
  }
  const d = h.data;
  let html = '<div class="tutor" data-id="' + h.id + '">';

  if (d.corrected_full) {
    const df = h.userText ? diffHTML(h.userText, d.corrected_full) : null;
    html += '<div class="card"><h3>O que você disse</h3>' +
      (df ? '<div class="orig">' + df.a + '</div>' : '') +
      '<h3 style="margin-top:12px">Corrigido</h3><div class="natural-text">' + (df ? df.b : esc(d.corrected_full)) + '</div>' +
      (df && !df.changed ? '<div class="why">Nenhum erro encontrado. Boa!</div>' : '') +
      '<div class="actions"><button class="btn small" data-act="speak" data-text="' + esc(d.corrected_full) + '">Ouvir</button>' +
      '<button class="btn small" data-act="speak-slow" data-text="' + esc(d.corrected_full) + '">Ouvir devagar</button></div></div>';
  }

  if (d.gaps && d.gaps.length) {
    html += '<div class="card"><h3>Palavras que faltaram</h3><div class="chips">' + d.gaps.map((g, j) =>
      '<div class="vocab"><div class="txt"><div class="en"><span class="dr">' + esc(g.pt) + '</span> <span class="muted">em inglês:</span> <span class="dg">' + esc(g.en) + '</span></div>' +
      (g.example ? '<div class="ex">' + esc(g.example) + '</div>' : '') +
      (g.example_pt ? '<div class="pt" style="margin:0">' + esc(g.example_pt) + '</div>' : '') + formsHTML(g.forms) + '</div>' +
      '<div class="row" style="flex-direction:column;gap:6px;align-items:stretch">' +
      '<button class="btn small" data-act="speak" data-text="' + esc(g.example || g.en) + '">Ouvir</button>' +
      '<button class="btn small" data-act="save-gap" data-j="' + j + '"' + (savedKey(g.en) ? ' disabled>Salvo' : '>Salvar') + '</button></div></div>'
    ).join('') + '</div></div>';
  }

  if (d.corrections.length) {
    html += '<div class="card"><h3>' + (d.corrected_full ? 'O que mudou e por quê' : 'Correções') + '</h3>' + d.corrections.map((c, j) =>
      '<div class="corr">' +
      (c.original ? '<div class="old">' + esc(c.original) + '</div>' : '') +
      '<div class="new">' + esc(c.corrected) + '</div>' +
      (c.corrected_pt ? '<div class="pt">' + esc(c.corrected_pt) + '</div>' : '') +
      (c.native && norm(c.native) !== norm(c.corrected) ? '<div class="pt"><span class="lab">Natural</span> ' + esc(c.native) + '</div>' : '') +
      (c.why ? '<div class="why">' + esc(c.why) + '</div>' : '') +
      '<div class="actions"><button class="btn small" data-act="speak" data-text="' + esc(c.native || c.corrected) + '">Ouvir</button>' +
      '<button class="btn small" data-act="save-corr" data-j="' + j + '"' + (savedKey(c.native || c.corrected) ? ' disabled>Salvo' : '>Salvar cartão') + '</button></div></div>'
    ).join('') + '</div>';
  } else if (d.natural && !d.corrected_full) {
    html += '<div class="card"><h3>Correções</h3><div class="new">Sem erros. Boa!</div></div>';
  }

  if (d.natural) {
    html += '<div class="card"><h3>Jeito mais natural</h3><div class="natural-text">' + esc(d.natural) + '</div>' +
      (d.natural_pt ? '<div class="pt">' + esc(d.natural_pt) + '</div>' : '') +
      '<div class="actions"><button class="btn small" data-act="speak" data-text="' + esc(d.natural) + '">Ouvir</button>' +
      '<button class="btn small" data-act="speak-slow" data-text="' + esc(d.natural) + '">Ouvir devagar</button>' +
      '<button class="btn small" data-act="shadow" data-text="' + esc(d.natural) + '">Repetir</button>' +
      '<button class="btn small" data-act="save-natural"' + (savedKey(d.natural) ? ' disabled>Salvo' : '>Salvar cartão') + '</button>' +
      (h.userText ? '<button class="btn small" data-act="more-cards" data-id="' + h.id + '">Mais cartões</button>' : '') + '</div></div>';
  }

  if (d.vocab.length) {
    html += '<div class="card"><h3>' + (h.bulk ? 'Palavras (' + d.vocab.length + ')' : 'Para aprender') + '</h3><div class="chips">' + d.vocab.map((v, j) =>
      '<div class="vocab"><div class="txt"><div class="en">' + esc(v.en) + '</div><div class="pt" style="margin:0">' + esc(v.pt) + '</div>' +
      (v.example ? '<div class="ex">' + esc(v.example) + '</div>' : '') +
      (v.example && v.example_pt && h.bulk ? '<div class="pt" style="margin:0">' + esc(v.example_pt) + '</div>' : '') +
      formsHTML(v.forms) + (v.alts ? '<div class="pt" style="margin:0"><span class="lab">Também serve</span> ' + esc(v.alts) + '</div>' : '') + (v.note ? '<div class="why">' + esc(v.note) + '</div>' : '') + '</div>' +
      '<div class="row" style="flex-direction:column;gap:6px;align-items:stretch">' +
      '<button class="btn small" data-act="speak" data-text="' + esc(v.en) + '">Ouvir</button>' +
      '<button class="btn small" data-act="save-vocab" data-j="' + j + '"' + (savedKey(v.en) ? ' disabled>Salvo' : '>Salvar') + '</button></div></div>'
    ).join('') + '</div></div>';
  }

  if (d.reply) {
    html += '<div class="card reply"><h3>' + esc(currentScenario().who || 'Tutor') + '</h3><div class="natural-text">' + esc(d.reply) + '</div>' +
      '<div class="pt" data-role="reply-pt" hidden>' + esc(d.reply_pt) + '</div>' +
      '<div class="actions"><button class="btn small" data-act="speak" data-text="' + esc(d.reply) + '">Ouvir</button>' +
      '<button class="btn small" data-act="speak-slow" data-text="' + esc(d.reply) + '">Devagar</button>' +
      '<button class="btn small" data-act="toggle-pt">Traduzir</button></div></div>';
  }
  if (isLast && !h.bulk) html += '<div class="actions"><button class="btn small" data-act="regen">Gerar de novo</button></div>';
  return html + '</div>';
}

function appendThinking() {
  const box = $('#chat');
  const w = $('.welcome', box); if (w) box.innerHTML = '';
  const old = $('#thinking'); if (old) old.remove();
  const el = document.createElement('div');
  el.className = 'thinking'; el.id = 'thinking';
  el.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="stxt">pensando...</span><button class="btn small" data-act="cancel">Cancelar</button>';
  box.appendChild(el);
  startStatusTimer(); renderStatus();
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

/* ---------------- Criação de muitos cartões a partir de um texto ---------------- */

const wordCount = (t) => String(t || '').split(/\s+/).filter(Boolean).length;
let extracting = false;

const EXTRACT_SYSTEM = () => [
  'You turn a learner\'s message into high quality English flashcards. The learner is a Brazilian Portuguese speaker, a medical student, level ' + settings.level + '.',
  'You receive: what they said (it may contain Portuguese words and mistakes; use it only to know the topics and what they wanted to say), the NATURAL version, which is how a native speaker would say the same message (this is the ONLY source of English for the cards), its Portuguese translation (use it to get the real meaning right), and the English side of cards they already have.',
  'Cover EVERY topic in the message (studies and medicine, daily life, hobbies, games, news, opinions, plans). Make at least one card for each distinct topic, then fill the rest with the most useful items. Never focus on only the first part of the text.',
  'Card types: "vocab" = a word or chunk of 1 to 5 words together with its preposition or verb (collocation), useful to say again; "expression" = idiom, phrasal verb, fixed expression or discourse connector; "sentence" = a complete, natural sentence from the text worth memorizing as a model (at most a quarter of the cards). Portuguese words the learner used become vocab with the right English.',
  'Each card must make sense on its own, without the conversation. "en" is what to remember. "pt" is the natural Brazilian Portuguese meaning IN THIS CONTEXT, short, never word by word when it is an idiom. "ex" is the sentence of the natural text where it appears (copy it exactly, trim it if very long); "en" must be a piece of that natural text, written exactly as a native speaker wrote it there, never the learner\'s own wording. "ex_pt" is the natural Portuguese translation of that whole sentence. "note" is one short sentence in Portuguese about nuance or usage, or empty if there is nothing useful.',
  FORMS_RULE,
  ALTS_RULE,
  SENSES_RULE,
  'Skip trivial words (the, is, very, good, thing...), proper names alone, and anything the learner already has. Technical medical terms are welcome. No duplicates and no two cards for the same idea.',
  'Respond with ONLY JSON: {"cards":[{"en":"","pt":"","ex":"","ex_pt":"","note":"","forms":"","alts":"","type":"vocab"}]}'
].join('\n');

const KIND_OF = { vocab: 'vocabulário', expression: 'expressão', sentence: 'frase' };

async function extractCards(entry, manual) {
  const said = String((entry && entry.userText) || '').trim();
  if (!said) { if (manual) toast('Não achei o texto dessa mensagem'); return; }
  if (extracting) { if (manual) toast('Já estou criando cartões, aguarde'); return; }
  extracting = true;
  const words = wordCount(said);
  const n = Math.max(6, Math.min(40, Math.round(words / 10)));
  const have = cards.slice(-150).map((c) => c.en);
  const user = JSON.stringify({
    task: 'Make about ' + n + (entry.extracted ? ' ADDITIONAL' : '') + ' flashcards from this message.',
    learner_said: said,
    natural_text: (entry.data && (entry.data.natural || entry.data.corrected_full)) || said,
    natural_text_in_portuguese: (entry.data && entry.data.natural_pt) || '',
    cards_already_saved: have
  });
  toast('Criando cartões do seu texto...');
  try {
    const raw = await callAI(EXTRACT_SYSTEM(), [{ role: 'user', content: user }], (o) => o && Array.isArray(o.cards) && o.cards.length > 0, { quiet: true });
    const S = (x) => String(x == null ? '' : x).trim();
    const list = raw.cards.filter((c) => c && S(c.en) && S(c.pt) && S(c.en).length <= 180).slice(0, 45)
      .map((c) => ({ en: S(c.en), pt: S(c.pt), ex: S(c.ex), ex_pt: S(c.ex_pt), note: S(c.note), forms: S(c.forms), alts: S(c.alts), kind: KIND_OF[S(c.type)] || 'vocabulário' }));
    const added = addCards(list);
    entry.extracted = true; saveHistory();
    toast(added ? added + (added === 1 ? ' cartão novo criado' : ' cartões novos criados') : 'Nenhum cartão novo (você já tem esses)');
  } catch (e) {
    toast(String(e && e.message) === 'CANCELLED' ? 'Criação de cartões cancelada' : 'Não consegui criar os cartões extras. Toque em Mais cartões para tentar de novo.');
  } finally { extracting = false; }
}

// O cartão de correção usa o jeito natural de dizer (quando a IA deu), porque o texto só corrigido às vezes fica esquisito.
const corrCard = (c) => ({ en: c.native || c.corrected, pt: c.native ? (c.native_pt || c.corrected_pt) : c.corrected_pt, src: c.original, note: c.why, kind: 'correção' });

function cardsFromTutor(d) {
  return d.gaps.map((g) => ({ en: g.en, pt: g.pt, ex: g.example, ex_pt: g.example_pt, forms: g.forms, alts: g.alts, note: 'Você disse "' + g.pt + '" em português.', kind: 'palavra nova' }))
    .concat(d.corrections.map(corrCard))
    .concat(d.vocab.map((v) => ({ en: v.en, pt: v.pt, ex: v.example, ex_pt: v.example_pt, forms: v.forms, alts: v.alts, kind: 'vocabulário' })));
}

async function runTutorTurn() {
  if (busy) return;
  busy = true; cancelFlag = false; $('#sendBtn').disabled = true;
  const lu = history.slice().reverse().find((x) => x.role === 'user');
  if (lu) { lu.status = 'pending'; delete lu.err; }
  let wl = null;
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { wl = l; if (!busy) l.release(); }).catch(() => {}); } catch (e) { /* ignore */ }
  renderChat();
  appendThinking();
  try {
    const raw = await callAI(tutorSystem(), contextMessages(), (o) => !!normalizeTutor(o || {}).reply);
    const data = normalizeTutor(raw);
    const lastUser = history.slice().reverse().find((x) => x.role === 'user' && !x.hidden);
    const entry = { id: uid(), role: 'tutor', data, userText: lastUser ? lastUser.text : '' };
    if (lu) lu.status = 'ok';
    history.push(entry); saveHistory();
    data.corrections.forEach((c, j) => {
      if (c.original && c.corrected && norm(c.original) !== norm(c.corrected)) errorsLog.push({ id: entry.id + '-' + j, t: Date.now(), type: c.type, original: c.original, corrected: c.corrected, pt: c.corrected_pt, why: c.why });
    });
    saveErrors(); markStudied();
    if (settings.autoSave) {
      const list = cardsFromTutor(data);
      const n = addCards(list);
      if (n) toast(n + (n === 1 ? ' cartão salvo' : ' cartões salvos'));
      if (wordCount(entry.userText) >= 30) setTimeout(() => extractCards(entry, false), 600);   // texto longo: cria muitos cartões em segundo plano
    }
    renderChat();
    if (hf && data.reply) speak(data.reply, null, () => setTimeout(() => { if (hf && !busy) hfListen(); }, 0));
    else if (settings.autoSpeak && data.reply) speak(data.reply);
  } catch (e) {
    if (hf) { setHF(false); toast('Mãos livres pausado por causa de um erro'); }
    const cancelled = String(e && e.message) === 'CANCELLED';
    if (lu && !lu.hidden) {
      lu.status = 'error';
      lu.err = cancelled ? 'Você cancelou a resposta.' : friendlyError(e);
      saveHistory(); renderChat();
    } else if (cancelled) {
      history = history.filter((x) => x !== lu); saveHistory(); renderChat();
    } else {
      showError(e, true);
    }
  } finally {
    stopStatusTimer();
    busy = false; $('#sendBtn').disabled = false;
    if (wl) { try { wl.release(); } catch (e) { /* ignore */ } }
  }
}

/* ---------------- Lista de palavras soltas (mangá, manhwa, etc.) ---------------- */

const BULK_MAX = 150, BULK_CHUNK = 15;

// Reconhece uma lista: uma palavra ou expressão por linha, ou separadas por vírgula/ponto e vírgula.
function parseWordList(text) {
  let t = String(text || '').trim();
  const prefixed = /^\s*(palavras?|words?|lista|vocab)\s*:/i.test(t);
  t = t.replace(/^\s*(palavras?|words?|lista|vocab)\s*:\s*/i, '');
  const lines = t.split(/\n+/).filter((x) => x.trim());
  const parts = t.split(lines.length >= 3 ? /\n+|;+|\s+[\/|]\s+/ : /[\n,;]+|\s+[\/|]\s+|\s[-–•]\s/)
    .map((x) => x.replace(/^\s*(?:[-–•*]|\d+[.)])\s*/, '').replace(/[.?!]+$/, '').trim()).filter(Boolean);
  if (parts.length < (prefixed ? 2 : (lines.length >= 3 ? 3 : 5))) return null;
  const good = (x) => wordCount(x) <= (lines.length >= 3 ? 6 : 4) && x.length <= 60 && !/[.?!]/.test(x);
  const bad = parts.filter((x) => !good(x)).length;
  if (bad > (lines.length >= 3 ? Math.floor(parts.length * 0.15) : 0)) return null;
  parts.splice(0, parts.length, ...parts.filter(good));
  const seen = new Set(), out = [];
  parts.forEach((x) => { const k = norm(x); if (k && !seen.has(k)) { seen.add(k); out.push(x); } });
  return out.length >= 2 ? out : null;
}

const BULK_SYSTEM = () => [
  'You are a bilingual dictionary and flashcard maker for a Brazilian Portuguese speaker (medical student, English level ' + settings.level + ') who reads manga, manhwa and manhua translated into English, and also novels and games. He sends a list of words and expressions he found.',
  'Return exactly ONE card per item, in the same order. Never skip an item and never merge two items. An item may be a plain string or an object {"item":"","given":""}; "given" is a note the learner already has about it (a meaning or explanation): use it to pick the right sense, and keep it consistent with your "pt".',
  'If the item is English (a word, phrasal verb, idiom, slang, honorific, cultivation or fantasy term...): "en" is the item (fix an obvious typo, keep it lowercase unless it is a proper noun); "pt" is its 1 to 3 most common meanings in Brazilian Portuguese, most common first, separated by "; ", preferring the meaning used in stories and dialogue, short; "ex" is one natural example sentence in the style of a line from a manga or novel (short); "ex_pt" is its natural Brazilian Portuguese translation; "note" is one short sentence in Portuguese about nuance, register (formal, slang, rude, archaic) or a common confusion, or empty if there is nothing useful.',
  'If the item is Portuguese: "pt" is the item, "en" is the most natural English equivalent, with example and note as above.',
  'If an item is ambiguous, give the most common meaning and mention the other one in "note". If you truly do not know it, still return the card with your best guess and say in "note" that you are not sure.',
  FORMS_RULE,
  ALTS_RULE,
  SENSES_RULE,
  'Respond with ONLY JSON: {"cards":[{"item":"","en":"","pt":"","ex":"","ex_pt":"","note":"","forms":"","alts":""}]}'
].join('\n');

async function runBulkTurn(items) {
  busy = true; cancelFlag = false; $('#sendBtn').disabled = true;
  const lu = history[history.length - 1];
  lu.status = 'pending';
  renderChat(); appendThinking();
  const S = (x) => String(x == null ? '' : x).trim();
  const got = [];
  let failed = null;
  try {
    for (let i = 0; i < items.length; i += BULK_CHUNK) {
      const chunk = items.slice(i, i + BULK_CHUNK);
      try {
        const raw = await callAI(BULK_SYSTEM(), [{ role: 'user', content: JSON.stringify({ items: chunk }) }], (o) => o && Array.isArray(o.cards) && o.cards.length > 0);
        raw.cards.forEach((c) => { if (c && S(c.en) && S(c.pt) && S(c.en).length <= 120) got.push({ en: S(c.en), pt: S(c.pt), example: S(c.ex), example_pt: S(c.ex_pt), note: S(c.note), forms: S(c.forms), alts: S(c.alts) }); });
      } catch (e) {
        if (String(e && e.message) === 'CANCELLED' || !got.length) throw e;
        failed = e; break;
      }
    }
    if (!got.length) throw new Error('BAD_JSON');
    lu.status = 'ok';
    const added = addCards(got.map((v) => ({ en: v.en, pt: v.pt, ex: v.example, ex_pt: v.example_pt, note: v.note, forms: v.forms, alts: v.alts, kind: 'vocabulário' })));
    const reply = 'Entendi ' + got.length + (got.length === 1 ? ' palavra' : ' palavras') + '. ' +
      (added ? added + (added === 1 ? ' virou cartão novo.' : ' viraram cartões novos.') : 'Você já tinha todas nos cartões.') +
      (failed ? ' Parei no meio por causa de um erro, mande o resto de novo.' : '');
    history.push({ id: uid(), role: 'tutor', bulk: true, data: { corrected_full: '', corrections: [], gaps: [], natural: '', natural_pt: '', reply, reply_pt: '', vocab: got }, userText: '' });
    saveHistory(); markStudied();
    if (added) toast(added + (added === 1 ? ' cartão salvo' : ' cartões salvos'));
    renderChat();
  } catch (e) {
    if (hf) { setHF(false); toast('Mãos livres pausado por causa de um erro'); }
    const cancelled = String(e && e.message) === 'CANCELLED';
    lu.status = 'error';
    lu.err = cancelled ? 'Você cancelou a busca.' : friendlyError(e);
    saveHistory(); renderChat();
  } finally {
    stopStatusTimer();
    busy = false; $('#sendBtn').disabled = false;
  }
}

function sendFromInput() {
  const input = $('#input');
  const text = input.value.trim();
  if (!text) return;
  if (busy) { toast('Aguarde: ainda estou corrigindo a mensagem anterior'); return; }
  if (micWanted || listening) { micWanted = false; setMicUI(); if (rec) { try { rec.abort(); } catch (e) { /* ignore */ } } }
  if (recording && recorder) { recorder.discard = true; try { recorder.stop(); } catch (e) { /* ignore */ } }
  input.value = ''; autosize(); markStudied();
  history.push({ id: uid(), role: 'user', text, status: 'pending' });
  saveHistory();
  const list = parseWordList(text);
  if (list) {
    if (list.length > BULK_MAX) { toast('Lista grande: vou fazer as primeiras ' + BULK_MAX + '. Mande o resto depois.'); }
    runBulkTurn(list.slice(0, BULK_MAX));
  } else runTutorTurn();
}

function startConversation() {
  history.push({ id: uid(), role: 'user', hidden: true, text: currentScenario().opener });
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
  else if (act === 'more-cards') { if (entry) extractCards(entry, true); }
  else if (act === 'toggle-pt') {
    const p = $('[data-role="reply-pt"]', wrap);
    p.hidden = !p.hidden; b.textContent = p.hidden ? 'Traduzir' : 'Esconder';
  } else if (act === 'save-corr' && entry) {
    const c = entry.data.corrections[+b.dataset.j];
    if (addCards([corrCard(c)])) toast('Cartão salvo');
    b.disabled = true; b.textContent = 'Salvo';
  } else if (act === 'save-natural' && entry) {
    const d = entry.data;
    addCards([{ en: d.natural, pt: d.natural_pt, note: '', kind: 'frase' }]);
    toast('Cartão salvo'); b.disabled = true; b.textContent = 'Salvo';
  } else if (act === 'save-vocab' && entry) {
    const v = entry.data.vocab[+b.dataset.j];
    addCards([{ en: v.en, pt: v.pt, ex: v.example, ex_pt: v.example_pt, forms: v.forms, alts: v.alts, note: v.note, kind: 'vocabulário' }]);
    toast('Cartão salvo'); b.disabled = true; b.textContent = 'Salvo';
  } else if (act === 'save-gap' && entry) {
    const g = entry.data.gaps[+b.dataset.j];
    addCards([{ en: g.en, pt: g.pt, ex: g.example, ex_pt: g.example_pt, forms: g.forms, alts: g.alts, note: 'Você disse "' + g.pt + '" em português.', kind: 'palavra nova' }]);
    toast('Cartão salvo'); b.disabled = true; b.textContent = 'Salvo';
  } else if (act === 'cancel') {
    cancelRequests();
  } else if (act === 'retry-last') {
    if (!busy) {
      const last = history[history.length - 1];
      const list = last && last.role === 'user' && !last.hidden ? parseWordList(last.text) : null;
      if (list) runBulkTurn(list.slice(0, BULK_MAX)); else runTutorTurn();
    }
  } else if (act === 'edit-last') {
    const lu = history.slice().reverse().find((x) => x.role === 'user' && !x.hidden);
    if (lu && !busy) {
      $('#input').value = lu.text; autosize();
      history = history.filter((x) => x !== lu); saveHistory(); renderChat();
      $('#input').focus();
    }
  } else if (act === 'regen') {
    const last = history[history.length - 1];
    if (!busy && last && last.role === 'tutor') {
      errorsLog = errorsLog.filter((x) => !String(x.id).startsWith(last.id + '-')); saveErrors();
      history.pop(); saveHistory(); runTutorTurn();
    }
  } else if (act === 'retry') {
    b.closest('.card').remove(); runTutorTurn();
  } else if (act === 'to-settings') switchTab('settings');
}

/* ---------------- Revisão (flashcards) ---------------- */

let rv = { active: false, queue: [], extra: false, mode: LS.get('su_mode', 'mix'), revealed: false, total: 0, done: 0, graded: 0, types: {}, lastType: '', typed: '', retry: {}, hint: false };
if (!LS.get('su_mode_v2', false)) { rv.mode = 'mix'; LS.set('su_mode', 'mix'); LS.set('su_mode_v2', true); }   // uma vez: passa para o modo Misturado
if (!['mix', 'pt-en', 'en-pt', 'listen'].includes(rv.mode)) rv.mode = 'mix';

// Tipos de exercício do modo Misturado
// "menace" -> "m _ _ _ _ _" (primeira letra de cada palavra e um traço por letra que falta)
function hintText(en) {
  return String(en).split(' ').map((w) => w.charAt(0) + (w.length > 1 ? ' ' + Array(w.length - 1).fill('_').join(' ') : '')).join('   ');
}
function clozeText(c) {
  const i = String(c.ex || '').toLowerCase().indexOf(String(c.en || '').toLowerCase());
  return i < 0 ? '' : c.ex.slice(0, i) + '____' + c.ex.slice(i + c.en.length);
}
function rvType(c) {
  if (rv.mode !== 'mix') return rv.mode;
  if (rv.types[c.id]) return rv.types[c.id];
  const w = [['pt-en', 2], ['en-pt', 2], ['listen', 1]];
  if (c.pt) w.push(['type', 2]);
  if (c.ex && c.en.length >= 3 && wordCount(c.en) <= 5 && clozeText(c)) w.push(['cloze', 2]);
  const f = formsParse(c.forms);
  if (f && f.type.indexOf('verbo') === 0 && f.list.length >= 3) w.push(['forms', 2]);
  const opts = w.filter((x) => x[0] !== rv.lastType);
  const pool = (opts.length ? opts : w).flatMap((x) => Array(x[1]).fill(x[0]));
  return (rv.types[c.id] = pool[Math.floor(Math.random() * pool.length)]);
}

function renderReview() {
  const el = $('#reviewBody');
  if (!rv.active) {
    const due = dueSession().length, waitingNew = dueCards().length - due;
    const learned = cards.filter((c) => !c.retired && c.interval >= 21).length;
    el.innerHTML = '<div class="stats"><div class="stat"><b>' + due + '</b><span class="muted small">para revisar</span></div>' +
      '<div class="stat"><b>' + cards.filter((c) => !c.retired).length + '</b><span class="muted small">cartões</span></div>' +
      '<div class="stat"><b>' + learned + '</b><span class="muted small">dominados</span></div>' +
      '<div class="stat"><b>' + streakDays() + '</b><span class="muted small">dias seguidos</span></div></div>' +
      '<h3>Modo</h3><div class="seg" id="modeSeg">' +
      [['mix', 'Misturado'], ['pt-en', 'Português para inglês'], ['en-pt', 'Inglês para português'], ['listen', 'Só áudio']].map((m) => '<button data-mode="' + m[0] + '" class="' + (rv.mode === m[0] ? 'active' : '') + '">' + m[1] + '</button>').join('') + '</div>' +
      '<p class="muted small" style="margin-top:2px">' + ({ mix: 'Cada cartão aparece de um jeito diferente: tradução, escrever, ouvir, completar a frase e formas do verbo. A ordem também é aleatória.', 'pt-en': 'Veja em português e tente dizer em inglês em voz alta antes de virar.', 'en-pt': 'Veja o inglês e lembre o significado.', listen: 'Ouça a frase e tente entender antes de virar.' })[rv.mode] + '</p>' +
      (cards.length === 0
        ? '<div class="box">Ainda não tem cartões. Converse na aba Conversa e os cartões aparecem aqui.</div>'
        : '<div class="row" style="margin-top:14px"><button class="btn primary grow" id="startReview"' + (due ? '' : ' disabled') + '>Revisar agora (' + due + ')</button></div>' +
          '<div class="row" style="margin-top:10px"><button class="btn grow" id="startExtra">Treinar 10 cartões aleatórios</button></div>' +
          (waitingNew > 0 ? '<p class="muted small">' + waitingNew + ' cartões novos esperam para os próximos dias (limite de ' + settings.newPerSession + ' novos por sessão, ajustável em Ajustes).</p>' : '') +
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
  const speakBtn = '<button class="btn small" data-act="speak" data-text="' + esc(c.en) + '">Ouvir</button><button class="btn small" data-act="speak-slow" data-text="' + esc(c.en) + '">Devagar</button><button class="btn small" data-act="shadow" data-text="' + esc(c.en) + '">Repetir</button>';
  const ty = rvType(c);
  if (ty === 'pt-en') {
    front = '<div class="tag">Como se diz em inglês?</div><div class="big">' + esc(c.pt || c.en) + '</div>';
    back = '<hr><div class="big" style="color:var(--good)">' + esc(c.en) + '</div><div class="row">' + speakBtn + '</div>';
  } else if (ty === 'en-pt') {
    front = '<div class="tag">O que significa?</div><div class="big">' + esc(c.en) + '</div><div class="row">' + speakBtn + '</div>';
    back = '<hr><div class="big" style="color:var(--good)">' + esc(c.pt || '(sem tradução)') + '</div>';
  } else if (ty === 'type') {
    front = '<div class="tag">Escreva em inglês</div><div class="big">' + esc(c.pt) + '</div>' +
      (rv.revealed ? '' : '<input class="field" id="rvTyped" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Digite aqui e toque em Conferir" style="margin-top:12px">');
    const df = rv.revealed ? diffHTML(rv.typed || '', c.en) : null;
    back = '<hr>' + (df ? (norm(rv.typed) === norm(c.en) ? '<div class="why" style="color:var(--good)">Certo!</div>' : isAltAnswer(c, rv.typed) ? '<div class="pt"><span class="lab">Você escreveu</span> <span class="dg">' + esc(rv.typed) + '</span></div><div class="why" style="color:var(--good)">Sinônimo aceito! Também serve.</div>' : '<div class="pt"><span class="lab">Você escreveu</span> ' + (rv.typed ? df.a : '(nada)') + '</div>') : '') +
      '<div class="big" style="color:var(--good)">' + esc(c.en) + '</div><div class="row">' + speakBtn + '</div>';
  } else if (ty === 'cloze') {
    front = '<div class="tag">Complete a frase</div><div class="big">' + esc(clozeText(c)) + '</div>' + (c.ex_pt ? '<div class="pt">' + esc(c.ex_pt) + '</div>' : '') + (c.pt ? '<div class="pt"><span class="lab">Dica</span> ' + esc(c.pt) + '</div>' : '') +
      (rv.revealed ? '' : rv.hint ? '<div class="big" style="letter-spacing:3px">' + esc(hintText(c.en)) + '</div>' : '<div class="row"><button class="btn small" id="rvHint">Dar a primeira letra</button></div>');
    back = '<hr><div class="big" style="color:var(--good)">' + esc(c.en) + '</div><div class="row">' + speakBtn + '</div>';
  } else if (ty === 'forms') {
    const f = formsParse(c.forms);
    front = '<div class="tag">Passado e particípio de</div><div class="big">' + esc(f ? f.list[0] : c.en) + '</div>' + (c.pt ? '<div class="pt">' + esc(c.pt) + '</div>' : '');
    back = '<hr>';   // as formas (com áudio) aparecem logo abaixo, junto do resto do cartão
  } else {
    front = '<div class="tag">Ouça e tente entender</div><div class="row">' + speakBtn + '</div>';
    back = '<hr><div class="big">' + esc(c.en) + '</div><div class="pt">' + esc(c.pt) + '</div>';
  }
  const note = cardExtraHTML(c);

  el.innerHTML = '<div class="row small muted"><span class="grow">' + (rv.extra ? 'Treino extra' : 'Revisão') + '</span><span>' + rv.done + ' de ' + rv.total + '</span></div>' +
    '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
    '<div class="fcard" id="fcard">' + front + (rv.revealed ? back + note : '') + '</div>' +
    (rv.revealed
      ? '<div class="grades" style="grid-template-columns:repeat(' + (rv.retry[c.id] ? 2 : 4) + ',1fr)">' + [['Errei', 0], ['Difícil', 1], ['Bom', 2], ['Fácil', 3]].filter((g) => !rv.retry[c.id] || g[1] < 2).map((g) => '<button class="g' + g[1] + '" data-grade="' + g[1] + '">' + g[0] + '<small>' + (rv.extra ? '' : fmtWait(c, g[1])) + '</small></button>').join('') + '</div>'
      : '<button class="btn primary" style="width:100%" id="reveal">Mostrar resposta</button>') +
    '<div class="acts" style="margin-top:14px"><button class="btn small" data-rvedit="' + c.id + '">Editar</button><button class="btn small" data-rvretire="' + c.id + '">Aposentar</button><button class="btn small danger" data-rvdel="' + c.id + '">Apagar</button></div>' +
    '<div class="row" style="margin-top:10px;justify-content:center"><button class="btn small ghost" id="endReview">Encerrar sessão</button></div>';

  if (!rv.revealed && ty === 'listen') speak(c.en);
  if (!rv.revealed && ty === 'type') { const ti = $('#rvTyped'); if (ti) ti.focus(); }
}

function startReview(extra) {
  let q;
  if (extra) q = shuffle(cards.filter((c) => !c.retired)).slice(0, 10).map((c) => c.id);
  else q = shuffle(dueSession()).slice(0, 30).map((c) => c.id);   // 30 sorteados entre TODOS os vencidos
  if (!q.length) return;
  rv = Object.assign(rv, { active: true, queue: q, extra: !!extra, revealed: false, total: q.length, done: 0, types: {}, lastType: '', typed: '', retry: {}, hint: false });
  renderReview();
}

function gradeCard(g) {
  const id = rv.queue.shift();
  const c = cards.find((x) => x.id === id);
  rv.lastType = rv.types[id] || ''; delete rv.types[id]; rv.typed = ''; rv.hint = false;
  markStudied();
  let reset = false;
  if (c && !rv.extra) { Object.assign(c, schedule(c, g)); saveCards(); reset = g === 1 && c.interval === 0; }
  if (reset) toast('3 vezes difícil: cartão reiniciado');
  if (g === 0) rv.retry[id] = true; else delete rv.retry[id];   // só o botão Errei limita a repetição a Errei ou Difícil   // errou: na repetição só vale Errei ou Difícil
  if (g === 0 || reset) { const at = Math.min(rv.queue.length, 2 + Math.floor(Math.random() * 3)); rv.queue.splice(at, 0, id); } else { rv.done++; }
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
  const re = t.closest('[data-rvedit]');
  if (re) { editId = re.dataset.rvedit; editDraft = null; editMsg = ''; cardFilter = ''; switchTab('cards'); return; }
  const rt = t.closest('[data-rvretire]');
  if (rt) {
    const c = cards.find((x) => x.id === rt.dataset.rvretire);
    if (c) { retireCard(c); saveCards(); rv.queue = rv.queue.filter((x) => x !== c.id); rv.done++; rv.revealed = false; toast('Cartão aposentado. Ele sai das revisões e fica guardado em Cartões.'); renderReview(); }
    return;
  }
  const rd = t.closest('[data-rvdel]');
  if (rd) {
    if (!confirm('Apagar este cartão?')) return;
    cards = cards.filter((x) => x.id !== rd.dataset.rvdel); saveCards();
    rv.queue = rv.queue.filter((id) => id !== rd.dataset.rvdel); rv.revealed = false; toast('Cartão apagado'); renderReview(); return;
  }
  if (t.closest('#startReview')) return startReview(false);
  if (t.closest('#startExtra')) return startReview(true);
  if (t.closest('#endReview')) { rv.active = false; renderReview(); updateBadge(); return; }
  if (t.closest('#rvHint')) { rv.hint = true; renderReview(); return; }
  if (t.closest('#reveal')) {
    const ti = $('#rvTyped'); rv.typed = ti ? ti.value.trim() : '';
    const c0 = cards.find((x) => x.id === rv.queue[0]);
    rv.revealed = true; renderReview();
    if (c0 && ['pt-en', 'type', 'cloze'].includes(rvType(c0))) speak(c0.en);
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
  const q = makeLocalQuestionRaw(c, pool);
  q.ex = c.ex || ''; q.ex_pt = c.ex_pt || '';
  if (q.speakQuestion === c.en && q.q === 'Toque em Ouvir') q.tr = c.pt || '';   // ditado: mostra a tradução depois de responder
  return q;
}

function formsQuestion(c, pool) {
  const f = formsParse(c.forms);
  if (!f || f.type.indexOf('verbo') !== 0 || f.list.length < 4) return null;
  const asks = [[1, 'o passado (past simple)'], [2, 'o particípio (past participle)']];
  const [idx, label] = asks[Math.floor(Math.random() * asks.length)];
  const base = f.list[0], answer = f.list[idx];
  const wrong = new Set();
  f.list.forEach((x, i) => { if (i !== idx && x !== answer) wrong.add(x); });
  pool.forEach((x) => { const g = formsParse(x.forms); if (g && x.id !== c.id && g.type.indexOf('verbo') === 0 && g.list[idx] && g.list[idx] !== answer) wrong.add(g.list[idx]); });
  const opts = shuffle(shuffle(Array.from(wrong).filter((x) => x !== answer)).slice(0, 3).concat(answer));
  if (new Set(opts).size < 3) return null;
  return { id: c.id, kind: 'mc', prompt: 'Qual é ' + label + ' de "' + base + '"?', q: base + (c.pt ? ' (' + c.pt + ')' : ''), options: opts, answer, explain: 'Formas: ' + f.list.join(' · '), speakAnswer: answer };
}

function makeLocalQuestionRaw(c, pool) {
  if (c.forms && Math.random() < 0.3) { const fq = formsQuestion(c, pool); if (fq) return fq; }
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

function errorsPanelHTML() {
  let h = '<h3 style="margin-top:22px">Onde você mais erra</h3>';
  if (!errorsLog.length) return h + '<p class="muted small">Quando a IA corrigir suas frases na conversa, os tipos de erro aparecem aqui, com um quiz só do que você erra.</p>';
  const cnt = {};
  errorsLog.forEach((e) => { const k = errType(e.type); cnt[k] = (cnt[k] || 0) + 1; });
  const keys = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  const max = cnt[keys[0]];
  h += keys.map((k) => '<div class="erow"><div class="grow"><div class="small">' + esc(ERROR_TYPES[k]) + ' <span class="muted">(' + cnt[k] + ')</span></div><div class="bar"><i style="width:' + Math.round(cnt[k] / max * 100) + '%"></i></div></div>' +
    '<div class="row" style="flex-wrap:nowrap"><button class="btn small" data-errq="' + k + '">Meus erros</button><button class="btn small" data-errai="' + k + '">Frases novas</button></div></div>').join('');
  return h + '<div class="row" style="margin-top:10px"><button class="btn grow" data-errq="all">Treinar todos os meus erros</button><button class="btn grow" data-errai="all">Frases novas da IA</button></div>' +
    '<p class="muted small">Meus erros: você corrige as frases que errou de verdade. Frases novas: a IA cria exemplos diferentes do mesmo tipo de erro.</p>' +
    '<p class="muted small">' + errorsLog.length + ' erros registrados nas suas conversas.</p>';
}

function startErrorQuiz(type) {
  const seen = new Set();
  const list = shuffle(errorsLog.filter((e) => (type === 'all' || errType(e.type) === type) && e.original && e.corrected)).filter((e) => { const k = norm(e.corrected); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
  if (!list.length) { toast('Ainda não há erros desse tipo'); return; }
  qz = { items: list.map((e) => ({ id: '', kind: 'type', prompt: 'Esta frase tem um erro. Escreva ela corrigida:', q: e.original, answer: e.corrected, explain: e.why, tr: e.pt || '', speakAnswer: e.corrected })),
    i: 0, score: 0, missed: [], answered: false, loading: false, title: type === 'all' ? 'Seus erros mais comuns' : 'Seus erros: ' + ERROR_TYPES[type] };
  renderQuiz();
}

function startLocalQuiz() {
  const usable = cards.filter((c) => c.en && !c.retired);
  if (usable.length < 4) { toast('Precisa de pelo menos 4 cartões'); return; }
  const pool = usable.filter((c) => c.pt);
  const pick = shuffle(usable).slice(0, 10);
  const items = pick.map((c) => makeLocalQuestion(c, pool.length >= 4 ? pool : usable)).filter((q) => q.kind === 'type' || (q.options && new Set(q.options).size === q.options.length && q.options.length >= 2));
  qz = { items, i: 0, score: 0, missed: [], answered: false, loading: false, title: 'Quiz dos seus cartões' };
  renderQuiz();
}

const AI_QUIZ_SYSTEM = () => 'You create English practice quizzes for a Brazilian Portuguese speaker (level ' + settings.level + '). Respond with ONLY a JSON object: {"questions":[{"sentence":"an English sentence with exactly one blank written as ____","options":["A","B","C","D"],"answer":0,"sentence_pt":"tradução natural da frase completa para português do Brasil, com a resposta certa no lugar da lacuna","explain_pt":"explicação curta em português do Brasil"}]}. "answer" is the 0-based index of the correct option. Exactly one option must be correct; wrong options must be plausible (same word type, tempting mistakes).';

// Pede perguntas de lacuna à IA e abre o quiz. Serve para o quiz geral e para o treino por tipo de erro.
async function runAIQuiz(user, title) {
  if (qz.loading) return;
  qz.loading = true; renderQuiz();
  try {
    const raw = await callAI(AI_QUIZ_SYSTEM(), [{ role: 'user', content: user }]);
    const qs = (raw.questions || []).filter((q) => q && q.sentence && Array.isArray(q.options) && q.options.length >= 3 && Number.isInteger(q.answer) && q.options[q.answer] != null);
    if (!qs.length) throw new Error('BAD_JSON');
    const items = qs.slice(0, 8).map((q) => {
      const right = String(q.options[q.answer]);
      return { kind: 'mc', prompt: 'Complete a frase:', q: String(q.sentence), options: shuffle(Array.from(new Set(q.options.map(String)))), answer: right, explain: String(q.explain_pt || ''), tr: String(q.sentence_pt || ''), speakAnswer: String(q.sentence).replace('____', right) };
    });
    qz = { items, i: 0, score: 0, missed: [], answered: false, loading: false, title };
  } catch (e) {
    qz.loading = false;
    toast(friendlyError(e));
  }
  renderQuiz();
}

function startAIQuiz() {
  if (cards.length < 3) { toast('Salve alguns cartões primeiro'); return; }
  const sample = shuffle(cards).slice(0, 14).map((c) => '- ' + c.en).join('\n');
  return runAIQuiz('Here are phrases the learner is studying:\n' + sample + '\n\nCreate 6 fill-in-the-blank questions that reuse these words, phrases and the grammar they show (tenses, prepositions, collocations), in new sentences about everyday life.', 'Quiz com IA');
}

// Frases novas, criadas pela IA, treinando o tipo de erro que você mais comete.
function startAIErrorQuiz(type) {
  const seen = new Set();
  const ex = errorsLog.slice().reverse().filter((e) => (type === 'all' || errType(e.type) === type) && e.original && e.corrected).filter((e) => { const k = norm(e.corrected); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
  if (!ex.length) { toast('Ainda não há erros desse tipo'); return; }
  const what = type === 'all' ? 'a mix of the mistakes below' : 'this kind of mistake: ' + ERROR_TYPES[type];
  const lines = ex.map((e) => '- wrong: "' + e.original + '" / right: "' + e.corrected + '"' + (e.why ? ' (' + e.why + ')' : '')).join('\n');
  return runAIQuiz('The learner keeps making ' + what + '.\nExamples of their real mistakes:\n' + lines + '\n\nCreate 6 NEW fill-in-the-blank questions that practice exactly these grammar points, in different everyday situations (include a couple about studying or working in medicine). Use different sentences from the examples. The wrong options must be the tempting mistakes this learner makes. In explain_pt, state the rule in one short sentence.', type === 'all' ? 'Mais prática dos seus erros' : 'Mais prática: ' + ERROR_TYPES[type]);
}

function renderQuiz() {
  const el = $('#quizBody');
  if (qz.loading) { el.innerHTML = '<div class="welcome"><div class="thinking" style="justify-content:center"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div><p class="muted">Criando o quiz com seus cartões...</p></div>'; return; }

  if (!qz.items.length) {
    el.innerHTML = '<h2>Quiz</h2><p class="muted">Teste o que você já salvou. Você pode fazer um quiz direto dos cartões ou deixar a IA criar frases novas com lacunas usando o que você está estudando.</p>' +
      '<div class="row" style="margin-top:12px"><button class="btn primary grow" id="qLocal">Quiz dos meus cartões</button></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn grow" id="qAI">Quiz com IA (lacunas)</button></div>' +
      '<p class="muted small">' + cards.length + ' cartões salvos. O quiz dos cartões precisa de pelo menos 4.</p>' + errorsPanelHTML();
    return;
  }

  if (qz.i >= qz.items.length) {
    const total = qz.items.length;
    el.innerHTML = '<div class="score">' + qz.score + '/' + total + '</div><p style="text-align:center" class="muted">' + qz.title + '</p>' +
      (qz.missed.length ? '<h3>Para rever</h3>' + qz.missed.map((m) => '<div class="item"><div class="txt">' + compareHTML(m, m.chosen) + (m.explain ? '<div class="why">' + esc(m.explain) + '</div>' : '') + '</div></div>').join('') : '<div class="box">Gabaritou! Muito bom.</div>') +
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
    body += '<input class="typed" id="typed" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Digite a frase em inglês"' + (qz.answered || qz.judging ? ' disabled' : '') + '>' +
      (qz.answered || qz.judging ? '' : '<button class="btn primary" style="width:100%" id="check">Conferir</button>');
  }
  body += '<div id="fb">' + (qz.judging ? '<div class="thinking" style="margin:12px 0"><span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="muted small">Conferindo com a IA... (aceito frases diferentes, se estiverem certas)</span></div>' : '') + '</div>';
  el.innerHTML = body;
  if (qz.judging) { const t = $('#typed'); if (t) t.value = qz.judgingText || ''; }
  if (qz.answered && qz.last) paintFeedback(qz.last);
}

const fillBlank = (sentence, word, cls) => esc(sentence).replace('____', '<span class="' + cls + '">' + esc(word) + '</span>');

// Mostra, em vermelho, o que você errou e, em verde, o que era certo.
function compareHTML(q, chosen) {
  if (q.kind === 'type') {
    const df = diffHTML(chosen, q.answer);
    return '<div class="cmp"><div><span class="lab">Você escreveu</span>' + df.a + '</div><div><span class="lab">Certo</span>' + df.b + '</div></div>';
  }
  if (String(q.q).includes('____')) {
    return '<div class="cmp"><div><span class="lab">Você marcou</span>' + fillBlank(q.q, chosen, 'dr') + '</div><div><span class="lab">Certo</span>' + fillBlank(q.q, q.answer, 'dg') + '</div></div>';
  }
  return '<div class="cmp"><div><span class="lab">Você marcou</span><span class="dr">' + esc(chosen) + '</span></div><div><span class="lab">Certo</span><span class="dg">' + esc(q.answer) + '</span></div></div>';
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
    const t = $('#typed');
    if (t) { t.value = f.chosen; t.classList.add(f.ok ? 'okc' : 'badc'); }
  }
  let detail = '';
  if (!f.ok || f.close) detail = compareHTML(q, f.chosen);
  else detail = '<div style="margin-top:4px">' + (String(q.q).includes('____') ? fillBlank(q.q, q.answer, 'dg') : '<span class="dg">' + esc(q.answer) + '</span>') + '</div>';
  const ai = f.ai || null;
  const title = ai && ai.verdict === 'correct' && !f.close && norm(f.chosen) !== norm(q.answer) ? 'Correto! Sua frase é diferente da resposta, mas está certa'
    : ai && ai.verdict === 'almost' ? 'Quase! A ideia está certa, mas tem um errinho'
    : f.ok ? (f.close ? 'Certo (quase, confira a grafia)' : 'Correto!') : 'Não foi dessa vez';
  let aiHTML = '';
  if (ai) {
    if (ai.comment) aiHTML += '<div class="why">' + esc(ai.comment) + '</div>';
    if (ai.verdict === 'almost' && ai.fixed) aiHTML += '<div class="cmp"><span class="lab">Sua frase</span> ' + diffHTML(ai.fixed, f.chosen).b.replace(/class="dg"/g, 'class="dr"') + '<br><span class="lab">Corrigida</span> ' + diffHTML(f.chosen, ai.fixed).b + '</div>';
  }
  const alts = f.alts && f.alts.length ? '<div class="alts"><span class="lab">Outras formas de dizer</span>' + f.alts.map((a) => '<div class="alt"><span>' + esc(a.en) + '</span>' + (a.pt ? '<span class="muted small"> ' + esc(a.pt) + '</span>' : '') + ' <button class="btn small" data-act="speak" data-text="' + esc(a.en) + '">Ouvir</button></div>').join('') + '</div>' : '';
  const ctx = (q.tr ? '<div class="pt"><span class="lab">Tradução</span> ' + esc(q.tr) + '</div>' : '') +
    (q.ex ? '<div class="pt"><span class="lab">Exemplo</span> ' + esc(q.ex) + (q.ex_pt ? '<br><span class="muted">' + esc(q.ex_pt) + '</span>' : '') + '</div>' : '');
  const canAlts = q.kind === 'type' && q.q !== 'Toque em Ouvir' && hasAnyKey() && !(f.alts && f.alts.length);
  $('#fb').innerHTML = '<div class="feedback ' + (f.ok ? 'ok' : 'no') + '"><b>' + title + '</b>' +
    detail + aiHTML + ctx +
    (q.explain ? '<div class="why">' + esc(q.explain) + '</div>' : '') + alts +
    '<div class="actions"><button class="btn small" data-act="speak" data-text="' + esc(q.speakAnswer || q.answer) + '">Ouvir</button>' +
    (canAlts ? '<button class="btn small" id="qAlts"' + (qz.loadingAlts ? ' disabled>Buscando...' : '>Outras formas de dizer') + '</button>' : '') + '</div></div>' +
    '<button class="btn primary" style="width:100%;margin-top:6px" id="qNext">' + (qz.i + 1 >= qz.items.length ? 'Ver resultado' : 'Próxima') + '</button>';
}

const hasAnyKey = () => ['gemini', 'groq', 'custom'].some((p) => hasKey(p));

function finishAnswer(q, ok, close, chosen, extra) {
  qz.answered = true; qz.judging = false; markStudied();
  qz.last = Object.assign({ ok, close, chosen }, extra || {});
  if (ok) qz.score++;
  else {
    qz.missed.push(Object.assign({}, q, { chosen, explain: (extra && extra.ai && extra.ai.comment) || q.explain }));
    const almost = extra && extra.ai && extra.ai.verdict === 'almost';
    const c = !almost && q.id && cards.find((x) => x.id === q.id);
    if (c && c.due > Date.now()) { c.due = Date.now(); saveCards(); }
  }
  renderQuiz();
}

// Frase digitada que não bate com a do cartão: a IA confere se ela está certa de outro jeito.
async function judgeTyped(q, chosen) {
  const sys = 'You grade a Brazilian Portuguese speaker\'s English answer in a quiz. Decide by MEANING, not by exact wording. "correct" = natural, grammatical English that says the same thing as the target, even with different words or structure. "almost" = same meaning, but with a grammar, tense, word-form or spelling mistake. "wrong" = different meaning or not understandable. Respond with ONLY JSON: {"verdict":"correct|almost|wrong","fixed":"the learner\'s sentence minimally corrected (only when almost)","comment":"one short sentence in Brazilian Portuguese naming the exact mistake or confirming why it works","alternatives":[{"en":"another natural way to say the target meaning","pt":"tradução em português"}]} with 3 different alternatives.';
  const user = JSON.stringify({ task: q.prompt, meaning_in_portuguese_or_sentence: q.q, target_answer: q.answer, learner_answer: chosen });
  return callAI(sys, [{ role: 'user', content: user }], (o) => o && ['correct', 'almost', 'wrong'].includes(o.verdict), { quiet: true, budget: 15000, timeout: 20000 });
}

async function answerQuiz(chosen) {
  if (qz.answered || qz.judging) return;
  const q = qz.items[qz.i];
  let ok = false, close = false;
  if (q.kind === 'mc') ok = chosen === q.answer;
  else {
    const a = norm(chosen), b = norm(q.answer);
    ok = a === b;
    if (!ok && a && b.length > 6 && lev(a, b) <= 1) { ok = true; close = true; }
  }
  const dictation = q.kind === 'type' && q.q === 'Toque em Ouvir';
  if (q.kind === 'type' && !ok && !dictation && hasAnyKey()) {
    qz.judging = true; qz.judgingText = chosen; renderQuiz();
    try {
      const r = await judgeTyped(q, chosen);
      if (qz.items[qz.i] !== q || qz.answered) return;
      const S = (x) => String(x == null ? '' : x).trim();
      const ai = { verdict: r.verdict, fixed: S(r.fixed), comment: S(r.comment) };
      const alts = Array.isArray(r.alternatives) ? r.alternatives.filter((x) => x && S(x.en)).slice(0, 3).map((x) => ({ en: S(x.en), pt: S(x.pt) })) : [];
      return finishAnswer(q, r.verdict === 'correct', false, chosen, { ai, alts });
    } catch (e) {
      if (qz.items[qz.i] !== q || qz.answered) return;
      toast('Não consegui conferir com a IA; usei só a comparação simples.');
    }
  }
  finishAnswer(q, ok, close, chosen);
}

async function fetchAlts() {
  const q = qz.items[qz.i];
  if (!q || !qz.last || qz.loadingAlts) return;
  qz.loadingAlts = true; paintFeedback(qz.last);
  try {
    const sys = 'You give natural alternative ways to say an English sentence. Respond with ONLY JSON: {"alternatives":[{"en":"","pt":"tradução em português do Brasil"}]} with 3 different, natural alternatives that keep the same meaning (different words or structure).';
    const r = await callAI(sys, [{ role: 'user', content: q.answer }], (o) => o && Array.isArray(o.alternatives) && o.alternatives.length, { quiet: true });
    qz.last.alts = r.alternatives.filter((x) => x && x.en).slice(0, 3).map((x) => ({ en: String(x.en).trim(), pt: String(x.pt || '').trim() }));
  } catch (e) { toast(friendlyError(e)); }
  qz.loadingAlts = false;
  if (qz.items[qz.i] === q && qz.last) paintFeedback(qz.last);
}

function onQuizClick(e) {
  const t = e.target;
  const act = t.closest('[data-act]');
  if (act) { if (act.dataset.act === 'speak') speak(act.dataset.text); return; }
  const eq = t.closest('[data-errq]');
  if (eq) return startErrorQuiz(eq.dataset.errq);
  const ea = t.closest('[data-errai]');
  if (ea) return startAIErrorQuiz(ea.dataset.errai);
  if (t.closest('#qLocal')) return startLocalQuiz();
  if (t.closest('#qAI')) return startAIQuiz();
  if (t.closest('#qExit')) { qz = { items: [], i: 0, score: 0, missed: [], answered: false, loading: false, title: '' }; renderQuiz(); return; }
  if (t.closest('#qNext')) { qz.i++; qz.answered = false; qz.last = null; renderQuiz(); return; }
  if (t.closest('#qAlts')) return fetchAlts();
  if (t.closest('#check')) { const v = $('#typed').value.trim(); if (v) answerQuiz(v); return; }
  const o = t.closest('[data-opt]');
  if (o && !qz.answered) answerQuiz(qz.items[qz.i].options[+o.dataset.opt]);
}

/* ---------------- Lista de cartões ---------------- */

let cardFilter = '';
let editId = null, editDraft = null, editMsg = '', editBusy = false;

function editFormHTML(c) {
  const d = editDraft || { en: c.en, pt: c.pt, ex: c.ex || '', ex_pt: c.ex_pt || '', note: c.note || '', forms: c.forms || '', alts: c.alts || '' };
  const f = (id, label, v, ph) => '<label class="lbl">' + label + '</label><textarea class="field" id="' + id + '" rows="2" placeholder="' + esc(ph || '') + '">' + esc(v) + '</textarea>';
  return '<div class="item edit"><div class="txt">' +
    f('edEn', 'Inglês', d.en) + f('edPt', 'Português', d.pt) + f('edEx', 'Exemplo em inglês (opcional)', d.ex) + f('edExPt', 'Tradução do exemplo (opcional)', d.ex_pt) + f('edForms', 'Formas (opcional), ex.: verbo: go · went · gone · going', d.forms || '') + f('edAlts', 'Também serve no exemplo (opcional), ex.: danger, threat', d.alts || '') + f('edNote', 'Observação (opcional)', d.note) + f('edAsk', 'Pedir algo à IA (opcional), ex.: adicione o sentido de oposição, da água para o vinho', d.ask || '') +
    (editMsg ? '<div class="box" style="margin-top:10px">' + editMsg + '</div>' : '') +
    '<div class="row" style="margin-top:10px;flex-wrap:wrap">' +
    '<button class="btn primary" data-ed="save"' + (editBusy ? ' disabled' : '') + '>Salvar</button>' +
    '<button class="btn" data-ed="ai"' + (editBusy ? ' disabled' : '') + '>' + (editBusy ? 'Avaliando...' : 'Avaliar com IA') + '</button>' +
    '<button class="btn" data-ed="cancel">Cancelar</button></div>' +
    '<p class="muted small" style="margin:6px 0 0">Avaliar com IA confere o inglês, os sentidos, a tradução e o exemplo, e preenche os campos com a versão corrigida. Se quiser algo específico, escreva em "Pedir algo à IA". Você ainda precisa tocar em Salvar.</p>' +
    '</div></div>';
}

/* ---------------- Importar histórico de palavras (colar texto) ---------------- */

const IMPORT_MAX = 400, IMPORT_CHARS = 6000;
let imp = { open: false, text: '', busy: false, cancel: false, msg: '' };

const IMPORT_SYSTEM = () => [
  'The text below was copied from the history of a tutor chat where an English learner (Brazilian, reads manga, manhwa and manhua in English) saved words and expressions he found. It may contain the learner\'s lines, the tutor\'s explanations, numbering, bullets, meanings in Portuguese or English, and example sentences.',
  'Extract EVERY word, phrasal verb, idiom or expression the learner wanted to learn: the items he asked about or saved, in the order they appear. Do not include the tutor\'s extra synonyms or related words, greetings, chatter, grammar explanations or example sentences (unless the item itself is a whole-sentence expression).',
  '"item" is the word or expression written cleanly (fix an obvious typo, drop numbering and bullets). "given" is the meaning or explanation that came with that item in the text, short, in its original language, or empty if there is none. No duplicates.',
  'Respond with ONLY JSON: {"items":[{"item":"","given":""}]}'
].join('\n');

// Texto que já é só uma lista (uma palavra ou expressão por linha, ou separadas por vírgula): não precisa de IA para separar.
function cleanImportList(text) {
  const parts = String(text).split(/[\n,;]+/).map((x) => x.replace(/^\s*(?:[-–•*]|\d+[.)])\s*/, '').trim()).filter(Boolean);
  if (parts.length < 2) return null;
  if (!parts.every((x) => wordCount(x) <= 5 && x.length <= 48 && !/[:=()—–.?!]|\s-\s/.test(x))) return null;
  return parts.map((x) => ({ item: x, given: '' }));
}

function chunkText(text, size) {
  const out = []; let cur = '';
  String(text).split('\n').forEach((line) => {
    while (line.length > size) { if (cur) { out.push(cur); cur = ''; } out.push(line.slice(0, size)); line = line.slice(size); }
    if ((cur + '\n' + line).length > size && cur) { out.push(cur); cur = line; } else cur = cur ? cur + '\n' + line : line;
  });
  if (cur.trim()) out.push(cur);
  return out;
}

function impStatus(msg) { imp.msg = msg; if (currentTab === 'cards') renderCards(); }

async function runImport(text) {
  if (imp.busy) return;
  if (busy) { toast('Aguarde a conversa terminar'); return; }
  imp.busy = true; imp.cancel = false; cancelFlag = false;
  const S = (x) => String(x == null ? '' : x).trim();
  let wl = null;
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { wl = l; if (!imp.busy) l.release(); }).catch(() => {}); } catch (e) { /* ignore */ }
  let made = 0, existed = 0, missing = [], stoppedBy = null;
  try {
    // 1) separar as palavras
    let items = cleanImportList(text);
    if (!items) {
      items = [];
      const parts = chunkText(text, IMPORT_CHARS);
      for (let i = 0; i < parts.length; i++) {
        if (imp.cancel) throw new Error('CANCELLED');
        impStatus('Lendo o texto... parte ' + (i + 1) + ' de ' + parts.length);
        const raw = await callAI(IMPORT_SYSTEM(), [{ role: 'user', content: parts[i] }], (o) => o && Array.isArray(o.items), { quiet: true, budget: 80000, timeout: 60000 });
        raw.items.forEach((x) => { const it = S(x && x.item); if (it && it.length <= 60) items.push({ item: it, given: S(x.given) }); });
      }
    }
    const seen = new Set(), todo = [];
    items.forEach((x) => { const k = norm(x.item); if (!k || seen.has(k)) return; seen.add(k); todo.push(x); });
    if (!todo.length) throw new Error('NO_ITEMS');
    const have = new Set(cards.map((c) => norm(c.en)));
    const fresh = todo.filter((x) => !have.has(norm(x.item))).slice(0, IMPORT_MAX);
    existed = todo.length - fresh.length;
    // 2) criar os cartões em lotes
    for (let i = 0; i < fresh.length; i += BULK_CHUNK) {
      if (imp.cancel) throw new Error('CANCELLED');
      const chunk = fresh.slice(i, i + BULK_CHUNK);
      impStatus('Criando cartões... ' + Math.min(i + BULK_CHUNK, fresh.length) + ' de ' + fresh.length);
      try {
        const payload = chunk.map((x) => x.given ? { item: x.item, given: x.given } : x.item);
        const raw = await callAI(BULK_SYSTEM(), [{ role: 'user', content: JSON.stringify({ items: payload }) }], (o) => o && Array.isArray(o.cards) && o.cards.length > 0, { quiet: true, budget: 80000, timeout: 60000 });
        const list = raw.cards.filter((c) => c && S(c.en) && S(c.pt) && S(c.en).length <= 120)
          .map((c) => ({ en: S(c.en), pt: S(c.pt), ex: S(c.ex), ex_pt: S(c.ex_pt), note: S(c.note), forms: S(c.forms), alts: S(c.alts), kind: 'vocabulário' }));
        made += addCards(list);
        const got = new Set(raw.cards.map((c) => norm(S(c && c.item)))); const got2 = new Set(list.map((c) => norm(c.en)));
        chunk.forEach((x) => { if (!got.has(norm(x.item)) && !got2.has(norm(x.item))) missing.push(x.item); });
      } catch (e) {
        if (String(e && e.message) === 'CANCELLED') throw e;
        stoppedBy = e; missing = missing.concat(fresh.slice(i).map((x) => x.item)); break;
      }
      if (i + BULK_CHUNK < fresh.length) await sleep(1000);
    }
    if (made) markStudied();
    imp.text = stoppedBy || missing.length ? missing.join('\n') : '';
    const parts2 = [made + (made === 1 ? ' cartão criado' : ' cartões criados')];
    if (existed) parts2.push(existed + ' já existiam');
    if (missing.length) parts2.push(missing.length + ' ficaram de fora e continuam na caixa para você tentar de novo');
    imp.msg = parts2.join('. ') + '.';
    if (stoppedBy) imp.msg += ' Parei por um erro: ' + friendlyError(stoppedBy);
  } catch (e) {
    const m = String(e && e.message);
    imp.msg = (made ? made + ' cartões criados antes de parar. ' : '') + (m === 'CANCELLED' ? 'Importação cancelada.' : m === 'NO_ITEMS' ? 'Não achei palavras nesse texto.' : friendlyError(e));
  } finally {
    imp.busy = false;
    if (wl) { try { wl.release(); } catch (e) { /* ignore */ } }
    toast(imp.msg.split('.')[0]);
    if (currentTab === 'cards') renderCards();
  }
}

/* ---------------- Preencher formas dos cartões antigos ---------------- */

let ff = { busy: false, cancel: false, msg: '' };
const FORMS_CHUNK = 25;
const FORMS_SYSTEM = () => ['You add grammar forms and alternative words to English flashcards for a Brazilian Portuguese speaker. You receive a list of cards {id, en, pt, ex, needForms, needAlts}. For each card return {id, forms, alts}, using the meaning in "pt" to choose the right part of speech. Fill "forms" only when needForms is true and "alts" only when needAlts is true; otherwise return an empty string for that field.', FORMS_RULE, ALTS_RULE, 'Return one entry per card, with the same id. Respond with ONLY JSON: {"cards":[{"id":"","forms":"","alts":""}]}'].join('\n');

// Frases inteiras não têm formas: marca como resolvidas sem gastar IA.
const formsSkippable = (c) => wordCount(c.en) > 5 || c.kind === 'frase' || c.kind === 'correção';
const needForms = (c) => !c.formsDone && !c.forms;
const needAlts = (c) => !c.altsDone && !c.alts && !!c.ex;
const formsPending = () => cards.filter((c) => c.en && !formsSkippable(c) && (needForms(c) || needAlts(c)));

async function runFillForms() {
  if (ff.busy) return;
  if (busy) { toast('Aguarde a conversa terminar'); return; }
  let changed = false;
  cards.forEach((c) => {
    if (formsSkippable(c)) { if (!c.formsDone) { c.formsDone = true; changed = true; } if (!c.altsDone) { c.altsDone = true; changed = true; } }
    else if (!c.altsDone && !c.ex) { c.altsDone = true; changed = true; }   // sem exemplo não há o que completar
  });
  if (changed) saveCards();
  const todo = formsPending();
  if (!todo.length) { ff.msg = 'Todos os cartões já foram verificados.'; renderCards(); return; }
  ff.busy = true; ff.cancel = false; cancelFlag = false;
  let wl = null;
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { wl = l; if (!ff.busy) l.release(); }).catch(() => {}); } catch (e) { /* ignore */ }
  const S = (x) => String(x == null ? '' : x).trim();
  let filled = 0, noforms = 0, err = null;
  try {
    for (let i = 0; i < todo.length; i += FORMS_CHUNK) {
      if (ff.cancel) throw new Error('CANCELLED');
      const chunk = todo.slice(i, i + FORMS_CHUNK);
      ff.msg = 'Preenchendo... ' + Math.min(i + FORMS_CHUNK, todo.length) + ' de ' + todo.length; if (currentTab === 'cards') renderCards();
      try {
        const raw = await callAI(FORMS_SYSTEM(), [{ role: 'user', content: JSON.stringify({ cards: chunk.map((c) => ({ id: c.id, en: c.en, pt: c.pt, ex: c.ex || '', needForms: needForms(c), needAlts: needAlts(c) })) }) }], (o) => o && Array.isArray(o.cards), { quiet: true, budget: 80000, timeout: 60000 });
        raw.cards.forEach((r) => {
          const c = r && cards.find((x) => x.id === S(r.id));
          if (!c) return;
          let got = false;
          if (needForms(c)) { c.forms = S(r.forms); c.formsDone = true; if (c.forms) got = true; else noforms++; }
          if (needAlts(c)) { c.alts = S(r.alts); c.altsDone = true; if (c.alts) got = true; }
          if (got) filled++;
        });
        saveCards();
      } catch (e) {
        if (String(e && e.message) === 'CANCELLED') throw e;
        err = e; break;
      }
      if (i + FORMS_CHUNK < todo.length) await sleep(1000);
    }
    const left = formsPending().length;
    ff.msg = filled + (filled === 1 ? ' cartão foi completado' : ' cartões foram completados') + (noforms ? ', ' + noforms + ' sem formas (preposições, expressões fixas...)' : '') + '.' +
      (left ? ' Faltam ' + left + '; toque de novo para continuar.' : '') + (err ? ' Parei por um erro: ' + friendlyError(err) : '');
  } catch (e) {
    ff.msg = (filled ? filled + ' preenchidos antes de parar. ' : '') + (String(e && e.message) === 'CANCELLED' ? 'Cancelado.' : friendlyError(e));
  } finally {
    ff.busy = false;
    if (wl) { try { wl.release(); } catch (e) { /* ignore */ } }
    toast(ff.msg.split('.')[0]);
    if (currentTab === 'cards') renderCards();
  }
}

/* ---------------- Reavaliar todos os cartões com IA ---------------- */

let rr = { busy: false, cancel: false, msg: '' };
const REREVIEW_CHUNK = 10;
const REREVIEW_SYSTEM = () => [
  'You are a careful bilingual teacher (English and Brazilian Portuguese) reviewing flashcards for a Brazilian learner. You receive {"cards":[{id, en, pt, ex, ex_pt, note, forms, alts}]}. For each card return the improved version, keeping the same id.',
  'Never discard a meaning that is already on the card unless it is wrong. The learner may have written the Portuguese side sloppily or with several meanings: keep them all and clean them up.',
  '"senses" lists every common meaning of the item "en" worth knowing, up to 3, the most useful first, always including the meanings already on the card. Many idioms and words have more than one use: "night and day" means "o tempo todo" (all the time) and also "da água para o vinho" (completely different). For each sense: "pt" is the natural Brazilian Portuguese equivalent, an idiom for an idiom and NEVER a word-for-word translation (never "noite e dia"); "label" is a 1 to 3 word clarification in Portuguese when there is more than one sense, otherwise empty; "ex" is a natural English sentence that uses the item in exactly that sense (keep the existing example for the first sense if it is already good); "ex_pt" is its natural Brazilian Portuguese translation.',
  '"note" is an optional short note in Brazilian Portuguese about register or nuance, or empty. Do not repeat the senses in it. Keep a useful existing note.',
  FORMS_RULE, ALTS_RULE + ' (Use the example of the first sense.)',
  'Return one entry per card. Respond with ONLY JSON: {"cards":[{"id":"","senses":[{"pt":"","label":"","ex":"","ex_pt":""}],"note":"","forms":"","alts":""}]}'
].join('\n');

const rrPending = () => cards.filter((c) => c.en && !c.aiRev && !formsSkippable(c));
const rrUndoable = () => cards.filter((c) => c.prev).length;

async function runReReview() {
  if (rr.busy) return;
  if (busy) { toast('Aguarde a conversa terminar'); return; }
  let todo = rrPending();
  if (!todo.length) {
    if (!confirm('Todos já foram reavaliados. Reavaliar todos de novo?')) return;
    cards.forEach((c) => { delete c.aiRev; }); saveCards(); todo = rrPending();
    if (!todo.length) { rr.msg = 'Não há cartões para reavaliar.'; renderCards(); return; }
  }
  rr.busy = true; rr.cancel = false; rr.msg = ''; cancelFlag = false;
  let wl = null;
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { wl = l; if (!rr.busy) l.release(); }).catch(() => {}); } catch (e) { /* ignore */ }
  const S = (x) => String(x == null ? '' : x).trim();
  let done = 0, changed = 0, err = null;
  try {
    for (let i = 0; i < todo.length; i += REREVIEW_CHUNK) {
      if (rr.cancel) throw new Error('CANCELLED');
      const chunk = todo.slice(i, i + REREVIEW_CHUNK);
      rr.msg = 'Reavaliando... ' + Math.min(i + REREVIEW_CHUNK, todo.length) + ' de ' + todo.length; if (currentTab === 'cards') renderCards();
      try {
        const payload = chunk.map((c) => ({ id: c.id, en: c.en, pt: c.pt || '', ex: c.ex || '', ex_pt: c.ex_pt || '', note: c.note || '', forms: c.forms || '', alts: c.alts || '' }));
        const raw = await callAI(REREVIEW_SYSTEM(), [{ role: 'user', content: JSON.stringify({ cards: payload }) }], (o) => o && Array.isArray(o.cards), { quiet: true, budget: 90000, timeout: 70000 });
        raw.cards.forEach((r) => {
          const c = r && cards.find((x) => x.id === S(r.id));
          if (!c || c.aiRev) return;
          const m = composeReview(r);
          if (!m) return;
          const next = { pt: m.pt, ex: m.ex || c.ex || '', ex_pt: m.ex ? m.ex_pt : (c.ex_pt || ''), note: m.note || c.note || '', forms: S(r.forms) || c.forms || '', alts: S(r.alts) || c.alts || '' };
          const prev = { pt: c.pt || '', ex: c.ex || '', ex_pt: c.ex_pt || '', note: c.note || '', forms: c.forms || '', alts: c.alts || '' };
          if (Object.keys(prev).some((k) => prev[k] !== next[k])) { c.prev = prev; Object.assign(c, next); changed++; }
          c.formsDone = true; c.altsDone = true; c.aiRev = 1; done++;
        });
        saveCards();
      } catch (e) {
        if (String(e && e.message) === 'CANCELLED') throw e;
        err = e; break;
      }
      if (i + REREVIEW_CHUNK < todo.length) await sleep(1000);
    }
    const left = rrPending().length;
    rr.msg = done + (done === 1 ? ' cartão reavaliado' : ' cartões reavaliados') + ', ' + changed + (changed === 1 ? ' mudou' : ' mudaram') + '.' +
      (left ? ' Faltam ' + left + '; toque de novo para continuar.' : '') + (err ? ' Parei por um erro: ' + friendlyError(err) : '');
  } catch (e) {
    rr.msg = (done ? done + ' reavaliados antes de parar. ' : '') + (String(e && e.message) === 'CANCELLED' ? 'Cancelado.' : friendlyError(e));
  } finally {
    rr.busy = false;
    if (wl) { try { wl.release(); } catch (e) { /* ignore */ } }
    toast(rr.msg.split('.')[0]);
    if (currentTab === 'cards') renderCards();
  }
}

function undoReReview() {
  const n = rrUndoable();
  if (!n) return;
  if (!confirm('Voltar ' + n + (n === 1 ? ' cartão' : ' cartões') + ' para como estavam antes da reavaliação?')) return;
  cards.forEach((c) => { if (c.prev) { Object.assign(c, c.prev); delete c.prev; delete c.aiRev; } });
  saveCards(); rr.msg = n + (n === 1 ? ' cartão voltou' : ' cartões voltaram') + ' ao que era antes.'; renderCards();
}

/* ---------------- Procurar cartões repetidos ---------------- */

const lev1 = (a, b) => {   // true se a e b diferem em no máximo 1 letra
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
};

function findDupGroups() {
  const ok = new Set(LS.get('su_dupok', []));
  const keys = cards.map((c) => dupKey(c.en));
  const parent = cards.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const byKey = new Map();
  keys.forEach((k, i) => { if (!k) return; if (byKey.has(k)) parent[find(i)] = find(byKey.get(k)); else byKey.set(k, i); });
  const uniq = Array.from(byKey.keys()).filter((k) => k.length >= 5 && k.indexOf(' ') < 0);   // palavras soltas: aceita 1 letra de diferença (typo)
  for (let a = 0; a < uniq.length; a++) for (let b = a + 1; b < uniq.length; b++) {
    if (Math.abs(uniq[a].length - uniq[b].length) <= 1 && lev1(uniq[a], uniq[b])) parent[find(byKey.get(uniq[a]))] = find(byKey.get(uniq[b]));
  }
  const groups = new Map();
  cards.forEach((c, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(c); });
  return Array.from(groups.values()).filter((g) => g.length > 1 && !ok.has(g.map((c) => c.id).sort().join('+')));
}

let dupView = null;

function dupHTML() {
  if (!dupView) return '';
  if (!dupView.length) return '<p class="small" style="margin:8px 0 0">Nenhum cartão repetido. Tudo certo!</p>';
  return '<p class="muted small" style="margin:8px 0">' + dupView.length + (dupView.length === 1 ? ' grupo parecido' : ' grupos parecidos') + '. Toque em "Manter este" no que você quer guardar, ou em "São diferentes".</p>' +
    dupView.map((g, gi) => '<div class="item" style="display:block"><div class="meta">Grupo ' + (gi + 1) + '</div>' +
      g.map((c) => '<div class="row" style="justify-content:space-between;align-items:flex-start;gap:8px;margin:8px 0"><div class="txt"><div class="en">' + esc(c.en) + '</div><div class="pt" style="margin:2px 0 0">' + esc(c.pt) + '</div>' +
        '<div class="meta">' + (c.reps ? 'revisado ' + c.reps + 'x, intervalo ' + c.interval + ' d' : 'ainda não revisado') + '</div></div>' +
        '<button class="btn small" data-dupkeep="' + c.id + '" data-g="' + gi + '">Manter este</button></div>').join('') +
      '<div class="row" style="margin-top:6px"><button class="btn small" data-dupok="' + gi + '">São diferentes</button></div></div>').join('');
}

let showRetired = false, cardLimit = 40, toolsOpen = false;
const retireSuggestions = () => cards.filter((c) => !c.retired && ((c.streak || 0) >= 5 || c.interval >= 180));

function renderCards() {
  const el = $('#cardsBody');
  const f = fold(cardFilter).trim();
  const nRet = cards.filter((c) => c.retired).length;
  if (!nRet) showRetired = false;
  const sugg = retireSuggestions().length;
  const all = cards.slice().sort((a, b) => b.created - a.created).filter((c) => !!c.retired === showRetired && (!f || c.id === editId || fold(c.en).includes(f) || fold(c.pt).includes(f) || fold(c.note).includes(f)));
  const list = all.slice(0, Math.max(cardLimit, all.findIndex((c) => c.id === editId) + 1));
  el.innerHTML = '<div class="row" style="justify-content:space-between;align-items:baseline"><h2 style="margin:14px 0 8px">Meus cartões</h2><span class="muted small">' + cards.filter((c) => !c.retired).length + ' ativos</span></div>' +
    '<input class="field" id="cardSearch" placeholder="Buscar..." value="' + esc(cardFilter) + '">' +
    (nRet ? '<div class="seg" id="retSeg" style="margin:10px 0"><button data-ret="0" class="' + (showRetired ? '' : 'active') + '">Ativos</button><button data-ret="1" class="' + (showRetired ? 'active' : '') + '">Aposentados (' + nRet + ')</button></div>' : '') +
    (sugg && !showRetired ? '<div class="banner"><span><b>' + sugg + '</b> ' + (sugg === 1 ? 'cartão dominado' : 'cartões dominados') + '</span><button class="btn small" id="retireAll">Aposentar ' + sugg + '</button></div>' : '') +
    '<details class="box tools" id="toolsBox"' + (toolsOpen || imp.busy || ff.busy || rr.busy ? ' open' : '') + '><summary><b>Ferramentas</b> <span class="muted small">importar, completar, reavaliar, repetidos</span></summary>' +
    (!showRetired ? '<div class="box"><div class="row" style="justify-content:space-between;align-items:center"><span>Cartões dominados <span class="muted small">(' + sugg + ')</span></span>' + (sugg ? '<button class="btn small" id="retireAll2">Aposentar ' + sugg + '</button>' : '') + '</div>' + (sugg ? '' : '<p class="small" style="margin:6px 0 0">Nenhum ainda. Quando um cartão for marcado Fácil 5 vezes seguidas, ou chegar a 180 dias de intervalo, ele aparece aqui.</p>') + '<p class="muted small" style="margin:6px 0 0">São os que você marcou Fácil 5 vezes seguidas ou que já voltam só depois de 6 meses. Aposentar tira da revisão. O cartão fica guardado, volta sozinho depois do prazo de Ajustes (padrão 12 meses) e dá pra restaurar antes.</p></div>' : '') +
    '<details class="box" id="impBox"' + (imp.open || imp.busy ? ' open' : '') + '><summary>Importar muitas palavras (colar texto)</summary>' +
    '<p class="muted small" style="margin:8px 0">Cole uma lista de palavras e expressões, ou o histórico inteiro de outro tutor. A IA separa tudo e cria um cartão para cada uma, com significado, exemplo e nota. Até ' + IMPORT_MAX + ' por vez.</p>' +
    '<textarea class="field" id="impText" rows="6" placeholder="cunning&#10;run out of&#10;gullible..."' + (imp.busy ? ' disabled' : '') + '>' + esc(imp.text) + '</textarea>' +
    '<div class="row" style="margin-top:10px">' + (imp.busy ? '<button class="btn danger" id="impCancel">Cancelar</button>' : '<button class="btn primary" id="impGo">Importar</button>') + '</div>' +
    (imp.msg ? '<p class="small" id="impMsg" style="margin:8px 0 0">' + esc(imp.msg) + '</p>' : '') + '</details>' +
    '<div class="box"><div class="row" style="justify-content:space-between;align-items:center"><span>Formas e sinônimos <span class="muted small">(passado, plural, também serve...)</span></span>' +
    (ff.busy ? '<button class="btn small danger" id="ffCancel">Cancelar</button>' : '<button class="btn small" id="ffGo">Preencher</button>') + '</div>' +
    '<p class="muted small" style="margin:6px 0 0">' + (ff.busy ? '' : formsPending().length + ' cartões ainda sem formas ou sinônimos. ') + 'A IA completa os cartões antigos, em lotes. Só preenche o que falta.</p>' +
    (ff.msg ? '<p class="small" style="margin:6px 0 0">' + esc(ff.msg) + '</p>' : '') + '</div>' +
    '<div class="box"><div class="row" style="justify-content:space-between;align-items:center"><span>Reavaliar todos com IA</span>' +
    (rr.busy ? '<button class="btn small danger" id="rrCancel">Cancelar</button>' : '<button class="btn small" id="rrGo">Reavaliar</button>') + '</div>' +
    '<p class="muted small" style="margin:6px 0 0">A IA revisa os cartões antigos: junta os vários sentidos, troca tradução literal por expressão natural e completa exemplo, formas e sinônimos. ' + (rr.busy ? '' : rrPending().length + ' ainda não reavaliados. ') + 'Frases inteiras não mudam. Seu progresso de revisão é mantido.</p>' +
    (!rr.busy && rrUndoable() ? '<div class="row" style="margin-top:8px"><button class="btn small" id="rrUndo">Desfazer a reavaliação (' + rrUndoable() + ')</button></div>' : '') +
    (rr.msg ? '<p class="small" style="margin:6px 0 0">' + esc(rr.msg) + '</p>' : '') + '</div>' +
    '<div class="box"><div class="row" style="justify-content:space-between;align-items:center"><span>Cartões repetidos</span><button class="btn small" id="dupGo">Procurar</button></div>' + dupHTML() + '</div>' +
    '<details class="box"><summary>Adicionar cartão manualmente</summary>' +
    '<label class="lbl">Inglês</label><input class="field" id="newEn" placeholder="e.g. I woke up late">' +
    '<label class="lbl">Português (deixe vazio para a IA traduzir)</label><input class="field" id="newPt" placeholder="Acordei tarde">' +
    '<div class="row" style="margin-top:10px"><button class="btn primary" id="addCard">Adicionar</button></div></details></details>' +
    (list.length ? list.map((c) => c.id === editId ? editFormHTML(c) : '<div class="item crd"><div class="txt"><div class="en">' + esc(c.en) + '</div><div class="pt" style="margin:2px 0 0">' + esc(c.pt) + '</div>' +
      cardExtraHTML(c) +
      '<div class="meta">' + esc(c.kind) + ' - ' + (c.retired ? 'aposentado' + (Number(settings.retireReturn) > 0 && c.retiredAt ? ', volta em ' + Math.max(1, Math.ceil((c.retiredAt + settings.retireReturn * 30 * DAY - Date.now()) / (30 * DAY))) + ' mes(es)' : '') : c.due <= Date.now() ? 'para revisar' : 'próxima revisão em ' + Math.max(1, Math.round((c.due - Date.now()) / DAY)) + ' d') + '</div></div>' +
      '<div class="acts"><button class="btn small" data-act="speak" data-text="' + esc(c.en) + '">Ouvir</button><button class="btn small" data-edit="' + c.id + '">Editar</button><button class="btn small" data-' + (c.retired ? 'restore' : 'retire') + '="' + c.id + '">' + (c.retired ? 'Restaurar' : 'Aposentar') + '</button><button class="btn small danger" data-del="' + c.id + '">Apagar</button></div></div>').join('')
      : '<p class="muted">' + (cards.length ? 'Nada encontrado.' : 'Ainda não há cartões. Converse na aba Conversa para criar alguns.') + '</p>') +
    (all.length > list.length ? '<div class="row" style="margin:12px 0"><button class="btn grow" id="moreCards">Mostrar mais (restam ' + (all.length - list.length) + ')</button></div>' : '');
  const s = $('#cardSearch');
  if (cardFilter && !editId) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  if (editId) { const e = $('#edEn'); if (e && !editBusy) e.scrollIntoView && e.scrollIntoView({ block: 'center' }); }
}

function readEditForm() {
  const v = (id) => ($('#' + id) ? $('#' + id).value.trim() : '');
  return { en: v('edEn'), pt: v('edPt'), ex: v('edEx'), ex_pt: v('edExPt'), note: v('edNote'), forms: v('edForms'), alts: v('edAlts'), ask: v('edAsk') };
}

function closeEdit() { editId = null; editDraft = null; editMsg = ''; editBusy = false; }

const REVIEW_SYSTEM = () => [
  'You are a careful bilingual teacher (English and Brazilian Portuguese) reviewing a flashcard that a Brazilian learner created or edited. Be thorough and respect what he wrote.',
  'The learner may type the fields sloppily, mix Portuguese and English, or add a new meaning in Portuguese (for example writing a Portuguese idiom next to the English one). Work out what he meant: a new meaning to ADD, a correction, or a note. Never discard a meaning that is already on the card unless it is wrong. If "learner_request" is not empty, follow it first.',
  '"en" is the English word or expression. Keep it as the learner wrote it, fixing only real errors (spelling, wrong form). Never replace it with a different expression.',
  '"senses" lists every common meaning of "en" that is worth knowing, up to 3, the most useful first, always including the meanings already on the card and any the learner added. Many idioms have more than one use: "night and day" means "o tempo todo" (all the time) and also "da água para o vinho" (completely different). For each sense: "pt" is the natural Brazilian Portuguese equivalent, an idiom for an idiom and NEVER a word-for-word translation (never "noite e dia"); "label" is a 1 to 3 word clarification in Portuguese when there is more than one sense, otherwise empty; "ex" is a natural English sentence that uses "en" in exactly that sense; "ex_pt" is its natural Brazilian Portuguese translation.',
  '"note" is an optional short note in Brazilian Portuguese about register or nuance, or empty. Do not repeat the senses in it.',
  FORMS_RULE, ALTS_RULE + ' (Use the example of the first sense.)',
  '"comment" is one or two short sentences in Brazilian Portuguese saying what you kept, added or changed.',
  'Respond with ONLY JSON: {"en":"","senses":[{"pt":"","label":"","ex":"","ex_pt":""}],"note":"","forms":"","alts":"","comment":""}'
].join('\n');

// Junta a resposta da IA (lista de sentidos) nos campos do cartão.
function composeReview(r) {
  const S = (x) => String(x == null ? '' : x).trim();
  const senses = (Array.isArray(r.senses) ? r.senses : []).filter((x) => x && S(x.pt)).slice(0, 3);
  if (!senses.length) return null;
  const multi = senses.length > 1;
  const pt = senses.map((x) => S(x.pt) + (multi && S(x.label) ? ' (' + S(x.label) + ')' : '')).join('; ');
  const extra = senses.slice(1).filter((x) => S(x.ex)).map((x, i) => 'Sentido ' + (i + 2) + (S(x.label) ? ' (' + S(x.label) + ')' : '') + ': "' + S(x.ex) + '"' + (S(x.ex_pt) ? ' (' + S(x.ex_pt) + ')' : '') + '.').join(' ');
  return { pt, ex: S(senses[0].ex), ex_pt: S(senses[0].ex_pt), note: [S(r.note), extra].filter(Boolean).join(' ') };
}

async function aiReviewCard(c) {
  const d = editDraft;
  const input = { en: d.en, pt: d.pt, ex: d.ex, ex_pt: d.ex_pt, note: d.note, forms: d.forms, alts: d.alts, learner_request: d.ask || '' };
  const r = await callAI(REVIEW_SYSTEM(), [{ role: 'user', content: JSON.stringify(input) }], (o) => o && typeof o.en === 'string' && o.en.trim() && Array.isArray(o.senses) && o.senses.some((x) => x && String(x.pt || '').trim()));
  const S = (x) => String(x == null ? '' : x).trim();
  const before = d.en, beforePt = d.pt;
  const m = composeReview(r);
  const pt = m.pt;
  editDraft = { en: S(r.en) || d.en, pt, ex: m.ex, ex_pt: m.ex_pt, note: m.note, forms: S(r.forms), alts: S(r.alts), ask: '' };
  const df = diffHTML(before, editDraft.en);
  editMsg = '<div>' + esc(S(r.comment) || 'Revisado.') + '</div>' + (df.changed ? '<div class="cmp"><span class="lab">Antes</span> ' + df.a + '<br><span class="lab">Agora</span> ' + df.b + '</div>' : '') +
    (beforePt !== pt ? '<div class="cmp"><span class="lab">Português antes</span> ' + esc(beforePt || '(vazio)') + '<br><span class="lab">Português agora</span> ' + esc(pt) + '</div>' : '');
}

async function onCardsClick(e) {
  const t = e.target;
  const act = t.closest('[data-act]');
  if (act) { if (act.dataset.act === 'speak') speak(act.dataset.text); return; }
  const del = t.closest('[data-del]');
  if (del) {
    if (!confirm('Apagar este cartão?')) return;
    if (editId === del.dataset.del) closeEdit();
    cards = cards.filter((c) => c.id !== del.dataset.del); saveCards(); renderCards(); toast('Cartão apagado'); return;
  }
  const ed = t.closest('[data-edit]');
  if (ed) { editId = ed.dataset.edit; editDraft = null; editMsg = ''; editBusy = false; renderCards(); return; }
  const eb = t.closest('[data-ed]');
  if (eb) {
    const c = cards.find((x) => x.id === editId);
    if (!c) { closeEdit(); renderCards(); return; }
    const what = eb.dataset.ed;
    if (what === 'cancel') { closeEdit(); renderCards(); return; }
    editDraft = readEditForm();
    if (!editDraft.en) { toast('O inglês não pode ficar vazio'); return; }
    if (what === 'save') {
      const dup = cards.some((x) => x.id !== c.id && norm(x.en) === norm(editDraft.en));
      if (dup) { toast('Já existe outro cartão com esse inglês'); return; }
      Object.assign(c, { en: editDraft.en, pt: editDraft.pt, ex: editDraft.ex, ex_pt: editDraft.ex_pt, note: editDraft.note, forms: editDraft.forms || '', formsDone: true, alts: editDraft.alts || '', altsDone: true });
      if (c.src && norm(c.src) === norm(c.en)) c.src = '';
      saveCards(); closeEdit(); renderCards(); toast('Cartão salvo'); return;
    }
    if (what === 'ai') {
      editBusy = true; editMsg = ''; renderCards();
      try { await aiReviewCard(c); } catch (err) { editMsg = esc(friendlyError(err)); }
      editBusy = false; renderCards(); return;
    }
    return;
  }
  if (t.closest('#moreCards')) { cardLimit += 40; renderCards(); return; }
  const rtb = t.closest('[data-ret]');
  if (rtb) { showRetired = rtb.dataset.ret === '1'; cardLimit = 40; renderCards(); return; }
  const rt1 = t.closest('[data-retire]');
  if (rt1) { const c = cards.find((x) => x.id === rt1.dataset.retire); if (c) { retireCard(c); saveCards(); renderCards(); toast('Aposentado. Está em "Aposentados".'); } return; }
  const rs1 = t.closest('[data-restore]');
  if (rs1) { const c = cards.find((x) => x.id === rs1.dataset.restore); if (c) { delete c.retired; delete c.retiredAt; c.due = Date.now(); c.streak = 0; saveCards(); renderCards(); toast('Restaurado: volta para a revisão'); } return; }
  if (t.closest('#retireAll') || t.closest('#retireAll2')) {
    const l = retireSuggestions();
    if (!confirm('Aposentar ' + l.length + (l.length === 1 ? ' cartão dominado' : ' cartões dominados') + '? Eles saem da revisão, mas ficam guardados e dá pra restaurar.')) return;
    l.forEach(retireCard); saveCards(); renderCards(); toast(l.length + ' aposentados'); return;
  }
  if (t.closest('#rrGo')) { runReReview(); renderCards(); return; }
  if (t.closest('#rrCancel')) { rr.cancel = true; cancelRequests(); return; }
  if (t.closest('#rrUndo')) { undoReReview(); return; }
  if (t.closest('#ffGo')) { ff.msg = ''; runFillForms(); renderCards(); return; }
  if (t.closest('#ffCancel')) { ff.cancel = true; cancelRequests(); return; }
  if (t.closest('#dupGo')) { dupView = findDupGroups(); renderCards(); return; }
  const dk = t.closest('[data-dupkeep]');
  if (dk && dupView) {
    const g = dupView[+dk.dataset.g]; if (!g) return;
    const drop = new Set(g.filter((c) => c.id !== dk.dataset.dupkeep).map((c) => c.id));
    if (!confirm('Apagar ' + drop.size + (drop.size === 1 ? ' cartão parecido' : ' cartões parecidos') + ' e manter só este?')) return;
    cards = cards.filter((c) => !drop.has(c.id)); saveCards();
    if (drop.has(editId)) closeEdit();
    dupView = findDupGroups(); renderCards(); toast('Repetidos apagados'); return;
  }
  const dok = t.closest('[data-dupok]');
  if (dok && dupView) {
    const g = dupView[+dok.dataset.dupok]; if (!g) return;
    const ok = LS.get('su_dupok', []); ok.push(g.map((c) => c.id).sort().join('+')); LS.set('su_dupok', ok);
    dupView = findDupGroups(); renderCards(); return;
  }
  if (t.closest('#impGo')) {
    const txt = $('#impText').value.trim();
    if (!txt) { toast('Cole o texto primeiro'); return; }
    imp.text = txt; imp.open = true; imp.msg = '';
    runImport(txt); renderCards(); return;
  }
  if (t.closest('#impCancel')) { imp.cancel = true; cancelRequests(); return; }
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

// Quanto espaço o app usa no aparelho (o Chrome costuma liberar uns 5.000 KB por site).
function storageLine() {
  const kb = (k) => { try { return Math.round((localStorage.getItem(k) || '').length * 2 / 1024); } catch (e) { return 0; } };
  let total = 0; try { Object.keys(localStorage).forEach((k) => { total += kb(k); }); } catch (e) { /* ignore */ }
  return 'Espaço usado: cerca de ' + total + ' KB (cartões ' + kb('su_cards') + ' KB, conversa ' + kb('su_history') + ' KB) de uns 5.000 KB disponíveis. ' + cards.length + ' cartões.';
}

let secOpen = { study: true };

function renderSettings() {
  const el = $('#settingsBody');
  const p = settings.provider;
  const voices = getVoices();
  const sw = (id, label, hint) => '<div class="sw"><div><div>' + label + '</div>' + (hint ? '<div class="muted small">' + hint + '</div>' : '') + '</div><input type="checkbox" id="' + id + '"' + (settings[id] ? ' checked' : '') + '></div>';
  const fld = (id, label, val, ph, type) => '<label class="lbl">' + label + '</label><input class="field" id="' + id + '" type="' + (type || 'text') + '" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(ph || '') + '" value="' + esc(val) + '">';
  const opt = (v, label, cur) => '<option value="' + v + '"' + (cur === v ? ' selected' : '') + '>' + label + '</option>';
  el.innerHTML = '' +
    '<details class="sec" data-sec="study"' + (secOpen.study !== false ? ' open' : '') + '><summary>Estudo</summary><div class="secbody">' +
    ''  +
    '<label class="lbl">Seu nível de inglês</label><select class="field" id="level">' + ['A2', 'B1', 'B2', 'C1'].map((l) => '<option' + (settings.level === l ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
    sw('autoSave', 'Salvar cartões automaticamente', 'Correções, palavras novas e vocabulário viram flashcards sozinhos') +
    sw('autoSpeak', 'Ler a resposta do tutor em voz alta') +
    sw('autoSend', 'Enviar ao terminar de falar', 'Se estiver desligado, você confere o texto e toca em enviar') +
    '<label class="lbl">Cartões novos que entram em cada sessão de revisão</label><select class="field" id="newPerSession">' + [[5, '5'], [10, '10'], [15, '15'], [20, '20'], [30, '30'], [0, 'Sem limite']].map((o) => '<option value="' + o[0] + '"' + (Number(settings.newPerSession) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select><p class="muted small" style="margin:4px 0 0">Isso não limita a criação: a IA continua gerando quantos cartões forem. Só controla quantos cartões que você ainda não estudou aparecem em cada sessão da aba Revisar. Os demais esperam a vez. As revisões dos cartões que você já estudou sempre entram.</p>' +
    '<label class="lbl">Cartões aposentados voltam para a revisão depois de</label><select class="field" id="retireReturn">' + [[6, '6 meses'], [12, '12 meses'], [24, '24 meses'], [0, 'Nunca']].map((o) => '<option value="' + o[0] + '"' + (Number(settings.retireReturn) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select><p class="muted small" style="margin:4px 0 0">É uma conferência rápida de que você não esqueceu. Cada cartão conta a partir do dia em que foi aposentado.</p>'
    + '</div></details>' +
    '<details class="sec" data-sec="look"' + (secOpen.look ? ' open' : '') + '><summary>Aparência</summary><div class="secbody">' +
    ''  +
    '<label class="lbl">Tema</label><select class="field" id="theme">' + opt('auto', 'Automático (segue o celular)', settings.theme) + opt('dark', 'Escuro', settings.theme) + opt('light', 'Claro', settings.theme) + '</select>' +
    '<label class="lbl">Tamanho da letra</label><select class="field" id="fontScale">' + [[0.9, 'Pequena'], [1, 'Normal'], [1.15, 'Grande'], [1.3, 'Muito grande']].map((o) => '<option value="' + o[0] + '"' + (Number(settings.fontScale) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>'
    + '</div></details>' +
    '<details class="sec" data-sec="voice"' + (secOpen.voice ? ' open' : '') + '><summary>Voz e áudio</summary><div class="secbody">' +
    ''  +
    '<label class="lbl">Reconhecimento da sua fala</label><select class="field" id="stt">' +
    opt('auto', 'Automático (Whisper se tiver chave do Groq, senão Gemini)', settings.stt) + opt('gemini', 'Gemini, entende inglês e português (usa a chave do Gemini)', settings.stt) + opt('whisper', 'Whisper, detecta o idioma (aceita palavras em português)', settings.stt) + opt('whisper-en', 'Whisper, só inglês', settings.stt) + opt('browser', 'Microfone do navegador', settings.stt) + '</select>' +
    '<p class="muted small">Com o Gemini ou o Whisper, você toca no microfone, fala o quanto quiser (pode pausar para pensar) e toca de novo para transcrever. Os dois entendem inglês e português na mesma frase. O microfone do navegador entende um idioma por vez: use o botão EN/PT ao lado do microfone para trocar.</p>' +
    fld('sttWords', 'Nomes e palavras que o microfone costuma errar (separe por vírgula)', settings.sttWords, 'Fortaleza, Ceará') +
    '<label class="lbl">Voz que lê o inglês</label><select class="field" id="voice"><option value="">Automática</option>' + voices.map((v) => '<option value="' + esc(v.voiceURI) + '"' + (settings.voiceURI === v.voiceURI ? ' selected' : '') + '>' + esc(v.name + ' (' + v.lang + ')') + '</option>').join('') + '</select>' +
    '<label class="lbl">Velocidade: <span id="rateVal">' + Number(settings.rate).toFixed(2) + '</span></label><input type="range" id="rate" min="0.5" max="1.2" step="0.05" value="' + settings.rate + '" style="width:100%">' +
    '<div class="row" style="margin-top:8px"><button class="btn small" id="voiceTest">Testar voz</button></div>'
    + '</div></details>' +
    '<details class="sec" data-sec="ai"' + (secOpen.ai || !!!(settings.keys.gemini || settings.keys.groq || settings.keys.custom) ? ' open' : '') + '><summary>IA e chaves</summary><div class="secbody">' +
  ''  +
    '<label class="lbl">Provedor principal</label>' +
    '<select class="field" id="provider">' + opt('gemini', 'Google Gemini', p) + opt('groq', 'Groq', p) + opt('custom', 'Outro (avançado)', p) + '</select>' +
    sw('fallback', 'Trocar de provedor sozinho se falhar', 'Se o principal estiver lotado, o app tenta o modelo reserva e os outros provedores que tiverem chave') +
    '<div class="box"><b>Google Gemini</b>' +
    fld('key_gemini', 'Chave da API', settings.keys.gemini, 'Cole sua chave aqui', 'password') +
    '<p class="muted small">Grátis em <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a></p>' +
    fld('model_gemini', 'Modelo', settings.models.gemini) +
    fld('geminiBackup', 'Modelo reserva (usado se o principal estiver lotado)', settings.geminiBackup) + '</div>' +
    '<div class="box"><b>Groq</b>' +
    fld('key_groq', 'Chave da API', settings.keys.groq, 'Cole sua chave aqui', 'password') +
    '<p class="muted small">Grátis em <a href="https://console.groq.com/keys" target="_blank" rel="noopener">console.groq.com/keys</a>. Esta chave também liga o reconhecimento de voz Whisper.</p>' +
    fld('model_groq', 'Modelo', settings.models.groq) + '</div>' +
    '<details class="box"' + (p === 'custom' || settings.customUrl ? ' open' : '') + '><summary><b>Outro provedor (avançado)</b></summary>' +
    '<p class="muted small">Serve para qualquer serviço compatível com o formato da OpenAI (DeepSeek, OpenRouter, Mistral...). Alguns bloqueiam chamadas feitas direto do navegador, e o Testar conexão mostra se é o caso. Confira o endereço e o nome do modelo no site do provedor.</p>' +
    fld('customUrl', 'Endereço base (ex.: https://api.deepseek.com)', settings.customUrl) +
    fld('key_custom', 'Chave da API', settings.keys.custom, '', 'password') +
    fld('model_custom', 'Modelo', settings.models.custom) + '</details>' +
    '<p class="muted small">As chaves ficam só neste aparelho.</p>' +
    '<div class="row" style="margin-top:6px"><button class="btn" id="testBtn">Testar conexão</button><button class="btn small" id="resetModel">Modelos padrão</button></div>'
    + '</div></details>' +
    '<details class="sec" data-sec="data"' + (secOpen.data ? ' open' : '') + '><summary>Dados e backup</summary><div class="secbody">' +
    '<p class="muted small">Tudo fica no navegador deste celular. Se limpar os dados do Chrome, os cartões somem. Faça backup de vez em quando. ' + (stats.lastBackup ? 'Último backup: ' + new Date(stats.lastBackup).toLocaleDateString('pt-BR') + '.' : 'Você ainda não fez nenhum backup.') + '</p>' +
    '<p class="muted small" style="margin:0 0 8px">' + storageLine() + '</p>' +
    '<div class="row"><button class="btn" id="exportBtn">Exportar backup</button><button class="btn" id="importBtn">Importar backup</button><input type="file" id="importFile" accept="application/json" hidden></div>' +
    '<div class="row" style="margin-top:10px"><button class="btn danger small" id="clearChat">Limpar conversa</button></div>' +
    (installEvt ? '<div class="row" style="margin-top:14px"><button class="btn primary" id="installBtn">Instalar o app na tela inicial</button></div>' : '') +
    '<p class="muted small" style="margin-top:16px">Dica: o microfone do navegador às vezes corrige sua gramática sozinho e esconde seus erros. O Whisper costuma escrever o que você realmente disse.</p>'
    + '</div></details>';
}

function onSettingsEvent(e) {
  const t = e.target;
  if (e.type === 'change' || e.type === 'input') {
    const id = t.id || '';
    if (id === 'provider') { settings.provider = t.value; saveSettings(); return; }
    if (id.startsWith('key_')) { settings.keys[id.slice(4)] = t.value.trim(); saveSettings(); updateLangBtn(); return; }
    if (id.startsWith('model_')) { settings.models[id.slice(6)] = t.value.trim(); saveSettings(); return; }
    if (id === 'sttWords') { settings.sttWords = t.value; saveSettings(); return; }
    if (id === 'geminiBackup' || id === 'customUrl') { settings[id] = t.value.trim(); saveSettings(); return; }
    if (id === 'level' || id === 'stt') { settings[id] = t.value; saveSettings(); updateLangBtn(); return; }
    if (id === 'retireReturn') { settings.retireReturn = +t.value; saveSettings(); wakeRetired(); return; }
    if (id === 'newPerSession') { settings.newPerSession = +t.value; saveSettings(); updateBadge(); return; }
    if (id === 'theme' || id === 'fontScale') { settings[id] = id === 'fontScale' ? +t.value : t.value; saveSettings(); applyLook(); return; }
    if (id === 'voice') { settings.voiceURI = t.value; saveSettings(); return; }
    if (id === 'rate') { settings.rate = +t.value; $('#rateVal').textContent = (+t.value).toFixed(2); saveSettings(); return; }
    if (['autoSave', 'autoSpeak', 'autoSend', 'fallback'].includes(id)) { settings[id] = t.checked; saveSettings(); return; }
    if (id === 'importFile' && t.files[0]) { importBackup(t.files[0]); t.value = ''; }
    return;
  }
  if (e.type === 'click') {
    if (t.closest('#testBtn')) testConnection(t.closest('#testBtn'));
    else if (t.closest('#resetModel')) { settings.models.gemini = DEFAULTS.models.gemini; settings.models.groq = DEFAULTS.models.groq; settings.geminiBackup = DEFAULTS.geminiBackup; saveSettings(); renderSettings(); toast('Modelos padrão restaurados'); }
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
    toast(r && r.ok ? 'Conexão funcionando! (' + PROVIDER_NAMES[lastUsed].replace('o outro provedor', 'outro provedor') + ', ' + lastModel + ')' : 'Conectou, mas a resposta veio diferente');
  } catch (e) { toast(friendlyError(e)); }
  btn.disabled = false; btn.textContent = old;
}

function exportBackup() {
  const s = Object.assign({}, settings, { keys: { gemini: '', groq: '', custom: '' } });
  const blob = new Blob([JSON.stringify({ app: 'speak-up', version: 1, exported: new Date().toISOString(), settings: s, cards, history: history.slice(-60), errors: errorsLog.slice(-300), days: stats.days }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'speak-up-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  stats.lastBackup = Date.now(); saveStats();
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
      d.cards.forEach((c) => { const m = cards.find((x) => norm(x.en) === norm(c.en)); if (m && c.due) Object.assign(m, { due: c.due, interval: c.interval, ease: c.ease, reps: c.reps, lapses: c.lapses, streak: c.streak || 0, created: c.created || m.created }); });
      if (Array.isArray(d.errors)) { const have = new Set(errorsLog.map((e) => e.id)); d.errors.forEach((e) => { if (e && e.id && !have.has(e.id)) errorsLog.push(e); }); saveErrors(); }
      if (Array.isArray(d.days)) { stats.days = Array.from(new Set(stats.days.concat(d.days))).sort().slice(-400); saveStats(); }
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
    const sc = e.target.closest('[data-sc]');
    if (sc) { scenarioKey = sc.dataset.sc; LS.set('su_scenario', scenarioKey); return renderChat(); }
    if (e.target.closest('#startBtn')) return startConversation();
    if (e.target.closest('#goSettings')) return switchTab('settings');
    onChatClick(e);
  });
  $('#reviewBody').addEventListener('click', onReviewClick);
  $('#reviewBody').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'rvTyped') { e.preventDefault(); const b = $('#reveal'); if (b) b.click(); } });
  $('#quizBody').addEventListener('click', onQuizClick);
  $('#quizBody').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'typed') { const v = e.target.value.trim(); if (v && !qz.answered) answerQuiz(v); } });
  $('#cardsBody').addEventListener('click', onCardsClick);
  $('#cardsBody').addEventListener('input', (e) => { if (e.target.id === 'cardSearch') { cardFilter = e.target.value; cardLimit = 40; renderCards(); } else if (e.target.id === 'impText') imp.text = e.target.value; });
  $('#cardsBody').addEventListener('toggle', (e) => { if (e.target.id === 'impBox') imp.open = e.target.open; }, true);
  ['click', 'change', 'input'].forEach((ev) => $('#settingsBody').addEventListener(ev, onSettingsEvent));
  $('#settingsBody').addEventListener('toggle', (e) => { const k = e.target && e.target.dataset && e.target.dataset.sec; if (k) secOpen[k] = e.target.open; }, true);
  $('#cardsBody').addEventListener('toggle', (e) => { if (e.target.id === 'toolsBox') toolsOpen = e.target.open; }, true);

  $('#hfBtn').addEventListener('click', () => setHF(!hf));
  $('#newBtn').addEventListener('click', () => {
    if (history.some((h) => !h.hidden) && !confirm('Começar uma nova conversa? O histórico da conversa atual será apagado (seus cartões ficam).')) return;
    if (hf) setHF(false);
    history = []; saveHistory(); renderChat(); switchTab('chat');
  });
  $('#shadow').addEventListener('click', onShadowClick);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act="shadow"]'); if (b) { openShadow(b.dataset.text); return; }
    const sp = e.target.closest('[data-say]'); if (sp) { speak(sp.dataset.say, 0.85); return; }
    const sa = e.target.closest('[data-sayall]');
    if (sa) {
      const list = String(sa.dataset.sayall).split('|').filter(Boolean);
      const run = (i) => { if (i < list.length) speak(list[i], 0.8, () => setTimeout(() => run(i + 1), 250)); };
      run(0);
    }
  });
  $('#micBtn').addEventListener('click', toggleMic);
  $('#langBtn').addEventListener('click', toggleLang);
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

  const lastH = history[history.length - 1];
  if (lastH && lastH.hidden) { history.pop(); saveHistory(); }
  else if (lastH && lastH.role === 'user') {
    lastH.status = 'error';
    lastH.err = 'A resposta não chegou. O celular pode ter pausado o app enquanto a IA respondia.';
    saveHistory();
  }

  updateBadge();
  wakeRetired();
  setInterval(() => { wakeRetired(); updateBadge(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { wakeRetired(); updateBadge(); if (currentTab === 'review' && !rv.active) renderReview(); } });
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }   // pede ao Chrome para não apagar seus dados sozinho
  updateLangBtn();
  renderChat();
  if (LS.get('su_stats', null) === null) saveStats();
  const lastB = stats.lastBackup || stats.since || Date.now();
  if (cards.length >= 5 && Date.now() - lastB > 14 * DAY && stats.reminded !== dayKey()) {
    stats.reminded = dayKey(); saveStats();
    setTimeout(() => toast('Faz mais de 2 semanas sem backup. Vá em Ajustes e toque em Exportar backup.'), 1500);
  }
}

document.addEventListener('DOMContentLoaded', init);
