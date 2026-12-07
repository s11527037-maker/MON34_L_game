// 問答蛇梯 3D 瀏覽器驗收（Playwright 驅動本機 Chrome / Edge）
// 1) 測試模式啟動伺服器：set SNAKEQ_TEST=1 & python app.py   （預設 5130 埠）
// 2) node tests/browser.cjs      環境變數：SNAKEQ_URL、BROWSER=chrome|msedge、PLAYWRIGHT_MODULE
const path = require('node:path');
const fs = require('node:fs');
const PW = process.env.PLAYWRIGHT_MODULE || 'C:/Users/ggesh/Downloads/2026運算思維/camel-race-3d/.browser/node_modules/playwright';
const { chromium } = require(PW);
const URL = process.env.SNAKEQ_URL || 'http://127.0.0.1:5130/';
const CHANNEL = process.env.BROWSER || 'chrome';
const SHOTS = path.join(__dirname, '..', 'screenshots', CHANNEL);
fs.mkdirSync(SHOTS, { recursive: true });

// 甲（真人）與電腦輪流。甲：4 梯底答對↑14、2 蛇頭答錯↓6、3 梯底放棄留 9、6→15、1 蛇頭答對保住 16、5 梯底↑42、6→48、
// 3 梯底↑67、4 梯底↑91（大小寫測試）、6→97、6 超過反彈留 97、3 剛好 100。電腦：1,2,1(梯底 4 答錯),2,1,1,2,1,1,1,1,2
const DICE = '4,1,2,2,3,1,6,2,1,1,5,1,6,2,3,1,4,1,6,1,6,2,3';
const DECK = 'Q10,Q02,Q01,Q04,Q03,Q06,Q07,Q08';
const CPU = '0';
// 甲每一回合要做的事：[骰後預期落點, 作答（null=不出題, ''=放棄, 字串=輸入）, 結算後位置, 截圖名]
const PLAN = [
  [4, 'ai', 14, 'event3-ladder-climb'],
  [16, '不知道', 6, 'event2-snake-slide'],
  [9, '', 9, 'ladder-wrong-stay'],
  [15, null, 15, 'event1-roll-move'],
  [16, '坡道', 16, 'snake-correct-guard'],
  [21, '圖書館', 42, null],
  [48, null, 48, null],
  [51, ' 出口 ', 67, null],
  [71, 'WEDNESDAY', 91, null],
  [97, null, 97, null],
  [97, null, 97, 'bounce'],
  [100, null, 100, null],
];

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

async function open(browser, vp) {
  const page = await browser.newPage({ viewport: vp });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/status of 409/.test(m.text())) errors.push(m.text()); });
  page.setDefaultTimeout(30000);
  await page.goto(URL);
  await page.waitForSelector('#setup[open]');
  return { page, errors };
}

