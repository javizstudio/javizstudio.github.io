'use strict';

// ── SETTINGS ─────────────────────────────────────────────────────────────
const DEFAULT_SETTINGS = { speedMult: 1, fontSize: 16, sfxVol: 70, musicVol: 40 };
let settings = { ...DEFAULT_SETTINGS };

function loadSettings() {
  try { const s = JSON.parse(localStorage.getItem('ts_settings')); if (s) Object.assign(settings, s); } catch(e) {}
}
function persistSettings() {
  try { localStorage.setItem('ts_settings', JSON.stringify(settings)); } catch(e) {}
}
function saveSettings() {
  settings.speedMult = parseFloat(document.getElementById('set-speed').value);
  settings.fontSize  = parseInt(document.getElementById('set-font').value);
  settings.sfxVol    = parseInt(document.getElementById('set-sfx').value);
  settings.musicVol  = parseInt(document.getElementById('set-music').value);
  persistSettings();
  applySettings();
}
function applySettings() {
  document.documentElement.style.setProperty('--word-font-size', settings.fontSize + 'px');
  if (musicGain) musicGain.gain.value = settings.musicVol / 100 * 0.25;
}
function populateSettingsUI() {
  document.getElementById('set-speed').value = settings.speedMult;
  document.getElementById('set-font').value = settings.fontSize;
  document.getElementById('set-sfx').value = settings.sfxVol;
  document.getElementById('set-music').value = settings.musicVol;
  updateSettingLabel(document.getElementById('set-speed'), 'speed-val', '\u00d7');
  updateSettingLabel(document.getElementById('set-font'), 'font-val', 'px');
  updateSettingLabel(document.getElementById('set-sfx'), 'sfx-val', '%');
  updateSettingLabel(document.getElementById('set-music'), 'music-val', '%');
}
function updateSettingLabel(input, spanId, suffix) {
  const v = input.value;
  document.getElementById(spanId).textContent = suffix === '\u00d7' ? ('\u00d7' + v) : (v + suffix);
}
function toggleSettings() {
  const vis = document.getElementById('settings-screen').classList.contains('hidden');
  if (vis) populateSettingsUI();
  document.getElementById('menu-screen').classList.toggle('hidden', vis);
  document.getElementById('settings-screen').classList.toggle('hidden', !vis);
}

// ── SOUND ENGINE ─────────────────────────────────────────────────────────
let audioCtx;
function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
document.addEventListener('click', () => ensureAudio(), { once: true });
document.addEventListener('keydown', () => ensureAudio(), { once: true });

function playTone(freq, duration, type, vol) {
  try {
    const ctx = ensureAudio();
    const v = (vol || 0.15) * (settings.sfxVol / 100);
    if (v <= 0) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(v, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + duration);
  } catch(e) {}
}

