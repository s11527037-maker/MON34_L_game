// 問答蛇梯 3D — 場景、棋盤、鏡頭、動畫與三段事件演出
import * as THREE from 'three';
import {
  mat, rbox, slabTexture, woodTexture, boardAtlas, cellRC, textBoard, qBadge, makePawn, makeSnake, makeLadder,
  makeDie, dieUpQuat, makeBooth, makeBookshelf, COL,
} from './models.js';

export const TILE_TOP = 0.36;
const SEAT_OFF = [[-0.2, 0.22], [0.22, 0.22], [0.24, -0.2], [0.0, 0.02]];
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const lerp = (a, b, t) => a + (b - a) * t;
const START = new THREE.Vector3(-5.95, TILE_TOP, 4.5);
const BOOTH = new THREE.Vector3(7.2, 0, 0.6);

// ---------------- 補間（可整體跳過、可調速） ----------------
export class Animator {
  constructor() { this.list = []; this.speed = 1; this.skipping = false; }
  tween(sec, fn, e = ease) {
    return new Promise(res => {
      if (this.skipping || sec <= 0) { fn(1); res(); return; }
      this.list.push({ t: 0, dur: sec / this.speed, fn, e, res });
    });
  }
  wait(sec) { return this.tween(sec, () => {}); }
  update(dt) {
    const keep = [];
    for (const a of this.list) { a.t += dt; const k = Math.min(1, a.t / a.dur); a.fn(a.e(k)); if (k >= 1) a.res(); else keep.push(a); }
    this.list = keep;
  }
  skipAll() { this.skipping = true; const l = this.list; this.list = []; for (const a of l) { a.fn(1); a.res(); } }
  get active() { return this.list.length > 0; }
}

