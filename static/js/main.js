// 問答蛇梯 3D — 流程控制：開局、擲骰、答題、事件佇列、電腦對手、鏡頭與鍵盤
import { api, newActionId } from './api.js';
import { World } from './world.js';
import { renderHUD, renderLegend, renderNotes, renderEnd, setResult, showQuestion, showVerdict, hideQuestion } from './hud.js';

const $ = s => document.querySelector(s);
const S = { meta: null, game: null, state: null, flow: 'setup', busy: false, config: null, world: null, cpuTimer: null, results: [] };
window.__snakeq = S;

function toast(msg, info = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('info', info); t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2600);
}
const speed = () => +$('#opt-speed').value;
function hud() {
  if (!S.state) return;
  renderHUD(S.state, S);
  if (S.state.phase === 'question' && S.flow === 'question') showQuestion(S.state, S);
}

// ---------------- 開局設定 ----------------
function buildSeats() {
  const n = +$('#pcount').value, box = $('#seats');
  const old = [...box.querySelectorAll('.seat')].map(r => ({ name: r.querySelector('input[type=text]').value, ai: r.querySelector('select').value === 'ai', acc: +r.querySelector('input[type=range]').value }));
  box.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const L = S.meta.looks[i], o = old[i] || { name: i === 0 ? '玩家1' : `電腦${i + 1}`, ai: i > 0, acc: S.meta.cpu_default };
    const row = document.createElement('div'); row.className = 'seat';
    row.innerHTML = `<span class="sym" style="background:${L.color}">${L.symbol}</span>
      <label>名稱 <input type="text" maxlength="8" value="${o.name}" aria-label="第 ${i + 1} 席名稱"></label>
      <select aria-label="第 ${i + 1} 席身分"><option value="human">真人</option><option value="ai">電腦</option></select>
      <label class="acc">答對率 <input type="range" min="0" max="100" step="10" value="${o.acc}" aria-label="第 ${i + 1} 席電腦答對率"> <output>${o.acc}%</output></label>`;
    const sel = row.querySelector('select'), acc = row.querySelector('.acc'), rng = row.querySelector('input[type=range]');
    sel.value = o.ai ? 'ai' : 'human';
    const upd = () => { acc.hidden = sel.value !== 'ai'; };
    sel.addEventListener('change', upd); upd();
    rng.addEventListener('input', () => { row.querySelector('output').textContent = rng.value + '%'; });
    box.appendChild(row);
  }
}
function openSetup() { clearTimeout(S.cpuTimer); S.flow = 'setup'; buildSeats(); if (!$('#setup').open) $('#setup').showModal(); }

async function startGame(body) {
  S.busy = true;
  const r = await api.newGame(body);
  S.busy = false;
  if (!r.ok) { toast(r.message); openSetup(); return; }
  S.config = body; await begin(r, true);
}
async function begin(r, intro) {
  S.game = { id: r.game_id, token: r.token }; S.state = r.state;
  S.world.setPlayers(r.state.players); S.world.sync(r.state); S.results = []; setResult('開局：所有人在第 0 格（起點外）');
  hideQuestion();
  if ($('#end').open) $('#end').close();
  if (intro) {
    S.flow = 'intro'; hud(); $('#introskip').hidden = false;
    await S.world.intro(); $('#introskip').hidden = true;
  }
  afterSync();
}

function afterSync() {
  const st = S.state;
  if (st.phase === 'over') { finish(); return; }
  if (st.phase === 'question') {
    S.flow = 'question'; hud();
    const cur = st.players[st.current];
    if (!cur.ai) setTimeout(() => { if (S.flow === 'question' && !S.busy) $('#q-input').focus({ preventScroll: true }); }, 30);
    if (matchMedia('(max-width: 820px)').matches && !cur.ai) $('#qcard').scrollIntoView({ block: 'nearest' });
  } else { S.flow = 'idle'; hud(); }
  schedule();
}