// Short electric crackle: filtered noise burst + falling buzz
let zapNoiseBuf = null;
function playZap(big) {
  try {
    const ctx = ensureAudio();
    const v = (big ? 0.22 : 0.1) * (settings.sfxVol / 100);
    if (v <= 0) return;
    const dur = big ? 0.25 : 0.08;
    if (!zapNoiseBuf) {
      zapNoiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
      const d = zapNoiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = zapNoiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = big ? 1800 : 3200; bp.Q.value = 0.9;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(v, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
    noise.connect(bp).connect(ng).connect(ctx.destination);
    noise.start(t); noise.stop(t + dur);

    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(big ? 900 : 1400, t);
    osc.frequency.exponentialRampToValueAtTime(big ? 80 : 400, t + dur);
    og.gain.setValueAtTime(v * 0.35, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(og).connect(ctx.destination);
    osc.start(t); osc.stop(t + dur);
  } catch(e) {}
}

const sfx = {
  keyCorrect()  { playZap(false); },
  sharkFried()  { playZap(true); },
  wordComplete(){ playTone(523, 0.08, 'sine', 0.18); setTimeout(() => playTone(784, 0.12, 'sine', 0.18), 80); },
  wrong()       { playTone(200, 0.15, 'square', 0.12); },
  loseLife()    { playTone(150, 0.3, 'sawtooth', 0.15); setTimeout(() => playTone(120, 0.3, 'sawtooth', 0.12), 150); },
  gameOver()    { [150,130,110,90].forEach((f,i) => setTimeout(() => playTone(f, 0.25, 'sawtooth', 0.13), i*180)); },
  mouseHit()    { playTone(587, 0.07, 'sine', 0.16); setTimeout(() => playTone(880, 0.1, 'sine', 0.16), 70); },
};

// ── BACKGROUND MUSIC (procedural ocean ambience) ─────────────────────────
let musicPlaying = false, musicGain = null, musicNodes = [];

function startMusic() {
  if (musicPlaying) return;
  const ctx = ensureAudio();
  musicGain = ctx.createGain();
  musicGain.gain.value = settings.musicVol / 100 * 0.25;
  musicGain.connect(ctx.destination);

  [65.41, 98.00, 130.81, 196.00].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i < 2 ? 'sine' : 'triangle';
    osc.frequency.value = freq;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.15 + i * 0.08;
    lfoGain.gain.value = 0.03;
    lfo.connect(lfoGain).connect(g.gain);
    lfo.start();
    g.gain.value = 0.06 - i * 0.01;
    osc.connect(g).connect(musicGain);
    osc.start();
    musicNodes.push(osc, lfo);
  });

  const bufSize = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * 0.3;
  const noise = ctx.createBufferSource();
  noise.buffer = buf; noise.loop = true;
  const nf = ctx.createBiquadFilter();
  nf.type = 'lowpass'; nf.frequency.value = 400;
  const ng = ctx.createGain(); ng.gain.value = 0.04;
  noise.connect(nf).connect(ng).connect(musicGain);
  noise.start();
  musicNodes.push(noise);

  musicPlaying = true;
  document.getElementById('btn-music-toggle').textContent = '\ud83d\udd07 Stop Music';
}

function stopMusic() {
  musicNodes.forEach(n => { try { n.stop(); } catch(e) {} });
  musicNodes = []; musicGain = null; musicPlaying = false;
  document.getElementById('btn-music-toggle').textContent = '\ud83c\udfb5 Play Music';
}

function toggleMusic() { musicPlaying ? stopMusic() : startMusic(); }

// ── WORD → EMOJI ICON MAP ───────────────────────────────────────────────
const WORD_ICONS = {
  cat:'🐱',dog:'🐶',run:'🏃',jump:'🤘',fish:'🐟',bird:'🐦',tree:'🌳',book:'📖',
  play:'🎮',rain:'🌧️',sun:'☀️',moon:'🌙',star:'⭐',fire:'🔥',wind:'💨',rock:'🪨',
  sand:'🏖️',wave:'🌊',ship:'🚢',boat:'⛵',frog:'🐸',duck:'🦆',bear:'🐻',wolf:'🐺',
  deer:'🦌',lake:'🌊',hill:'⛰️',road:'🛣️',town:'🏘️',farm:'🌾',
  ocean:'🌊',shark:'🦈',water:'💧',coral:'🪸',beach:'🏖️',storm:'⛈️',cloud:'☁️',
  light:'💡',night:'🌃',earth:'🌍',space:'🚀',plant:'🌱',stone:'🪨',river:'🏞️',
  tiger:'🐯',eagle:'🦅',horse:'🐴',grape:'🍇',apple:'🍎',lemon:'🍋',bread:'🍞',
  chair:'🪑',table:'🥢',phone:'📱',music:'🎵',dance:'💃',smile:'😊',dream:'💭',
  heart:'❤️',brain:'🧠',flame:'🔥',frost:'❄️',green:'🟢',black:'⚫',white:'⚪',
  brown:'🟤',swift:'💨',brave:'🦸',sharp:'🗡️',quiet:'🤫',
  keyboard:'⌨️',dolphin:'🐬',swimming:'🏊',tropical:'🌴',mountain:'🏔️',elephant:'🐘',
  computer:'💻',internet:'🌐',language:'🗣️',practice:'🎯',together:'🤝',birthday:'🎂',
  calendar:'📅',champion:'🏆',discover:'🔍',exciting:'🎉',football:'⚽',grateful:'🙏',
  hospital:'🏥',industry:'🏭',jealousy:'😒',laughter:'😂',magazine:'📰',notebook:'📓',
  obstacle:'🪨',paradise:'🌴',question:'❓',research:'🔬',shoulder:'💪',thousand:'💯',
  umbrella:'☂️',vacation:'✈️',whatever:'🤷',yourself:'🧑',absolute:'💯',balanced:'⚖️',
  captured:'📸',darkness:'🌑',enormous:'🐋',piano:'🎹'
};
function getWordIcon(word) { return WORD_ICONS[word.toLowerCase()] || ''; }

// ── LEVEL DEFINITIONS ──────────────────────────────────────────────────────
const LEVELS = [
  { num:1, name:'Home Row', diff:'easy', desc:'asdf jkl; keys only',
    words:['asd','fds','jkl','lkj','ask','fad','sad','lad','flask','salad','falls','lass','flag','glad','flash','slash','shall','flask','glass','class'],
    speed:28, spawnInterval:3500, maxWords:3, pointsPerWord:10 },
  { num:2, name:'Short Words', diff:'easy', desc:'3\u20134 letter common words',
    words:['cat','dog','run','jump','fish','bird','tree','book','play','rain','sun','moon','star','fire','wind','rock','sand','wave','ship','boat','frog','duck','bear','wolf','deer','lake','hill','road','town','farm'],
    speed:32, spawnInterval:3000, maxWords:4, pointsPerWord:15 },
  { num:3, name:'Medium Words', diff:'medium', desc:'5\u20137 letter words',
    words:['ocean','shark','water','coral','beach','storm','cloud','light','night','earth','space','plant','stone','river','tiger','eagle','horse','grape','apple','lemon','bread','chair','table','phone','music','dance','smile','dream','heart','brain','flame','frost','green','black','white','brown','swift','brave','sharp','quiet'],
    speed:38, spawnInterval:2500, maxWords:5, pointsPerWord:20 },
  { num:4, name:'Long Words', diff:'medium', desc:'7\u201310 letter words',
    words:['keyboard','dolphin','swimming','tropical','mountain','elephant','computer','internet','language','practice','together','birthday','calendar','champion','discover','exciting','football','grateful','hospital','industry','jealousy','keyboard','laughter','magazine','notebook','obstacle','paradise','question','research','shoulder','thousand','umbrella','vacation','whatever','yourself','absolute','balanced','captured','darkness','enormous'],
    speed:42, spawnInterval:2200, maxWords:5, pointsPerWord:30 },
  { num:5, name:'Sentences', diff:'hard', desc:'Full sentences with punctuation',
    words:['The quick brown fox','jumps over the lazy dog','Pack my box with five','dozen liquor jugs','How vexingly quick','daft zebras jump','The five boxing wizards','jump quickly at dawn','Sphinx of black quartz','judge my vow today','Bright vixens jump','dozy fowl quack','Two driven jocks help','fax my big quiz','Five quacking zephyrs','jolt my wax bed','The jay pig fox','climbed the quartz block','Quick zephyrs blow','vexing daft Jim'],
    speed:48, spawnInterval:2800, maxWords:4, pointsPerWord:50 },
  { num:6, name:'Mouse Clicks', diff:'easy', mode:'mouse', desc:'Left & right click targets',
    targetSize:64, lifetime:4000, spawnInterval:2000, maxTargets:4, pointsPerWord:15,
    clickTypes:['left','right'], icons:['\ud83d\udc20','\ud83d\udc19','\ud83e\udd80','\ud83d\udc1a','\ud83d\udc21','\ud83e\udd90','\u2b50','\ud83d\udc1f'] },
  { num:7, name:'Mouse Precision', diff:'medium', mode:'mouse', desc:'Smaller targets, double-click',
    targetSize:44, lifetime:2800, spawnInterval:1500, maxTargets:5, pointsPerWord:25,
    clickTypes:['left','right','double'], icons:['\ud83d\udc20','\ud83d\udc19','\ud83e\udd80','\ud83d\udc1a','\ud83d\udc21','\ud83e\udd90','\u2b50','\ud83d\udc1f'] }
];

// ── STATE ──────────────────────────────────────────────────────────────────
let state = {};
function isMouseLevel(lvl) { return lvl && lvl.mode === 'mouse'; }

function initState(levelNum) {
  const lvl = LEVELS[levelNum - 1];
  state = {
    level: lvl, score: 0, lives: 3, paused: false, running: false,
    words: [], activeWord: null, totalTyped: 0, correctTyped: 0,
    wordsCompleted: 0, startTime: null, spawnTimer: null, animFrame: null,
    wordPool: lvl.words ? shuffle([...lvl.words]) : [], poolIndex: 0,
    mouseTargets: [], mouseClicks: 0, mouseHits: 0,
  };
}

// ── MENU ───────────────────────────────────────────────────────────────────
function buildMenu() {
  const grid = document.getElementById('level-grid');
  grid.innerHTML = '';
  LEVELS.forEach(lvl => {
    const card = document.createElement('div');
    card.className = 'level-card';
    card.innerHTML = `<div class="lc-num">${lvl.num}</div><div class="lc-name">${lvl.name}</div><div class="lc-desc">${lvl.desc}</div><div class="lc-diff diff-${lvl.diff}">${lvl.diff}</div>`;
    card.onclick = () => startGame(lvl.num);
    grid.appendChild(card);
  });
}

function goToMenu() { stopGame(); show('menu-screen'); }

// ── GAME START / STOP ──────────────────────────────────────────────────────
function startGame(levelNum) {
  initState(levelNum);
  show('game-screen');
  measureOcean(); // the ocean has real size only once the game screen is visible
  document.getElementById('words-container').innerHTML = '';
  updateHUD(); spawnBubbles();

  const isMouse = isMouseLevel(state.level);
  document.getElementById('input-area').classList.toggle('hidden', isMouse);
  document.getElementById('mouse-bar').classList.toggle('hidden', !isMouse);
  document.getElementById('ocean').style.cursor = isMouse ? 'crosshair' : 'default';
  document.getElementById('shark-container').classList.toggle('hidden', isMouse);

  state.running = true; state.startTime = Date.now();
  if (isMouse) { scheduleMouseSpawn(); mouseGameLoop(); }
  else { scheduleSpawn(); gameLoop(); const inp = document.getElementById('typing-input'); inp.value = ''; inp.focus(); }
}

function stopGame() {
  state.running = false; state.paused = false;
  clearTimeout(state.spawnTimer); cancelAnimationFrame(state.animFrame);
  state.words = []; state.activeWord = null;
  state.mouseTargets.forEach(t => { clearTimeout(t.timer); t.el?.remove(); });
  state.mouseTargets = [];
}

function restartGame() { startGame(state.level.num); }

// ── GAME LOOP ──────────────────────────────────────────────────────────────
function gameLoop() {
  if (!state.running) return;
  if (!state.paused) { moveWords(); updateHUD(); }
  state.animFrame = requestAnimationFrame(gameLoop);
}

function moveWords() {
  // Cached size: reading clientWidth every frame forces a layout pass
  const oceanW = oceanSize.w;
  const now = Date.now();
  state.words.forEach(w => {
    const elapsed = (now - w.spawnTime) / 1000;
    w.x = w.startX - elapsed * state.level.speed * settings.speedMult;
    // transform runs on the GPU; `left` would re-layout the page every frame
    if (w.el) w.el.style.transform = `translate3d(${w.x}px, ${w.y}px, 0)`;
    // Lose a life when the shark's nose reaches the zapper on the left
    if (w.x < 70 && !w.hit) { w.hit = true; loseLife(w); }
  });
  state.words = state.words.filter(w => !w.hit);
}

// Ocean size, refreshed only on resize
const oceanSize = { w: 800, h: 500 };
function measureOcean() {
  const ocean = document.getElementById('ocean');
  if (!ocean) return;
  oceanSize.w = ocean.clientWidth || oceanSize.w;
  oceanSize.h = ocean.clientHeight || oceanSize.h;
}
window.addEventListener('resize', measureOcean);

// ── WORD SPAWNING ──────────────────────────────────────────────────────────
// Shark artwork: Microsoft Fluent Emoji 3D shark (MIT licence), saved locally.
// Two copies of the same PNG: the normal shark, and a yellow "electrified" copy
// whose filter is applied once; zapping only fades it in/out (cheap).
const SHARK_IMG = 'shark.png?v=1';
new Image().src = SHARK_IMG; // preload so the first shark appears instantly
const SHARK_HTML =
  '<div class="shark-body">' +
    '<img class="shark-img" src="' + SHARK_IMG + '" alt="" draggable="false" decoding="async">' +
    '<img class="shark-img shark-zap" src="' + SHARK_IMG + '" alt="" draggable="false" decoding="async">' +
    '<div class="word-bubble"></div>' +
  '</div>';

// Size the shark to its word without measuring the page (estimate text width).
// Capped so sentences (level 5) don't create giant sharks; their font shrinks
// instead, never below 12px, and may spill slightly past the body.
function sharkSizeFor(text) {
  let fs = (settings.fontSize || 16) + 2;
  const charW = 0.62;                       // average bold glyph width in em
  const fill = 0.75;                        // text may use ~75% of the image width
  const size = Math.max(110, Math.min(190, (text.length * fs * charW) / fill));
  const fit = (size * fill) / (text.length * charW);
  if (fit < fs) fs = Math.max(12, fit);
  return { size: Math.round(size), fs: Math.round(fs) };
}
function scheduleSpawn() {
  if (!state.running) return;
  spawnWord();
  state.spawnTimer = setTimeout(scheduleSpawn, state.level.spawnInterval + Math.random() * 800);
}

function spawnWord() {
  if (state.paused || !state.running) return;
  if (state.words.length >= state.level.maxWords) return;
  const ocean = document.getElementById('ocean');
  const text = nextWord();

  // 3D shark image with the word on its side
  const el = document.createElement('div');
  el.className = 'carrier';
  el.innerHTML = SHARK_HTML;
  const { size, fs } = sharkSizeFor(text);
  el.style.setProperty('--size', size + 'px');
  const bubble = el.querySelector('.word-bubble');
  bubble.style.fontSize = fs + 'px';

  const x = oceanSize.w, y = 6 + Math.random() * Math.max(0, oceanSize.h - size - 12);
  el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  ocean.querySelector('#words-container').appendChild(el);
  const wordObj = { text, el, bubble, size, startX: x, sharkEl: el.querySelector('.shark-body'), x, y, spawnTime: Date.now(), typed: 0, hit: false };
  updateWordDisplay(wordObj);
  state.words.push(wordObj);
  if (!state.activeWord) setActiveWord(wordObj);
}

function nextWord() {
  if (state.poolIndex >= state.wordPool.length) { state.wordPool = shuffle([...state.level.words]); state.poolIndex = 0; }
  return state.wordPool[state.poolIndex++];
}

// ── TYPING INPUT ───────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadSettings(); applySettings(); buildMenu(); spawnBubbles();
  const input = document.getElementById('typing-input');
  input.addEventListener('input', e => {
    if (state.paused || !state.running) { input.value = ''; return; }
    const val = input.value; state.totalTyped++;
    if (!state.activeWord || !state.activeWord.text.startsWith(val)) {
      const match = state.words.find(w => !w.hit && w.text.startsWith(val));
      if (match) setActiveWord(match);
    }
    if (!state.activeWord) { showInputError(input); input.value = ''; return; }
    const word = state.activeWord;
    if (word.text.startsWith(val)) {
      state.correctTyped++; word.typed = val.length;
      updateWordDisplay(word); input.classList.remove('error');
      if (val === word.text) { wordEaten(word); input.value = ''; }
      else { sfx.keyCorrect(); zapShark(word, false); }
    } else { sfx.wrong(); showInputError(input); input.value = val.slice(0, -1); }
  });
  document.getElementById('game-screen').addEventListener('click', () => {
    if (!isMouseLevel(state.level)) document.getElementById('typing-input').focus();
  });
});