export class World {
  constructor(canvas, overlay, meta) {
    this.canvas = canvas; this.overlay = overlay; this.meta = meta;
    this.snakes = Object.fromEntries(Object.entries(meta.snakes).map(([a, b]) => [+a, b]));
    this.ladders = Object.fromEntries(Object.entries(meta.ladders).map(([a, b]) => [+a, b]));
    this.anim = new Animator();
    this.autoCam = true; this.view = 'full'; this.lowPower = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#3b3128');
    this.scene.fog = new THREE.Fog('#3b3128', 20, 40);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
    this.camTarget = new THREE.Vector3(0, 0.3, 0);
    this.pawns = []; this.labels = []; this.pawnCell = []; this.glows = {}; this.snakeObj = {}; this.ladderObj = {}; this.badges = {};
    this.lastDie = null; this.clock = new THREE.Clock(); this.t = 0; this.follow = null;
    this.buildLights(); this.buildRoom(); this.buildBoard(); this.buildSnakesLadders(); this.buildBooth(); this.buildDie(); this.buildFx();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- 座標 ----------
  cellPos(n, y = TILE_TOP) {
    if (n === 0) return new THREE.Vector3(START.x, y, START.z);
    const [r, c] = cellRC(n); return new THREE.Vector3(c - 4.5, y, 4.5 - r);
  }
  spot(n, seat) { const o = SEAT_OFF[seat]; return this.cellPos(n).add(new THREE.Vector3(o[0], 0, o[1])); }

  // ---------- 燈光：主光左前上、冷色環境補光、對側輪廓光 ----------
  buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#c6d4f0', '#5a4632', 1.0));
    const key = new THREE.DirectionalLight('#fff0d8', 2.3);
    key.position.set(-7, 13, 9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; s.add(key); this.key = key;
    const rim = new THREE.DirectionalLight('#a8c4ff', 0.8); rim.position.set(8, 6, -11); s.add(rim);
    this.lamp = new THREE.PointLight('#ffd49a', 5, 12, 1.6); this.lamp.position.set(-7.6, 3.2, -4.4); s.add(this.lamp);
  }

  // ---------- 書房：木桌、書架、檯燈、矮道具 ----------
  buildRoom() {
    const s = this.scene; this.decor = new THREE.Group(); s.add(this.decor);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(26, 0.4, 18), mat('#ffffff', { map: woodTexture('#7a5232', 3), roughness: 0.6 }));
    desk.material.map.wrapS = desk.material.map.wrapT = THREE.RepeatWrapping; desk.material.map.repeat.set(3, 6);
    desk.position.y = -0.2; desk.receiveShadow = true; s.add(desk);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 14), mat('#6b5d4d', { roughness: 0.95 })); wall.position.set(0, 5, -9.5); s.add(wall);
    for (const [x, sd] of [[-4.6, 1], [0, 2], [4.6, 3]]) { const b = makeBookshelf(sd); b.position.set(x, 0, -8.6); this.decor.add(b); }
    // 檯燈（後左）
    const lampG = new THREE.Group(); lampG.position.set(-7.6, 0, -4.6); this.decor.add(lampG);
    const brass = mat('#b58a3a', { metalness: 0.7, roughness: 0.35 });
    const lb = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.1, 20), brass); lb.position.y = 0.05; lampG.add(lb);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.8, 8), brass); arm.position.y = 1.45; lampG.add(arm);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.5, 20, 1, true), mat('#2f5a48', { side: THREE.DoubleSide })); shade.position.y = 3.0; lampG.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff0c0' })); bulb.position.y = 2.82; lampG.add(bulb);
    // 書堆（後右）、硯台與毛筆（前景矮道具）
    const hues = ['#7a4a3a', '#3f5a6a', '#8a7a4a', '#5a4a6a'];
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(rbox(1.3 - i * 0.08, 0.2, 0.9, 0.03), mat(hues[i])); b.position.set(-7.4, 0.1 + i * 0.2, 1.8 + i * 0.03); b.rotation.y = i * 0.12; this.decor.add(b); }
    const ink = new THREE.Mesh(rbox(0.9, 0.12, 0.6, 0.05), mat('#2b2b30', { roughness: 0.4 })); ink.position.set(-3.6, 0.06, 6.4); this.decor.add(ink);
    const brush = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 8), mat('#8a5a2a')); brush.rotation.z = Math.PI / 2; brush.rotation.y = 0.3; brush.position.set(-1.6, 0.04, 6.5); this.decor.add(brush);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 8), mat('#1a1a1a')); tip.rotation.z = Math.PI / 2; tip.position.set(-2.32, 0.04, 6.72); this.decor.add(tip);
    this.decor.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  // ---------- 矮台階棋盤與石板格 ----------
  buildBoard() {
    const s = this.scene;
    const step1 = new THREE.Mesh(rbox(11.6, 0.1, 11.6, 0.04), mat('#8a6a48', { map: slabTexture('#8a6a48', 2) })); step1.position.y = 0.05; s.add(step1);
    const step2 = new THREE.Mesh(rbox(10.8, 0.12, 10.8, 0.04), mat('#a58a64', { map: slabTexture('#a58a64', 3) })); step2.position.y = 0.16; s.add(step2);
    for (const m of [step1, step2]) { m.receiveShadow = true; m.castShadow = true; }
    const tileGeo = rbox(0.95, 0.14, 0.95, 0.025);
    const inst = new THREE.InstancedMesh(tileGeo, mat('#cdb994', { map: slabTexture('#cdb994', 4) }), 100);
    const m4 = new THREE.Matrix4();
    for (let n = 1; n <= 100; n++) { const p = this.cellPos(n); m4.makeTranslation(p.x, TILE_TOP - 0.07, p.z); inst.setMatrixAt(n - 1, m4); }
    inst.receiveShadow = true; inst.castShadow = true; s.add(inst);
    // 頂面圖集：每格一片平面，UV 取自同一張圖
    const atlas = boardAtlas(this.snakes, this.ladders);
    const topM = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.85 });
    for (let n = 1; n <= 100; n++) {
      const [r, c] = cellRC(n), g = new THREE.PlaneGeometry(0.93, 0.93), uv = g.attributes.uv;
      const u0 = (c + 0.015) / 10, u1 = (c + 0.985) / 10, v0 = (r + 0.015) / 10, v1 = (r + 0.985) / 10;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
      const m = new THREE.Mesh(g, topM); m.rotation.x = -Math.PI / 2; const p = this.cellPos(n); m.position.set(p.x, TILE_TOP + 0.002, p.z); m.receiveShadow = true; s.add(m);
    }
    // 起點台（第 0 格）
    const pad = new THREE.Mesh(rbox(1.1, TILE_TOP, 1.1, 0.04), mat('#d9c08a', { map: slabTexture('#d9c08a', 8) })); pad.position.set(START.x, TILE_TOP / 2, START.z); pad.castShadow = pad.receiveShadow = true; s.add(pad);
    const padLbl = textBoard(['起點 0'], { w: 256, h: 96, plane: true, scale: 0.9 }); padLbl.rotation.x = -Math.PI / 2; padLbl.position.set(START.x, TILE_TOP + 0.004, START.z + 0.36); s.add(padLbl);
    // 終點旗（100 格後側，不擋格號）
    const p100 = this.cellPos(100);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 8), mat(COL.gold, { metalness: 0.6, roughness: 0.3 })); pole.position.set(p100.x - 0.4, TILE_TOP + 0.6, p100.z - 0.38); s.add(pole);
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32, 8, 1), mat('#c8372d', { side: THREE.DoubleSide })); this.flag.position.set(p100.x - 0.14, TILE_TOP + 1.04, p100.z - 0.38); s.add(this.flag);
    this.flagBase = this.flag.geometry.attributes.position.array.slice();
    // 目前行動者光環
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.022, 8, 40), new THREE.MeshBasicMaterial({ color: '#ffd36a' }));
    this.ring.rotation.x = Math.PI / 2; s.add(this.ring);
  }

  // ---------- 青瓷蛇、折木梯、蛇頭紅問號、梯底綠問號 ----------
  buildSnakesLadders() {
    const s = this.scene; let i = 0;
    for (const [h, t] of Object.entries(this.snakes)) {
      const A = this.cellPos(+h), B = this.cellPos(t), dir = B.clone().sub(A); dir.y = 0; const d = dir.length(); dir.normalize();
      const side = new THREE.Vector3(-dir.z, 0, dir.x);
      const a = A.clone().addScaledVector(dir, 0.22).add(new THREE.Vector3(0.1, 0.12, 0.12)), b = B.clone().addScaledVector(dir, -0.26).add(new THREE.Vector3(0, 0.06, 0.1));
      const peak = 0.45 + d * 0.1, pts = [];
      for (let k = 0; k <= 16; k++) {
        const u = k / 16, p = a.clone().lerp(b, u);
        p.y += Math.sin(Math.PI * u) * peak;
        p.addScaledVector(side, Math.sin(u * Math.PI * (2 + (i % 2))) * 0.28 * Math.sin(Math.PI * u));
        pts.push(p);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const obj = makeSnake(curve, i); s.add(obj);
      this.snakeObj[+h] = { curve, obj, tail: t };
      const bd = qBadge('snake'); bd.position.copy(A).add(new THREE.Vector3(0.3, 0.52, -0.28)); s.add(bd); this.badges[+h] = bd;
      i++;
    }
    for (const [bt, tp] of Object.entries(this.ladders)) {
      const A = this.cellPos(+bt), B = this.cellPos(tp), dir = B.clone().sub(A); dir.y = 0; const d = dir.length(); dir.normalize();
      const a = A.clone().addScaledVector(dir, 0.28).add(new THREE.Vector3(0.08, 0.01, 0.1)), b = B.clone().addScaledVector(dir, -0.28).add(new THREE.Vector3(0.08, 0.01, 0.1));
      const apex = a.clone().lerp(b, 0.5); apex.y += 0.35 + d * 0.12;
      const obj = makeLadder(a, apex, b); s.add(obj);
      this.ladderObj[+bt] = { obj, a, apex, b, top: tp };
      const bd = qBadge('ladder'); bd.position.copy(A).add(new THREE.Vector3(0.3, 0.52, -0.28)); s.add(bd); this.badges[+bt] = bd;
    }
  }

  // ---------- 答題亭與固定答題板 ----------
  buildBooth() {
    const b = makeBooth(); b.position.copy(BOOTH); b.rotation.y = -0.35; this.scene.add(b); this.booth = b;
    this.boardSign = textBoard(['答題板', { t: '紅？蛇頭：答對保住｜答錯滑落', c: COL.snake }, { t: '綠？梯底：答對上爬｜答錯留原地', c: COL.ladder }, '普通格不出題'],
      { w: 720, h: 390, plane: true, scale: 1.9, font: 60 });
    // 獨立的固定答題板（朝向玩家、略後仰），放在答題亭後側
    const easel = new THREE.Group(); easel.position.set(7.0, 0, -2.7); this.scene.add(easel);
    const legM = mat('#ffffff', { map: woodTexture('#6a4022', 9) });
    for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.7, 0.08), legM); leg.position.set(s * 0.95, 0.85, -0.1); leg.castShadow = true; easel.add(leg); }
    const frame = new THREE.Mesh(rbox(2.0, 1.12, 0.06, 0.03), legM); frame.position.set(0, 1.12, -0.04); frame.rotation.x = -0.42; frame.castShadow = true; easel.add(frame);
    this.boardSign.position.set(0, 1.12, 0.0); this.boardSign.rotation.x = -0.42; easel.add(this.boardSign);
    this.boardSign.position.addScaledVector(new THREE.Vector3(0, Math.sin(0.42), Math.cos(0.42)), 0.001);
    this.cardFlip = b.userData.flip; this.cardFlip.rotation.x = -Math.PI / 2 + 0.02; // 平放（牌背朝上）
    this.cardFront = b.userData.cardFront;
  }

  buildDie() {
    const tray = new THREE.Mesh(rbox(1.4, 0.12, 1.0, 0.04), mat('#5a3d22', { roughness: 0.6 })); tray.position.set(7.0, 0.06, 3.7); tray.receiveShadow = true; this.scene.add(tray);
    const felt = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), mat('#2f5a48')); felt.rotation.x = -Math.PI / 2; felt.position.set(7.0, 0.125, 3.7); this.scene.add(felt);
    this.die = makeDie(); this.diePos = new THREE.Vector3(7.0, 0.34, 3.7); this.die.position.copy(this.diePos); this.scene.add(this.die);
    this.die.quaternion.copy(dieUpQuat(1, 0.3));
  }

  buildFx() {
    const n = 220, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 16; pos[i * 3 + 1] = Math.random() * 4; pos[i * 3 + 2] = (Math.random() - 0.5) * 13; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffe9c0', size: 0.035, transparent: true, opacity: 0.5, depthWrite: false }));
    this.scene.add(this.dust);
    const m = 120, sp = new Float32Array(m * 3);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffd36a', size: 0.1, transparent: true, opacity: 0, depthWrite: false }));
    this.sparkVel = new Float32Array(m * 3); this.sparkLife = 0; this.scene.add(this.sparks);
    // 護盾（蛇頭答對）
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8fe0ff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.scene.add(this.shield);
  }

  burst(at, color = '#ffd36a', big = false) {
    const total = 120, n = this.lowPower ? 30 : (big ? 120 : 70), a = this.sparks.geometry.attributes.position;
    for (let i = 0; i < total; i++) {
      a.setXYZ(i, at.x, at.y + 0.3, at.z); const on = i < n ? 1 : 0, sp = big ? 3.2 : 2.2;
      this.sparkVel[i * 3] = (Math.random() - 0.5) * sp * on; this.sparkVel[i * 3 + 1] = (1 + Math.random() * (big ? 3 : 2)) * on; this.sparkVel[i * 3 + 2] = (Math.random() - 0.5) * sp * on;
    }
    a.needsUpdate = true; this.sparks.material.color.set(color); this.sparkLife = big ? 1.6 : 1.1;
  }

  // ---------- 玩家 ----------
  setPlayers(players) {
    for (const p of this.pawns) this.scene.remove(p);
    for (const l of this.labels) l.el.remove();
    this.pawns = []; this.labels = []; this.pawnCell = [];
    players.forEach((pl, i) => {
      const m = makePawn(pl.color, pl.shape); m.scale.setScalar(0.95); this.scene.add(m); this.pawns.push(m);
      const el = document.createElement('div'); el.className = 'plabel'; el.style.borderColor = pl.color; this.overlay.appendChild(el);
      this.labels.push({ el, seat: i }); this.pawnCell.push(pl.pos);
    });
  }

  resetPose(m) {
    const u = m.userData; m.rotation.set(0, 0, 0); m.scale.setScalar(0.95);
    u.body.rotation.set(0, 0, 0); u.neck.rotation.set(0, 0, 0); u.arms.forEach(a => a.rotation.set(0, 0, 0)); u.cardPivot.rotation.set(0, 0, 0);
  }

  sync(st) {
    st.players.forEach((p, i) => {
      const m = this.pawns[i]; if (!m) return;
      m.position.copy(this.spot(p.pos, i)); m.visible = true; this.resetPose(m);
      this.pawnCell[i] = p.pos;
      this.labels[i].el.innerHTML = `<b style="color:${p.color}">${p.symbol}</b> ${esc(p.name)}${p.ai ? '<i>電腦</i>' : ''} · 第 ${p.pos} 格`;
      this.labels[i].el.classList.toggle('cur', st.phase !== 'over' && st.current === i);
    });
    if (st.last_roll) this.setDie(st.last_roll.value); else this.lastDie = null;
    for (const k in this.glows) this.setGlow(+k, 0);
    for (const k in this.badges) this.badges[k].userData.hot = false;
    const pd = st.pending;
    if (pd) {
      this.setGlow(pd.cell, 1, pd.kind === 'snake' ? COL.snake : COL.ladder);
      this.badges[pd.cell].userData.hot = true;
      this.showCard(pd, null, true);
    } else if (st.last_answer) {
      this.showCard(null, st.last_answer, true);
    } else { this.cardFlip.rotation.x = -Math.PI / 2 + 0.02; }
    if (pd) this.setSign(pd);
    else if (st.phase !== 'over') this.setSign(null, st.last_answer);
    else if (st.phase === 'over') this.boardSign.userData.set(['答題板', `🏆 ${st.players[st.winner].name} 剛好抵達 100`, `勝者答對 ${st.players[st.winner].correct_count} 題`, '可重開或看結算'], { bg: 'rgba(236,246,226,0.97)', stroke: COL.ladder });
    this.snakeHeadsReset();
    this.state = st;
  }

  setSign(pd, verdict) {
    if (pd) {
      const sn = pd.kind === 'snake';
      this.boardSign.userData.set(['答題板', { t: `第 ${pd.cell} 格 ${sn ? '蛇頭（紅？）' : '梯底（綠？）'} 待答`, c: sn ? COL.snake : COL.ladder },
        `答對：${sn ? `保住第 ${pd.cell} 格` : `爬到第 ${pd.target} 格`}`, `答錯：${sn ? `滑到第 ${pd.target} 格` : `留在第 ${pd.cell} 格`}`]);
    } else if (verdict) {
      const ok = verdict.correct;
      this.boardSign.userData.set(['答題板', { t: ok ? '○ 答對' : '× 答錯', c: ok ? COL.ladder : COL.snake, s: 1.15 }, `參考答案：${verdict.answers[0]}`, `結果：第 ${verdict.from} → ${verdict.to} 格`]);
    } else {
      this.boardSign.userData.set(['答題板', { t: '紅？蛇頭：答對保住｜答錯滑落', c: COL.snake }, { t: '綠？梯底：答對上爬｜答錯留原地', c: COL.ladder }, '普通格不出題']);
    }
  }

  showCard(pd, verdict, instant) {
    if (pd) {
      const sn = pd.kind === 'snake';
      this.cardFront.userData.set([{ t: sn ? '蛇頭題 紅？' : '梯底題 綠？', c: sn ? COL.snake : COL.ladder }, pd.question.topic, sn ? `對→留${pd.cell} 錯→${pd.target}` : `對→${pd.target} 錯→留${pd.cell}`],
        { bg: sn ? 'rgba(252,236,230,0.98)' : 'rgba(232,247,234,0.98)', stroke: sn ? COL.snake : COL.ladder });
    } else if (verdict) {
      const ok = verdict.correct;
      this.cardFront.userData.set([{ t: ok ? '○ 答對' : '× 答錯', c: ok ? COL.ladder : COL.snake, s: 1.2 }, `答案：${verdict.answers[0]}`, `${verdict.from} → ${verdict.to}`],
        { bg: ok ? 'rgba(232,247,234,0.98)' : 'rgba(252,236,230,0.98)', stroke: ok ? COL.ladder : COL.snake });
    }
    if (instant) this.cardFlip.rotation.x = -0.25;
  }

  snakeHeadsReset() { for (const k in this.snakeObj) this.snakeObj[k].obj.userData.headPivot.rotation.z = 0; }

  setDie(v) { this.die.position.copy(this.diePos); this.die.quaternion.copy(dieUpQuat(v, 0.3)); this.lastDie = v; }

  setGlow(cell, v, color) {
    let g = this.glows[cell];
    if (!g) {
      if (!v) return;
      g = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.47, 32), new THREE.MeshBasicMaterial({ color: '#ffcc66', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      g.rotation.x = -Math.PI / 2; g.position.copy(this.cellPos(cell, TILE_TOP + 0.01)); this.scene.add(g); this.glows[cell] = g;
    }
    g.userData.v = v; if (color) g.material.color.set(color);
  }

  // ---------- 鏡頭 ----------
  resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(10, r.width), h = Math.max(10, r.height);
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (!this.anim.active && !this.camJob && !this.follow) this.applyView(this.view, 0);
  }
  viewPose(view, focus) {
    let box, pitch = 45 * Math.PI / 180, yaw = 0;
    if (view === 'top') { box = [new THREE.Vector3(-6.6, 0, -5.2), new THREE.Vector3(5.2, 0.4, 5.2)]; pitch = 89.5 * Math.PI / 180; }
    else if (view === 'play' && this.state) {
      const p = this.pawns[this.state.current]?.position || new THREE.Vector3();
      box = [p.clone().add(new THREE.Vector3(-2.4, 0, -2.0)), p.clone().add(new THREE.Vector3(2.4, 0.9, 2.0))];
    } else if (view === 'focus' && focus) {
      box = [focus[0].clone().add(new THREE.Vector3(-1.5, 0, -1.3)), focus[1].clone().add(new THREE.Vector3(1.5, 1.0, 1.3))];
    } else if (view === 'booth') {
      box = [BOOTH.clone().add(new THREE.Vector3(-1.4, 0, -1.2)), BOOTH.clone().add(new THREE.Vector3(1.4, 2.0, 1.4))]; pitch = 30 * Math.PI / 180;
    } else if (view === 'intro') { box = [new THREE.Vector3(-9, 0, -8), new THREE.Vector3(9, 3, 7)]; pitch = 60 * Math.PI / 180; yaw = 0.6; }
    else if (this.camera.aspect < 0.9) { box = [new THREE.Vector3(-6.3, 0, -5.2), new THREE.Vector3(5.3, 0.8, 5.3)]; pitch = 52 * Math.PI / 180; } // 直式窄視窗：只框棋盤
    else { box = [new THREE.Vector3(-6.5, 0, -5.2), new THREE.Vector3(8.4, 1.2, 5.3)]; }
    return this.fit(box, pitch, yaw);
  }
  fit([mn, mx], pitch, yaw) {
    const target = mn.clone().add(mx).multiplyScalar(0.5);
    const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).normalize();
    const fwd = back.clone().negate();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    const tv = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), th = tv * this.camera.aspect;
    let d = 1;
    for (const x of [mn.x, mx.x]) for (const y of [mn.y, mx.y]) for (const z of [mn.z, mx.z]) {
      const p = new THREE.Vector3(x, y, z).sub(target), depth = p.dot(back);
      d = Math.max(d, Math.abs(p.dot(right)) / th + depth, Math.abs(p.dot(up)) / tv + depth);
    }
    d *= 1.03;
    return { pos: target.clone().addScaledVector(back, d), target };
  }
  applyView(view, sec = 0.45) {
    this.view = view; this.follow = null;
    const pose = this.viewPose(view);
    if (!sec) { this.camJob = null; this.camera.position.copy(pose.pos); this.camTarget.copy(pose.target); this.camera.lookAt(this.camTarget); return Promise.resolve(); }
    return this.camFree(pose, sec);
  }
  camFree(pose, sec) {
    if (this.camJob && this.camJob.res) this.camJob.res();
    const p0 = this.camera.position.clone(), t0 = this.camTarget.clone();
    this.camJob = { p0, t0, pose, dur: sec, k: 0 };
    return new Promise(r => { this.camJob.res = r; });
  }
  async intro() {
    const a = this.viewPose('intro'); this.camera.position.copy(a.pos); this.camTarget.copy(a.target); this.camera.lookAt(this.camTarget);
    await this.camFree(this.viewPose(this.view), 2.6);
  }
  skipIntro() { if (this.camJob) this.camJob.k = this.camJob.dur; }
  async focusOn(cells, sec = 0.4) {
    if (!this.autoCam || this.anim.skipping) return;
    const ps = cells.map(c => this.cellPos(c)); const mn = ps[0].clone(), mx = ps[0].clone(); ps.forEach(p => { mn.min(p); mx.max(p); });
    this.follow = null;
    await this.camFree(this.viewPose('focus', [mn, mx]), sec / this.anim.speed);
  }
  startFollow(obj) { if (this.autoCam && !this.anim.skipping) { this.camJob = null; this.follow = { obj, off: this.camera.position.clone().sub(this.camTarget) }; } }
  async restoreView() { this.follow = null; if (this.autoCam && !this.anim.skipping) await this.camFree(this.viewPose(this.view === 'top' ? 'top' : this.view), 0.4); }

  // ---------- 事件演出 ----------
  async playRoll(ev) {
    const d = this.die, start = this.diePos.clone().add(new THREE.Vector3(-0.4, 1.0, -0.2)), yaw = Math.random() * 6;
    const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    const q1 = dieUpQuat(ev.value, yaw);
    await this.anim.tween(0.7, k => {
      d.position.lerpVectors(start, this.diePos, k); d.position.y += Math.abs(Math.sin(k * Math.PI * 2.5)) * (1 - k) * 0.6;
      d.quaternion.slerpQuaternions(q0, q1, k);
    }, t => 1 - Math.pow(1 - t, 3));
    this.setDie(ev.value); this.burst(this.diePos, '#ffe9b8');
  }

  // 事件一：擲骰走棋（逐格跳，超過 100 反彈）
  async playMove(ev) {
    const m = this.pawns[ev.seat], u = m.userData;
    await this.focusOn([ev.from, ev.to, ...ev.path.slice(-3)]);
    this.setGlow(ev.to, 0.6, '#ffcc66');
    const hop = this.lowPower ? 0.18 : 0.24;
    let prev = m.position.clone();
    for (const c of ev.path) {
      const to = this.spot(c, ev.seat), from = prev.clone();
      m.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      await this.anim.tween(hop, k => {
        m.position.lerpVectors(from, to, k); m.position.y = lerp(from.y, to.y, k) + Math.sin(Math.PI * k) * 0.25;
        const sw = Math.sin(k * Math.PI * 2) * 0.5; u.arms[0].rotation.x = sw; u.arms[1].rotation.x = -sw; u.body.rotation.z = sw * 0.12;
      }, t => t);
      this.pawnCell[ev.seat] = c;
      if (c === 100 && ev.bounced) { this.floatText(this.cellPos(100), '超過 100，反彈！', '#ff9a80'); this.setGlow(100, 1, '#ff6a4a'); }
      prev = to;
    }
    this.resetPose(m); m.position.copy(this.spot(ev.to, ev.seat));
    this.pawnCell[ev.seat] = ev.to;
    this.floatText(this.cellPos(ev.to), `擲 ${ev.value} → 第 ${ev.to} 格`, '#ffe9b8');
    await this.anim.wait(0.2);
    if (ev.bounced) this.setGlow(100, 0);
  }

  // 抽題：突顯蛇頭／梯底，答題亭題卡翻起
  async playQuestion(ev) {
    const col = ev.kind === 'snake' ? COL.snake : COL.ladder;
    this.setGlow(ev.cell, 1, col); this.badges[ev.cell].userData.hot = true;
    this.setSign(ev);
    this.showCard(ev, null, false);
    this.floatText(this.cellPos(ev.cell), ev.kind === 'snake' ? `蛇頭！答錯滑到 ${ev.target}` : `梯底！答對爬到 ${ev.target}`, col);
    if (ev.kind === 'snake') { const h = this.snakeObj[ev.cell].obj.userData.headPivot; await this.anim.tween(0.35, k => { h.rotation.z = Math.sin(k * Math.PI * 3) * 0.25; }); }
    await this.anim.tween(0.5, k => { this.cardFlip.rotation.x = lerp(-Math.PI / 2 + 0.02, -0.25, k); });
  }

  async playVerdict(ev, res) {
    const ok = ev.correct, m = this.pawns[ev.seat], u = m.userData;
    const v = { correct: ok, answers: ev.answers, from: res.from, to: res.to };
    this.setSign(null, v); this.showCard(null, v, false);
    await this.anim.tween(0.3, k => { u.arms[1].rotation.x = -1.6 * Math.sin(Math.PI * k); u.cardPivot.rotation.y = Math.PI * k; });
    u.cardPivot.rotation.y = 0;
  }

  // 蛇頭答對：護盾擊退，蛇頭後仰，留在原格
  async playGuard(ev) {
    const m = this.pawns[ev.seat], h = this.snakeObj[ev.from].obj.userData.headPivot;
    this.shield.position.copy(m.position); this.shield.scale.setScalar(0.2);
    await this.anim.tween(0.5, k => { this.shield.material.opacity = 0.45 * Math.sin(Math.PI * k) + 0.1; this.shield.scale.setScalar(0.2 + k * 0.9); h.rotation.z = -0.6 * Math.sin(Math.PI * k); });
    this.shield.material.opacity = 0;
    this.burst(this.cellPos(ev.from), '#8fe0ff');
    this.floatText(this.cellPos(ev.from), `答對！保住第 ${ev.from} 格`, '#7fe0a0');
    await this.anim.wait(0.5);
  }

  // 事件二：蛇頭答錯滑落（沿瓷脊線滑到固定蛇尾格）
  async playSlide(ev) {
    const m = this.pawns[ev.seat], u = m.userData, sn = this.snakeObj[ev.from], col = COL.snake;
    await this.focusOn([ev.from, ev.to]);
    this.setGlow(ev.to, 1, col);
    this.floatText(this.cellPos(ev.from), `答錯！滑落 ${ev.from} → ${ev.to}`, '#ff9a80');
    const curve = sn.curve, start = m.position.clone(), first = curve.getPointAt(0).clone().add(new THREE.Vector3(0, 0.05, 0)), end = this.spot(ev.to, ev.seat);
    await this.anim.tween(0.3, k => { m.position.lerpVectors(start, first, k); m.position.y += Math.sin(Math.PI * k) * 0.2; });
    this.startFollow(m);
    await this.anim.tween(1.3, k => {
      const p = curve.getPointAt(k), tg = curve.getTangentAt(k); m.position.copy(p).add(new THREE.Vector3(0, 0.06, 0));
      m.rotation.y = Math.atan2(tg.x, tg.z); u.body.rotation.x = -0.5; u.arms.forEach(a => a.rotation.x = -2.6);
    }, t => t * t);
    const last = m.position.clone();
    await this.anim.tween(0.3, k => { m.position.lerpVectors(last, end, k); m.position.y += Math.sin(Math.PI * k) * 0.2; });
    this.resetPose(m); m.position.copy(end); this.pawnCell[ev.seat] = ev.to;
    this.burst(this.cellPos(ev.to), col);
    this.floatText(this.cellPos(ev.to), `停在第 ${ev.to} 格（${ev.to - ev.from}）`, '#ff9a80');
    await this.anim.wait(0.4);
    await this.restoreView();
  }

  // 事件三：梯底答對逐級爬升，鏡頭跟到梯頂再復位
  async playClimb(ev) {
    const m = this.pawns[ev.seat], u = m.userData, ld = this.ladderObj[ev.from], col = COL.ladder;
    await this.focusOn([ev.from, ev.to]);
    this.setGlow(ev.to, 1, col);
    this.floatText(this.cellPos(ev.from), `答對！爬梯 ${ev.from} → ${ev.to}`, '#7fe0a0');
    this.startFollow(m);
    const pts = [ld.a, ...ld.obj.userData.rungs, ld.b, this.spot(ev.to, ev.seat)];
    let prev = m.position.clone();
    const per = this.lowPower ? 0.11 : 0.15;
    for (let i = 0; i < pts.length; i++) {
      const to = pts[i].clone(); if (i < pts.length - 1) to.y += 0.04;
      const from = prev.clone();
      await this.anim.tween(per, k => {
        m.position.lerpVectors(from, to, k); m.position.y += Math.sin(Math.PI * k) * 0.08;
        const sw = Math.sin((i + k) * Math.PI); u.arms[0].rotation.x = -1.4 + sw * 0.5; u.arms[1].rotation.x = -1.4 - sw * 0.5;
      }, t => t);
      prev = to;
    }
    this.resetPose(m); m.position.copy(this.spot(ev.to, ev.seat)); this.pawnCell[ev.seat] = ev.to;
    this.burst(this.cellPos(ev.to), '#7fe0a0');
    this.floatText(this.cellPos(ev.to), `抵達第 ${ev.to} 格（+${ev.to - ev.from}）`, '#7fe0a0');
    await this.anim.wait(0.4);
    await this.restoreView();
  }

  // 梯底答錯：搖頭留原地
  async playStay(ev) {
    const m = this.pawns[ev.seat], u = m.userData;
    await this.anim.tween(0.6, k => { u.neck.rotation.y = Math.sin(k * Math.PI * 4) * 0.5; });
    u.neck.rotation.y = 0;
    this.floatText(this.cellPos(ev.from), `答錯，留在第 ${ev.from} 格`, '#ffcf7a');
    await this.anim.wait(0.4);
  }

  async playWin(ev) {
    const m = this.pawns[ev.seat];
    await this.focusOn([100, 89]);
    this.setGlow(100, 1, '#ffd36a');
    this.burst(this.cellPos(100), '#ffd36a', true);
    const a = m.position.clone();
    await this.anim.tween(0.8, k => { m.position.y = a.y + Math.sin(Math.PI * k) * 0.6; m.rotation.y = k * Math.PI * 2; });
    m.rotation.y = 0; m.position.copy(a);
    this.floatText(this.cellPos(100), '🏆 剛好抵達 100！', '#ffd36a');
    await this.anim.wait(0.4);
  }

  floatText(pos, text, color) {
    const el = document.createElement('div'); el.className = 'float'; el.textContent = text; el.style.color = color;
    this.overlay.appendChild(el); const p = pos.clone().add(new THREE.Vector3(0, 0.9, 0));
    (this.floats ||= []).push({ el, p, born: performance.now() });
    setTimeout(() => el.remove(), 2400);
  }

  // ---------- 每幀 ----------
  frame() {
    const dt = Math.min(0.1, this.clock.getDelta()); this.t += dt;
    this.anim.update(dt);
    if (this.camJob) {
      const j = this.camJob; j.k += dt; const k = ease(Math.min(1, j.k / j.dur));
      this.camera.position.lerpVectors(j.p0, j.pose.pos, k); this.camTarget.lerpVectors(j.t0, j.pose.target, k);
      if (j.k >= j.dur) { this.camJob = null; j.res && j.res(); }
    } else if (this.follow) {
      const f = this.follow, want = f.obj.position.clone(); this.camTarget.lerp(want, Math.min(1, dt * 5));
      this.camera.position.copy(this.camTarget).add(f.off);
    }
    this.camera.lookAt(this.camTarget);
    const st = this.state;
    this.pawns.forEach((m, i) => {
      const u = m.userData, cur = st && st.phase !== 'over' && st.current === i;
      u.mark.rotation.y = this.t * (cur ? 2.4 : 0.6);
      if (cur && !this.anim.active) u.neck.rotation.z = Math.sin(this.t * 2) * 0.06;
    });
    if (st && st.phase !== 'over' && this.pawns[st.current]) {
      const p = this.pawns[st.current].position; this.ring.visible = true; this.ring.position.set(p.x, TILE_TOP + 0.015, p.z); this.ring.scale.setScalar(1 + Math.sin(this.t * 4) * 0.06);
    } else this.ring.visible = false;
    for (const k in this.glows) { const g = this.glows[k], v = g.userData.v || 0; g.material.opacity = v ? v * (0.55 + 0.3 * Math.sin(this.t * 7)) : 0; g.visible = v > 0; }
    for (const k in this.badges) { const b = this.badges[k]; const hot = b.userData.hot; b.position.y = TILE_TOP + 0.52 + (hot ? 0.12 + Math.abs(Math.sin(this.t * 5)) * 0.15 : Math.sin(this.t * 1.5 + +k) * 0.02); b.scale.set(hot ? 0.5 : 0.34, hot ? 0.625 : 0.425, 1); }
    Object.values(this.snakeObj).forEach((s, i) => { s.obj.userData.tongue.scale.y = 0.6 + Math.abs(Math.sin(this.t * 5 + i)) * 0.8; });
    const fa = this.flag.geometry.attributes.position;
    for (let i = 0; i < fa.count; i++) { const x0 = this.flagBase[i * 3]; fa.setZ(i, Math.sin(this.t * 4 + x0 * 8) * 0.05 * (x0 + 0.25)); }
    fa.needsUpdate = true;
    if (this.dust.visible) { const dp = this.dust.geometry.attributes.position; for (let i = 0; i < dp.count; i++) { let y = dp.getY(i) + dt * 0.05; if (y > 4) y = 0; dp.setY(i, y); } dp.needsUpdate = true; }
    if (this.sparkLife > 0) {
      this.sparkLife -= dt; const a = this.sparks.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) { this.sparkVel[i * 3 + 1] -= 4 * dt; a.setXYZ(i, a.getX(i) + this.sparkVel[i * 3] * dt, a.getY(i) + this.sparkVel[i * 3 + 1] * dt, a.getZ(i) + this.sparkVel[i * 3 + 2] * dt); }
      a.needsUpdate = true; this.sparks.material.opacity = Math.max(0, Math.min(1, this.sparkLife));
    } else this.sparks.material.opacity = 0;
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  }

  placeLabels() {
    const r = this.canvas.getBoundingClientRect(), v = new THREE.Vector3(), used = [];
    this.labels.forEach(l => {
      const m = this.pawns[l.seat]; if (!m) return;
      v.copy(m.position); v.y += 0.95; v.project(this.camera);
      let x = (v.x + 1) / 2 * r.width, y = (1 - v.y) / 2 * r.height;
      for (const u of used) if (Math.abs(u[0] - x) < 110 && Math.abs(u[1] - y) < 22) y = u[1] - 24;
      const hw = l.el.offsetWidth / 2 + 4; x = Math.min(Math.max(x, hw), r.width - hw); y = Math.max(y, l.el.offsetHeight + 40);
      used.push([x, y]);
      l.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      l.el.style.display = v.z < 1 ? '' : 'none';
    });
    const now = performance.now();
    (this.floats || []).forEach(f => {
      v.copy(f.p); v.y += (now - f.born) / 1000 * 0.35; v.project(this.camera);
      f.el.style.transform = `translate(${(v.x + 1) / 2 * r.width}px, ${(1 - v.y) / 2 * r.height}px) translate(-50%, -100%)`;
      f.el.style.opacity = String(Math.max(0, 1 - (now - f.born) / 2400));
    });
    this.floats = (this.floats || []).filter(f => now - f.born < 2400);
  }

  setLowPower(on) {
    this.lowPower = on;
    this.renderer.setPixelRatio(on ? 1 : Math.min(2, window.devicePixelRatio || 1));
    this.key.shadow.mapSize.set(on ? 512 : 2048, on ? 512 : 2048); this.key.shadow.map?.dispose(); this.key.shadow.map = null;
    this.dust.visible = !on; this.decor.visible = !on; this.lamp.visible = !on;
    this.resize();
  }
}

export function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