const H = (page, prefix) => ({
  shot: async name => { await page.waitForTimeout(150); const f = path.join(SHOTS, prefix + name + '.png'); await page.screenshot({ path: f }); return f; },
  ready: () => page.waitForFunction(() => {
    const S = window.__snakeq; if (!S || !S.state || S.busy) return false;
    if (S.state.phase === 'over') return S.flow === 'over' && document.querySelector('#end').open;
    const cur = S.state.players[S.state.current];
    if (cur.ai) return false;
    return (S.flow === 'idle' && S.state.phase === 'roll') || (S.flow === 'question' && S.state.phase === 'question' && !document.querySelector('#q-input').disabled);
  }, null, { timeout: 60000 }),
  st: () => page.evaluate(() => window.__snakeq.state),
  consistent: async label => {
    const bad = await page.evaluate(() => {
      const S = window.__snakeq, W = S.world, st = S.state, out = [];
      st.players.forEach((p, i) => {
        if (W.pawnCell[i] !== p.pos) out.push(`棋偶 ${i} 在 ${W.pawnCell[i]} ≠ ${p.pos}`);
        if (W.pawns[i].position.distanceTo(W.spot(p.pos, i)) > 1e-3) out.push(`棋偶 ${i} 3D 座標不在第 ${p.pos} 格`);
        if (!W.labels[i].el.textContent.includes(`第 ${p.pos} 格`)) out.push(`標籤 ${i} 不一致`);
      });
      if (st.last_roll) {
        const q = W.die.quaternion, V = W.die.up.constructor, order = [3, 4, 1, 6, 2, 5];
        const ns = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
        let best = -2, val = 0; ns.forEach((n, k) => { const v = new V(...n).applyQuaternion(q); if (v.y > best) { best = v.y; val = order[k]; } });
        if (val !== st.last_roll.value) out.push(`骰子朝上 ${val} ≠ ${st.last_roll.value}`);
      }
      const rows = document.querySelectorAll('#players li');
      st.players.forEach((p, i) => { if (!rows[i].textContent.includes(`第 ${p.pos} 格`)) out.push(`HUD 玩家 ${i} 格號不符`); if (!rows[i].textContent.includes(`答對 ${p.correct_count}`)) out.push(`HUD 答對數不符`); });
      if (document.querySelector('#dieface').textContent !== String(st.last_roll ? st.last_roll.value : '–')) out.push('HUD 骰點不符');
      return out;
    });
    check(`畫面與 Flask 一致：${label}`, bad.length === 0, bad.join('；'));
  },
  nonBlank: async label => {
    const r = await page.evaluate(() => {
      const c = document.querySelector('#gl'), t = document.createElement('canvas'); t.width = 64; t.height = 36;
      const x = t.getContext('2d'); x.drawImage(c, 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 36).data; const set = new Set();
      for (let i = 0; i < d.length; i += 4) set.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
      return set.size;
    });
    check(`3D 畫面非空白：${label}`, r > 40, `色階數 ${r}`);
  },
});

async function startGame(page, intro) {
  await page.fill('#seats .seat:nth-child(1) input[type=text]', '甲');
  await page.fill('#testdice', DICE); await page.fill('#testdeck', DECK); await page.fill('#testcpu', CPU);
  await page.click('#btn-start');
  if (!intro) { await page.waitForFunction(() => window.__snakeq.flow === 'intro'); await page.keyboard.press('k'); }
}