function setActiveWord(wordObj) {
  const prev = state.activeWord;
  if (prev) { prev.bubble?.classList.remove('active'); prev.el?.classList.remove('targeted'); }
  state.activeWord = wordObj;
  if (wordObj) { wordObj.bubble?.classList.add('active'); wordObj.el?.classList.add('targeted'); }
  document.getElementById('target-word').textContent = wordObj ? wordObj.text : '\u2014';
}

// Only the text goes inside the shark's body (the emoji pops up when the word is done)
function updateWordDisplay(word) {
  if (!word.bubble) return;
  word.bubble.innerHTML = `<span class="typed">${word.text.slice(0, word.typed)}</span><span class="remaining">${word.text.slice(word.typed)}</span>`;
}

// ── ELECTRIC ZAP EFFECTS ───────────────────────────────────────────────────
// Performance notes: one reusable bolt line (no new nodes per key), positions
// from cached game state (no layout reads), and only transform/opacity animate.
let boltSvg = null, boltLines = null;
function getBolt() {
  if (boltSvg) return boltSvg;
  const NS = 'http://www.w3.org/2000/svg';
  boltSvg = document.createElementNS(NS, 'svg');
  boltSvg.setAttribute('class', 'zap-bolt');
  boltSvg.setAttribute('aria-hidden', 'true');
  boltLines = ['bolt-glow', 'bolt-core'].map(cls => {
    const l = document.createElementNS(NS, 'polyline');
    l.setAttribute('class', cls);
    boltSvg.appendChild(l);
    return l;
  });
  document.getElementById('ocean').appendChild(boltSvg);
  return boltSvg;
}