// ---------------- 動作 ----------------
async function send(body) {
  S.busy = true; hud();
  const r = await api.action({ game_id: S.game.id, token: S.game.token, seat: S.state.current, version: S.state.version, action_id: newActionId(), ...body });
  S.busy = false;
  if (!r.ok) {
    toast(r.message);
    if (r.state) { S.state = r.state; S.world.sync(r.state); }
    afterSync(); return;
  }
  await playEvents(r.events, r.state);
}

async function roll(fromCpu = false) {
  const st = S.state; if (!st || st.phase !== 'roll' || S.flow !== 'idle' || S.busy) return;
  const cur = st.players[st.current]; if (cur.ai !== fromCpu) return;
  hideQuestion();
  await send({ type: 'roll' });
}

async function answer(text, fromCpu = false) {
  const st = S.state; if (!st || st.phase !== 'question' || S.flow !== 'question' || S.busy) return;
  const cur = st.players[st.current]; if (cur.ai !== fromCpu) return;
  for (const el of document.querySelectorAll('#q-form input, #q-form button')) el.disabled = true;
  await send({ type: 'answer', question_id: st.pending.question.id, answer: fromCpu ? null : text });
}

function describe(events, st) {
  const parts = [];
  for (const e of events) {
    const n = st.players[e.seat]?.name;
    if (e.type === 'roll') parts.push(`${n} 擲出 ${e.value}`);
    if (e.type === 'move') parts.push(`第 ${e.from} → ${e.to} 格${e.bounced ? '（超過 100 反彈）' : ''}`);
    if (e.type === 'question') parts.push(e.kind === 'snake' ? `停在蛇頭，抽題（答錯會滑到 ${e.target}）` : `停在梯底，抽題（答對可爬到 ${e.target}）`);
    if (e.type === 'win') parts.push('剛好抵達 100，獲勝！');
  }
  if (events.length === 2 && events[1].type === 'move') parts.push('普通格不出題');
  return parts.join('，');
}

async function playEvents(events, st) {
  const W = S.world; S.flow = 'anim'; W.anim.skipping = false; W.anim.speed = speed();
  $('#skip').hidden = false; hud();
  let resultText = null;
  try {
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.type === 'roll') await W.playRoll(e);
      else if (e.type === 'move') await W.playMove(e);
      else if (e.type === 'question') await W.playQuestion(e);
      else if (e.type === 'verdict') { resultText = showVerdict(e, events[i + 1], st); await W.playVerdict(e, events[i + 1]); }
      else if (e.type === 'snake_guard') await W.playGuard(e);
      else if (e.type === 'snake_slide') await W.playSlide(e);
      else if (e.type === 'ladder_climb') await W.playClimb(e);
      else if (e.type === 'ladder_stay') await W.playStay(e);
      else if (e.type === 'win') await W.playWin(e);
    }
  } catch (err) { console.warn(err); }
  const skipped = W.anim.skipping;
  W.anim.skipping = false; $('#skip').hidden = true;
  S.state = st; W.sync(st);   // 以伺服器權威狀態對齊
  const text = resultText || describe(events, st);
  S.results = [text, ...S.results].slice(0, 2); setResult(S.results.join('\n'));
  if (skipped && W.autoCam) W.applyView(W.view === 'focus' ? 'full' : W.view, 0);
  else if (W.autoCam && st.phase !== 'over') await W.applyView(W.view, 0.4);
  afterSync();
}

function skipAnim() { if (S.flow === 'anim') S.world.anim.skipAll(); else if (S.flow === 'intro') S.world.skipIntro(); }

async function finish() {
  S.flow = 'over'; hud(); hideQuestion();
  await S.world.applyView('full', 0.5);             // 先看最終棋面
  await new Promise(r => setTimeout(r, document.hidden ? 0 : 900));
  if (S.flow !== 'over') return;
  renderEnd(S.state); if (!$('#end').open) $('#end').showModal();
}

