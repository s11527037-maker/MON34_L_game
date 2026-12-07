// 問答蛇梯 3D — HUD（與 3D 畫面等義的文字資訊）
import { esc } from './world.js';
const $ = s => document.querySelector(s);

export function renderLegend(meta) {
  const sn = Object.entries(meta.snakes).map(([h, t]) => `<li class="s">🐍 蛇頭 ${h} → 蛇尾 ${t}</li>`);
  const ld = Object.entries(meta.ladders).map(([b, t]) => `<li class="l">🪜 梯底 ${b} → 梯頂 ${t}</li>`);
  $('#legend').innerHTML = sn.join('') + ld.join('') + '<li>⭐ 第 100 格：終點（需剛好）</li><li>起點：第 0 格</li>';
}

export function renderNotes(meta) {
  $('#notes-body').innerHTML = meta.tentative.map(t => `<tr><td>${esc(t.item)}</td><td>${esc(t.source)}</td><td>${esc(t.adopt)}</td></tr>`).join('');
}

export function possibleText(meta, pos) {
  const out = [];
  for (let d = 1; d <= 6; d++) {
    let c = pos + d; if (c > 100) c = 200 - c;
    if (meta.snakes[c] !== undefined) out.push(`${d}點→${c}蛇頭`);
    else if (meta.ladders[c] !== undefined) out.push(`${d}點→${c}梯底`);
    else if (c === 100) out.push(`${d}點→100終點`);
  }
  return out;
}

export function renderHUD(st, ui) {
  const cur = st.players[st.current];
  const over = st.phase === 'over';
  const phaseText = over ? '遊戲結束' : ui.flow === 'anim' ? '演出中…' : ui.flow === 'intro' ? '開場' :
    st.phase === 'question' ? `${cur.name} 答題中` : `輪到 ${cur.name}${cur.ai ? '（電腦）' : ''} 擲骰`;
  $('#phase').textContent = phaseText;
  $('#roundchip').textContent = `第 ${st.round} 輪｜已擲 ${st.turns} 次`;
  $('#turnline').innerHTML = over ? `🏆 ${esc(st.players[st.winner].name)} 剛好抵達第 100 格`
    : `<span style="color:${cur.color}">${cur.symbol}</span> ${esc(cur.name)}${cur.ai ? '（電腦）' : ''}・第 ${cur.pos} 格・${st.phase === 'question' ? '答題階段' : '擲骰階段'}`;
  const canRoll = !over && st.phase === 'roll' && ui.flow === 'idle' && !ui.busy && !cur.ai;
  $('#btn-roll').disabled = !canRoll;
  $('#dieface').textContent = st.last_roll ? st.last_roll.value : '–';
  let next;
  if (over) next = '下一步：查看結算，或按「再玩一局」重開。';
  else if (ui.flow === 'anim') next = '演出中，可按「跳過動畫」直接看結果。';
  else if (st.phase === 'question') {
    const pd = st.pending;
    next = cur.ai ? `電腦 ${cur.name} 正在回答題目…` : `合法動作：在題目卡輸入答案後送出，或按「不會」（算答錯）。${pd.kind === 'snake' ? `答錯會滑到第 ${pd.target} 格。` : `答對可爬到第 ${pd.target} 格。`}`;
  } else if (cur.ai) next = `電腦 ${cur.name} 即將擲骰…`;
  else {
    const need = 100 - cur.pos;
    next = `合法動作：擲骰。還差 ${need} 格${need <= 6 ? `（需剛好擲出 ${need}，超過會反彈）` : ''}。`;
    const p = possibleText(ui.meta, cur.pos); if (p.length) next += ' 會出題的落點：' + p.join('、');
  }
  $('#nextstep').textContent = next;
  $('#players').innerHTML = st.players.map((p, i) => `<li class="${!over && i === st.current ? 'cur' : ''}" data-seat="${i}">
    <span class="sym" style="background:${p.color}">${p.symbol}</span>
    <span class="nm">${esc(p.name)}${p.ai ? `<span class="ai">電腦 ${p.accuracy}%</span>` : ''}<div class="bar"><span style="width:${p.pos}%"></span></div></span>
    <span class="pos">第 ${p.pos} 格<small>答對 ${p.correct_count}・答錯 ${p.wrong_count}</small></span></li>`).join('');
  $('#deckline').textContent = `題目紙條：剩 ${st.deck_left} / ${st.deck_total} 張${st.reshuffles ? `（已重洗 ${st.reshuffles} 次）` : ''}`;
  $('#log').innerHTML = st.log.map(l => `<li>${esc(l)}</li>`).join('');
  $('#log').scrollTop = 1e6;
}