// Jagged path between two points; wobble is biggest in the middle
function boltPoints(x1, y1, x2, y2, segments, amp) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  let s = x1.toFixed(0) + ',' + y1.toFixed(0);
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const off = (Math.random() * 2 - 1) * amp * Math.sin(Math.PI * t);
    s += ' ' + (x1 + dx * t + nx * off).toFixed(0) + ',' + (y1 + dy * t + ny * off).toFixed(0);
  }
  return s + ' ' + x2.toFixed(0) + ',' + y2.toFixed(0);
}

let boltTimer = null;
function zapShark(word, big) {
  if (!word.sharkEl) return;
  // Zapper sits bottom-left (#shark-container: left 30px, bottom 20px, ~48px icon)
  const x1 = 54, y1 = oceanSize.h - 44;
  // Aim at the shark's body using the position we already track (no layout reads)
  const sz = word.size || 120;
  const x2 = word.x + sz * 0.45, y2 = word.y + sz * 0.42;

  const svg = getBolt();
  const pts = boltPoints(x1, y1, x2, y2, 8, big ? 30 : 18);
  boltLines[0].setAttribute('points', pts);
  boltLines[1].setAttribute('points', pts);
  svg.classList.toggle('big', big);
  svg.classList.add('on');
  clearTimeout(boltTimer);
  boltTimer = setTimeout(() => svg.classList.remove('on'), big ? 200 : 90);

  // Shock: Web Animations restart instantly without forcing a page layout
  if (big) return; // the "fried" animation takes over on the last key
  word.shock?.cancel();
  word.shock = word.sharkEl.animate(
    [
      { transform: 'translate(-3px, 1px)', opacity: 0.55 },
      { transform: 'translate(3px, -1px)', opacity: 1 },
      { transform: 'translate(0, 0)', opacity: 1 },
    ],
    { duration: 140, easing: 'steps(3)' }
  );
  word.el.classList.add('zapped');
  clearTimeout(word.zapTimer);
  word.zapTimer = setTimeout(() => word.el?.classList.remove('zapped'), 140);
}