async function playGame(page, h, { mobile, prefix }) {
  const answerBodies = [];
  page.on('request', r => { if (r.url().endsWith('/api/action') && r.postData() && r.postData().includes('"answer"')) answerBodies.push(r.postData()); });
  for (let t = 0; t < PLAN.length; t++) {
    const [land, ans, after, shotName] = PLAN[t];
    await h.ready();
    let st = await h.st();
    check(`第 ${t + 1} 手：輪到甲擲骰`, st.phase === 'roll' && st.current === 0, `phase=${st.phase} current=${st.current}`);
    const before = st.players[0].pos;
    if (!mobile && t === 3) {               // 事件一：擲骰走棋，演出中段截圖
      await page.click('#btn-roll'); await page.waitForTimeout(1250); await h.shot('03-event1-roll-move-mid');
    } else if (t === 6) {                   // 跳過動畫
      await page.click('#btn-roll'); await page.waitForTimeout(250); await page.keyboard.press('s');
    } else if (t === 7 && !mobile) {        // 快速連點擲骰：只算一次
      await page.evaluate(() => { const b = document.querySelector('#btn-roll'); b.click(); b.click(); b.click(); });
    } else if (mobile) {
      await page.click('#btn-roll');
    } else if (t === 1) {                   // 鍵盤：焦點在 3D 畫布時按空白鍵擲骰
      await page.focus('#gl'); await page.keyboard.press('Space');
    } else {
      await page.click('#btn-roll');
    }
    await h.ready();
    st = await h.st();
    if (ans === null) {
      check(`第 ${t + 1} 手：落在 ${land}${land === 100 ? '（終點）' : '（普通格）'}不出題`, st.pending === null && (land === 100 ? st.phase === 'over' : st.phase === 'roll'), `pos=${st.players[0].pos}`);
      check(`第 ${t + 1} 手：位置 ${before} → ${after}`, st.players[0].pos === after, `實際 ${st.players[0].pos}`);
    } else {
      const pd = st.pending;
      check(`第 ${t + 1} 手：停在 ${land} 出題（${pd && pd.kind === 'snake' ? '蛇頭' : '梯底'}）`, st.phase === 'question' && pd && pd.cell === land, JSON.stringify(pd && { cell: pd.cell, kind: pd.kind }));
      const leaked = await page.evaluate(() => JSON.stringify(window.__snakeq.state.pending).includes('answer') || JSON.stringify(window.__snakeq.state.pending).includes('explanation') || document.querySelector('#qcard').innerText.includes('參考答案'));
      check(`第 ${t + 1} 手：作答前瀏覽器沒有正解`, !leaked);
      const qtxt = await page.textContent('#qcard');
      check(`第 ${t + 1} 手：題目卡列出答對／答錯兩種結果`, qtxt.includes('答對：') && qtxt.includes('答錯：'));
      if (t === 0) await h.shot('06-question-card');
      if (ans === '') await page.click('#q-giveup');
      else {
        await page.fill('#q-input', ans);
        if (t === 0 && !mobile) {          // 快速連點送出：只算一次
          await page.evaluate(() => { const b = document.querySelector('#q-submit'); b.click(); b.click(); document.querySelector('#q-form').requestSubmit(); });
        } else await page.click('#q-submit');
      }
      if (shotName && shotName.startsWith('event') && !mobile) {
        await page.waitForTimeout(shotName.includes('slide') ? 1900 : 2100);
        await h.shot(shotName.replace('event2', '04-event2').replace('event3', '05-event3') + '-mid');
      }
      await h.ready();
      st = await h.st();
      check(`第 ${t + 1} 手：作答後位置 ${land} → ${after}`, st.players[0].pos === after, `實際 ${st.players[0].pos}`);
    }
    await h.consistent(`第 ${t + 1} 手後`);
    if (shotName && !mobile) await h.shot((shotName.startsWith('event1') ? '03-' : shotName.startsWith('event2') ? '04-' : shotName.startsWith('event3') ? '05-' : 'x-') + shotName);
    if (t === 0) {
      check('快速連點送出只移動一次、答對只加 1', st.players[0].pos === 14 && st.players[0].correct_count === 1, `pos=${st.players[0].pos} 答對=${st.players[0].correct_count}`);
      // 原封不動重送剛剛的答題請求
      const body = answerBodies[0];
      const r = await page.evaluate(async b => { const x = await fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: b }); return { status: x.status, j: await x.json() }; }, body);
      check('同題重送答案被拒（409），不重複移動', r.status === 409 && r.j.state.players[0].pos === 14 && r.j.state.players[0].correct_count === 1, `${r.status} ${r.j.error}`);
      const resTxt = await page.textContent('#qcard');
      check('答後顯示參考答案與解析', resTxt.includes('參考答案') && resTxt.includes('解析'));
    }
    if (t === 1) check('蛇頭答錯：滑到蛇尾 6，答錯數 1', st.players[0].wrong_count === 1);
    if (t === 2) check('梯底答錯（放棄）：留在 9，不上升', st.players[0].pos === 9);
    if (t === 4) check('蛇頭答對：不下滑，留在 16', st.players[0].pos === 16);
    if (t === 3 && !mobile) {  // 鏡頭：關自動運鏡、切俯視、切回
      await page.uncheck('#autocam');
      await page.click('#camctl [data-view="top"]'); await page.waitForTimeout(700);
      await h.nonBlank('俯視'); await h.shot('02-top');
      await page.click('#camctl [data-view="play"]'); await page.waitForTimeout(600);
      await page.click('#camctl [data-view="full"]'); await page.waitForTimeout(600);
      await page.check('#autocam');
    }
    if (t === 5) {
      const cpu = st.players[1];
      check('電腦梯底答錯（固定結果）留在 4 → 之後正常輪替', cpu.pos >= 4 && cpu.wrong_count === 1, `cpu pos=${cpu.pos}`);
    }
  }
}