function schedule() {
  clearTimeout(S.cpuTimer);
  const st = S.state; if (!st || st.phase === 'over') return;
  const cur = st.players[st.current];
  if (S.flow === 'idle' && cur.ai) S.cpuTimer = setTimeout(() => roll(true), 700 / speed());
  else if (S.flow === 'question' && cur.ai) S.cpuTimer = setTimeout(() => answer(null, true), 1300 / speed());
  else if (S.flow === 'idle' && st.players.filter(p => !p.ai).length > 1) toast(`輪到 ${cur.name}，請擲骰`, true);
}

async function restart() {
  if (!S.game || S.busy) return;
  clearTimeout(S.cpuTimer); S.world.anim.skipAll(); S.busy = true;
  const r = await api.restart({ game_id: S.game.id, token: S.game.token });
  S.busy = false; S.world.anim.skipping = false;
  if (!r.ok) { toast(r.message); return; }
  $('#skip').hidden = true; await begin(r, false);
  S.world.applyView(S.world.view === 'focus' ? 'full' : S.world.view, 0);
  toast('已重開，所有人回到第 0 格', true);
}

function setView(v) {
  document.querySelectorAll('#camctl [data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  S.world.applyView(v, 0.45);
}

// ---------------- 初始化 ----------------
async function init() {
  const meta = await api.meta(); S.meta = meta;
  S.world = new World($('#gl'), $('#overlay'), meta);
  renderLegend(meta); renderNotes(meta);
  $('#pcount').addEventListener('change', buildSeats);
  $('#setup-form').addEventListener('submit', e => {
    e.preventDefault();
    const players = [...document.querySelectorAll('#seats .seat')].map(r => ({ name: r.querySelector('input[type=text]').value.trim(), ai: r.querySelector('select').value === 'ai', accuracy: +r.querySelector('input[type=range]').value }));
    if (!players.some(p => !p.ai)) { toast('至少要有 1 位真人玩家'); return; }
    const body = { players };
    const list = id => { const el = $(id); return el && el.value.trim() ? el.value.split(/[,\s]+/).filter(Boolean) : null; };
    const d = list('#testdice'); if (d) body.dice = d.map(Number);
    const q = list('#testdeck'); if (q) body.deck = q.map(s => s.toUpperCase());
    const c = list('#testcpu'); if (c) body.cpu_results = c.map(x => x === '1' || x === 'true');
    $('#setup').close(); startGame(body);
  });
  $('#setup').addEventListener('cancel', e => { if (!S.game) e.preventDefault(); else afterSync(); });
  $('#btn-roll').addEventListener('click', () => roll(false));
  $('#q-form').addEventListener('submit', e => { e.preventDefault(); answer($('#q-input').value); });
  $('#q-giveup').addEventListener('click', () => answer(''));
  $('#skip').addEventListener('click', skipAnim);
  $('#btn-restart').addEventListener('click', restart);
  $('#btn-again').addEventListener('click', () => { $('#end').close(); restart(); });
  $('#btn-setup').addEventListener('click', openSetup);
  $('#btn-end-setup').addEventListener('click', () => { $('#end').close(); openSetup(); });
  $('#btn-notes').addEventListener('click', () => $('#notes').showModal());
  $('#btn-rules').addEventListener('click', () => $('#rules').showModal());
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
  document.querySelectorAll('#camctl [data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
  $('#autocam').addEventListener('change', e => { S.world.autoCam = e.target.checked; });
  $('#opt-low').addEventListener('change', e => S.world.setLowPower(e.target.checked));
  $('#opt-speed').addEventListener('change', e => { S.world.anim.speed = +e.target.value; });
  $('#stage').addEventListener('pointerdown', () => { if (S.flow === 'intro') skipAnim(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) skipAnim(); });
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (S.flow === 'intro') { skipAnim(); return; }
    if (k === ' ' || (k === 'enter' && e.target.tagName !== 'BUTTON')) { e.preventDefault(); roll(false); }
    else if (k === 's' || k === 'escape') skipAnim();
    else if (k === 'z') setView('full'); else if (k === 'x') setView('play'); else if (k === 'c') setView('top');
    else if (k === 'a') { const c = $('#autocam'); c.checked = !c.checked; S.world.autoCam = c.checked; }
  });
  S.world.applyView('full', 0);
  openSetup();
}

init();