function wordEaten(word) {
  word.hit = true; state.score += state.level.pointsPerWord; state.wordsCompleted++;
  sfx.sharkFried(); sfx.wordComplete();
  zapShark(word, true);
  // Icon popup placed from tracked position (no getBoundingClientRect)
  const icon = getWordIcon(word.text);
  if (icon) {
    const popup = document.createElement('div');
    popup.className = 'word-icon-popup';
    popup.textContent = icon;
    popup.style.left = (word.x + 30) + 'px';
    popup.style.top = (word.y - 20) + 'px';
    document.getElementById('ocean').appendChild(popup);
    setTimeout(() => popup.remove(), 850);
  }
  // Shark is fried: flips belly-up and sinks away
  if (word.el) {
    word.shock?.cancel();
    clearTimeout(word.zapTimer);
    word.el.classList.remove('zapped');
    word.el.classList.add('fried');
    setTimeout(() => word.el?.remove(), 600);
  }
  state.words = state.words.filter(w => w !== word); state.activeWord = null;
  if (state.words.length > 0) setActiveWord(state.words[0]);
  else document.getElementById('target-word').textContent = '\u2014';
}

function loseLife(word) {
  if (word.el) { word.el.classList.add('wrong'); word.bubble?.classList.add('wrong'); setTimeout(() => word.el?.remove(), 400); }
  if (state.activeWord === word) {
    state.activeWord = null; document.getElementById('typing-input').value = '';
    if (state.words.length > 0) setActiveWord(state.words[0]);
  }
  state.lives--; sfx.loseLife(); updateHUD();
  if (state.lives <= 0) setTimeout(gameOver, 300);
}