async function desktop(browser) {
  const { page, errors } = await open(browser, { width: 1280, height: 720 });
  const h = H(page, '');
  await startGame(page, true);
  await h.ready();
  await h.nonBlank('開局主畫面'); await h.shot('01-main');
  let st = await h.st();
  check('開局：2 人都在第 0 格、輪到真人、版本 0', st.players.every(p => p.pos === 0) && st.current === 0 && st.version === 0);
  await page.click('#btn-notes');
  const notes = await page.textContent('#notes');
  check('版本說明列出暫行設定（終點反彈、題庫重洗、不連鎖）', notes.includes('反彈') && notes.includes('重洗') && notes.includes('連鎖'));
  await page.click('#notes [data-close]');
  await playGame(page, h, { mobile: false });
  st = await h.st();
  check('結算：甲剛好抵達 100 獲勝', st.phase === 'over' && st.winner === 0 && st.players[0].pos === 100);
  const endTxt = await page.textContent('#end');
  check('結算畫面顯示名次與答對數', endTxt.includes('第 1 名') && endTxt.includes('答對'));
  await h.nonBlank('結算'); await h.shot('07-end');
  await page.click('#end [data-close]'); await page.waitForTimeout(300); await h.shot('07-end-board');
  // 重開
  await page.click('#btn-restart');
  await h.ready(); st = await h.st();
  check('重開後回到初始狀態', st.players.every(p => p.pos === 0 && p.correct_count === 0) && st.version === 0 && st.phase === 'roll' && st.turns === 0);
  await h.consistent('重開後');
  check('桌面無主控台錯誤', errors.length === 0, errors.join(' | '));
  await page.close();
}

async function mobile(browser) {
  const { page, errors } = await open(browser, { width: 390, height: 844 });
  const h = H(page, 'm-');
  await page.selectOption('#opt-speed', '2.5');
  await startGame(page, false);
  await h.ready();
  await h.nonBlank('窄視窗主畫面'); await h.shot('01-main');
  const ov = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check('窄視窗無水平捲動', ov);
  const vis = await page.evaluate(() => { const b = document.querySelector('#btn-roll').getBoundingClientRect(); return b.width > 100 && b.height > 30; });
  check('窄視窗擲骰按鈕可用', vis);
  await playGame(page, h, { mobile: true });
  const q = await page.$('#end[open]');
  check('窄視窗完成一局到結算', !!q);
  const btn = await page.evaluate(() => { const b = document.querySelector('#btn-again').getBoundingClientRect(); return b.width > 60 && b.bottom <= window.innerHeight; });
  check('窄視窗結算「再玩一局」可見可按', btn);
  await h.shot('07-end');
  await page.click('#btn-again');
  await h.ready(); const st = await h.st();
  check('窄視窗重開回到初始', st.players.every(p => p.pos === 0) && st.version === 0);
  check('窄視窗無主控台錯誤', errors.length === 0, errors.join(' | '));
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ channel: CHANNEL });
  try {
    await desktop(browser);
    await mobile(browser);
  } catch (e) { check('執行未中斷', false, e.message); }
  await browser.close();
  const pass = results.filter(r => r.ok).length;
  console.log(`\n${CHANNEL}: ${pass}/${results.length} 通過`);
  fs.writeFileSync(path.join(SHOTS, 'results.json'), JSON.stringify({ browser: CHANNEL, pass, total: results.length, results }, null, 1));
  process.exit(pass === results.length ? 0 : 1);
})();