export function setResult(text) { $('#lastres').textContent = text || ''; }

// 題目卡
export function showQuestion(st, ui) {
  const pd = st.pending, cur = st.players[pd.seat], q = pd.question, sn = pd.kind === 'snake';
  const card = $('#qcard'); card.hidden = false; card.className = sn ? 'snake' : 'ladder';
  $('#q-kind').textContent = sn ? `第 ${pd.cell} 格・蛇頭題 紅？` : `第 ${pd.cell} 格・梯底題 綠？`;
  $('#q-topic').textContent = q.topic;
  $('#q-diff').textContent = `難度：${q.difficulty_text}`;
  $('#q-who').innerHTML = `<span style="color:${cur.color}">${cur.symbol}</span> ${esc(cur.name)}${cur.ai ? '（電腦）' : ''} 作答`;
  $('#q-text').textContent = q.q;
  $('#q-ok').textContent = sn ? `答對：擊退蛇，留在第 ${pd.cell} 格` : `答對：爬上梯子到第 ${pd.target} 格`;
  $('#q-ng').textContent = sn ? `答錯：滑到蛇尾第 ${pd.target} 格` : `答錯：留在第 ${pd.cell} 格`;
  if (ui.shownQ !== q.id + ':' + st.version) { ui.shownQ = q.id + ':' + st.version; $('#q-input').value = ''; }
  $('#q-result').hidden = true; $('#q-result').innerHTML = '';
  $('#q-form').hidden = cur.ai; $('#q-cpu').hidden = !cur.ai;
  const lock = ui.busy || ui.flow !== 'question';
  for (const el of document.querySelectorAll('#q-form input, #q-form button')) el.disabled = lock;
}

export function showVerdict(v, res, st) {
  const card = $('#qcard'); card.hidden = false; card.classList.add('done');
  $('#q-form').hidden = true; $('#q-cpu').hidden = true;
  const p = st.players[v.seat];
  const outText = { snake_guard: `擊退蛇，留在第 ${res.from} 格`, snake_slide: `滑到蛇尾第 ${res.to} 格`, ladder_climb: `爬到梯頂第 ${res.to} 格`, ladder_stay: `留在梯底第 ${res.from} 格` }[res.type];
  $('#q-result').innerHTML = `<div class="verdict ${v.correct ? 'ok' : 'ng'}">${v.correct ? '○ 答對' : '× 答錯'}：${esc(outText)}</div>
    <div>${esc(p.name)} 的答案：${esc(v.given || '（空白）')}</div>
    <div>參考答案：${esc(v.answers.join('／'))}</div>
    <div class="hint">解析（暫補）：${esc(v.explanation)}</div>`;
  $('#q-result').hidden = false;
  return `${p.name}${v.correct ? '答對' : '答錯'}，${outText}｜參考答案：${v.answers.join('／')}`;
}

export function hideQuestion() { $('#qcard').hidden = true; }

export function renderEnd(st) {
  const w = st.players[st.winner];
  $('#end-sub').textContent = `${w.name} 剛好走到第 100 格獲勝！共擲骰 ${st.turns} 次、${st.round} 輪；勝者答對 ${w.correct_count} 題。`;
  $('#ranking').innerHTML = st.ranking.map((s, i) => { const p = st.players[s];
    return `<li><span style="color:${p.color}">${p.symbol}</span> 第 ${i + 1} 名：${esc(p.name)}${p.ai ? '（電腦）' : ''}・第 ${p.pos} 格・答對 ${p.correct_count} 題${i === 0 ? ' 🏆' : ''}</li>`; }).join('');
}