// ── HUD ────────────────────────────────────────────────────────────────────
// Only touch the DOM when a value actually changes. Writing text every frame
// (60×/sec) makes the browser re-layout constantly and was the main lag source.
const hudCache = {};
function setHud(id, value) {
  const v = String(value);
  if (hudCache[id] === v) return;
  hudCache[id] = v;
  document.getElementById(id).textContent = v;
}
function updateHUD() {
  setHud('hud-level', state.level?.num ?? '\u2014');
  setHud('hud-score', state.score ?? 0);
  setHud('hud-lives', '\u2764\ufe0f'.repeat(Math.max(0, state.lives)));
  if (isMouseLevel(state.level)) {
    setHud('hud-wpm', state.mouseHits);
    setHud('hud-accuracy', calcMouseAccuracy() + '%');
  } else {
    setHud('hud-wpm', calcWPM());
    setHud('hud-accuracy', calcAccuracy() + '%');
  }
}
function calcWPM() { if (!state.startTime || !state.wordsCompleted) return 0; return Math.round(state.wordsCompleted / ((Date.now() - state.startTime) / 60000)); }
function calcAccuracy() { return state.totalTyped === 0 ? 100 : Math.round((state.correctTyped / state.totalTyped) * 100); }
function calcMouseAccuracy() { return state.mouseClicks === 0 ? 100 : Math.round((state.mouseHits / state.mouseClicks) * 100); }

// ── MOUSE MODE ─────────────────────────────────────────────────────────────
function scheduleMouseSpawn() {
  if (!state.running) return;
  spawnMouseTarget();
  state.spawnTimer = setTimeout(scheduleMouseSpawn, state.level.spawnInterval + Math.random() * 600);
}
function mouseGameLoop() {
  if (!state.running) return;
  if (!state.paused) updateHUD();
  state.animFrame = requestAnimationFrame(mouseGameLoop);
}

function spawnMouseTarget() {
  if (state.paused || !state.running) return;
  if (state.mouseTargets.length >= state.level.maxTargets) return;
  const ocean = document.getElementById('ocean');
  const oW = ocean.clientWidth, oH = ocean.clientHeight, sz = state.level.targetSize;
  const clickType = state.level.clickTypes[Math.floor(Math.random() * state.level.clickTypes.length)];
  const icon = state.level.icons[Math.floor(Math.random() * state.level.icons.length)];
  const label = clickType === 'left' ? 'Left Click' : clickType === 'right' ? 'Right Click' : 'Double Click';
  const el = document.createElement('div');
  el.className = 'mouse-target mt-' + clickType;
  el.style.width = sz + 'px'; el.style.height = sz + 'px';
  el.style.left = (40 + Math.random() * (oW - sz - 80)) + 'px';
  el.style.top = (30 + Math.random() * (oH - sz - 60)) + 'px';
  el.style.setProperty('--lifetime', state.level.lifetime + 'ms');
  el.innerHTML = `<div class="mt-ring"></div><span class="mt-icon">${icon}</span><span class="mt-label">${label}</span>`;
  const target = { el, clickType, hit: false, timer: null };
  target.timer = setTimeout(() => {
    if (!target.hit && state.running) {
      target.hit = true; el.classList.add('mt-miss');
      setTimeout(() => el.remove(), 350);
      state.mouseTargets = state.mouseTargets.filter(t => t !== target);
      state.lives--; sfx.loseLife(); updateHUD();
      if (state.lives <= 0) setTimeout(gameOver, 300);
    }
  }, state.level.lifetime);
  el.addEventListener('mousedown', e => {
    e.preventDefault(); if (target.hit || state.paused) return;
    state.mouseClicks++;
    if (clickType === 'double') return;
    handleMouseHit(target, (clickType === 'left' && e.button === 0) || (clickType === 'right' && e.button === 2));
  });
  el.addEventListener('dblclick', e => {
    e.preventDefault(); if (target.hit || state.paused || clickType !== 'double') return;
    state.mouseClicks++; handleMouseHit(target, true);
  });
  el.addEventListener('contextmenu', e => e.preventDefault());
  ocean.querySelector('#words-container').appendChild(el);
  state.mouseTargets.push(target);
}

function handleMouseHit(target, correct) {
  target.hit = true; clearTimeout(target.timer);
  if (correct) { state.mouseHits++; state.score += state.level.pointsPerWord; state.wordsCompleted++; target.el.classList.add('mt-pop'); sfx.mouseHit(); }
  else { target.el.classList.add('mt-miss'); sfx.wrong(); state.lives--; updateHUD(); if (state.lives <= 0) setTimeout(gameOver, 300); }
  setTimeout(() => target.el?.remove(), 350);
  state.mouseTargets = state.mouseTargets.filter(t => t !== target);
}

// ── PAUSE ──────────────────────────────────────────────────────────────────
function togglePause() {
  state.paused = !state.paused;
  document.getElementById('pause-overlay').classList.toggle('hidden', !state.paused);
  document.getElementById('btn-pause').textContent = state.paused ? '\u25b6 Resume' : '\u23f8 Pause';
  if (!state.paused && !isMouseLevel(state.level)) document.getElementById('typing-input').focus();
}

// ── GAME OVER ──────────────────────────────────────────────────────────────
function gameOver() {
  stopGame();
  const isMouse = isMouseLevel(state.level);
  document.getElementById('go-score').textContent = state.score;
  document.getElementById('go-accuracy').textContent = (isMouse ? calcMouseAccuracy() : calcAccuracy()) + '%';
  document.getElementById('go-words').textContent = state.wordsCompleted;
  const wpmStat = document.getElementById('go-wpm-stat');
  if (isMouse) {
    wpmStat.querySelector('.stat-label').textContent = 'Clicks';
    wpmStat.querySelector('span:last-child').textContent = state.mouseClicks;
    document.getElementById('go-words-stat').querySelector('.stat-label').textContent = 'Targets Hit';
  } else {
    wpmStat.querySelector('.stat-label').textContent = 'WPM';
    wpmStat.querySelector('span:last-child').textContent = calcWPM();
    document.getElementById('go-words-stat').querySelector('.stat-label').textContent = 'Words Typed';
  }
  document.getElementById('gameover-icon').textContent = state.score >= 200 ? '\ud83c\udfc6' : '\ud83d\udc80';
  sfx.gameOver(); show('gameover-screen');
}

// ── BUBBLES ────────────────────────────────────────────────────────────────
function spawnBubbles() {
  const c = document.getElementById('bubbles-container'); if (!c) return; c.innerHTML = '';
  for (let i = 0; i < 8; i++) {
    const b = document.createElement('div'); b.className = 'bubble';
    const sz = 4 + Math.random() * 14;
    b.style.cssText = `width:${sz}px;height:${sz}px;left:${Math.random()*100}%;bottom:${Math.random()*30}%;animation-duration:${4+Math.random()*8}s;animation-delay:${Math.random()*5}s;`;
    c.appendChild(b);
  }
}

// ── HELPERS ────────────────────────────────────────────────────────────────
function show(id) {
  ['menu-screen','game-screen','gameover-screen','settings-screen'].forEach(s => {
    document.getElementById(s).classList.toggle('hidden', s !== id);
  });
}
function showInputError(input) { input.classList.add('error'); setTimeout(() => input.classList.remove('error'), 300); }
function shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random()*(i+1)); [arr[i],arr[j]] = [arr[j],arr[i]]; } return arr; }
