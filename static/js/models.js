// 問答蛇梯 3D — 程序化模型與材質（全部原創幾何與 Canvas 貼圖，無外部素材）
import * as THREE from 'three';

const texCache = new Map();
export function canvasTex(w, h, draw, key) {
  if (key && texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (key) texCache.set(key, t);
  return t;
}
export function rand(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
export function mat(color, opt = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...opt }); }

export const COL = { snake: '#c8372d', ladder: '#2e8b4e', ink: '#3a2a1a', paper: '#efe3c6', celadon: '#8fc3ad', wood: '#a8743e', gold: '#d9a63a' };
const FONT = '"Microsoft JhengHei", "Noto Sans TC", "PingFang TC", sans-serif';

// 倒角方塊（捕捉亮邊）
export function rbox(w, h, d, r = 0.04) {
  const s = new THREE.Shape(), x = -w / 2 + r, y = -d / 2 + r, W = w - 2 * r, D = d - 2 * r;
  s.moveTo(x, y); s.lineTo(x + W, y); s.lineTo(x + W, y + D); s.lineTo(x, y + D); s.lineTo(x, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, h - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(-Math.PI / 2); g.center();
  return g;
}

// 石板細紋（只放大面）
export function slabTexture(base, seed) {
  return canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    const r = rand(seed);
    for (let i = 0; i < 700; i++) { const a = r() * 0.08; x.fillStyle = r() > 0.5 ? `rgba(255,250,235,${a})` : `rgba(70,55,35,${a})`; x.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
  }, 'slab' + base + seed);
}
export function woodTexture(base = '#8a5a30', seed = 2) {
  return canvasTex(512, 128, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    const r = rand(seed);
    for (let i = 0; i < 46; i++) {
      x.strokeStyle = `rgba(${r() > 0.5 ? '255,220,170' : '50,28,12'},${0.06 + r() * 0.1})`; x.lineWidth = 1 + r() * 2;
      x.beginPath(); let y = r() * h; x.moveTo(0, y);
      for (let k = 0; k <= 8; k++) x.lineTo(k * w / 8, y += (r() - 0.5) * 6);
      x.stroke();
    }
  }, 'wood' + base + seed);
}

// ---------------- 棋盤頂面圖集（格號＋蛇頭紅問號＋梯底綠問號） ----------------
export function cellRC(n) { const r = Math.floor((n - 1) / 10), k = (n - 1) % 10; return [r, r % 2 === 0 ? k : 9 - k]; }

export function boardAtlas(snakes, ladders) {
  const S = 2048, cw = S / 10;
  const tails = {}, tops = {};
  for (const [h, t] of Object.entries(snakes)) tails[t] = +h;
  for (const [b, t] of Object.entries(ladders)) tops[t] = +b;
  return canvasTex(S, S, (x) => {
    const r = rand(5);
    for (let n = 1; n <= 100; n++) {
      const [row, col] = cellRC(n), px = col * cw, py = (9 - row) * cw;
      const base = n === 100 ? '#f1d27a' : ((row + col) % 2 ? '#e6d6b4' : '#d4c19a');
      x.fillStyle = base; x.fillRect(px, py, cw, cw);
      for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(80,60,35,${r() * 0.07})`; x.fillRect(px + r() * cw, py + r() * cw, 2 + r() * 3, 2); }
      x.strokeStyle = 'rgba(58,42,26,0.55)'; x.lineWidth = 5; x.strokeRect(px + 8, py + 8, cw - 16, cw - 16);
      // 格號（左上，避開蛇梯端點）
      x.fillStyle = COL.ink; x.textAlign = 'left'; x.textBaseline = 'top';
      x.font = `bold ${n === 100 ? 60 : 72}px "Segoe UI", Arial, sans-serif`; x.fillText(String(n), px + 18, py + 14);
      let tag = null;
      if (snakes[n] !== undefined) tag = { c: COL.snake, q: '?', t: `蛇頭↓${snakes[n]}` };
      else if (ladders[n] !== undefined) tag = { c: COL.ladder, q: '?', t: `梯底↑${ladders[n]}` };
      if (tag) {
        x.fillStyle = tag.c; x.beginPath(); x.arc(px + cw - 52, py + 56, 40, 0, Math.PI * 2); x.fill();
        x.strokeStyle = '#fff6e0'; x.lineWidth = 5; x.stroke();
        x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 60px "Segoe UI", Arial'; x.fillText('?', px + cw - 52, py + 60);
        x.fillStyle = tag.c; x.font = `bold 38px ${FONT}`; x.fillText(tag.t, px + cw / 2, py + cw - 34);
      } else if (tails[n] !== undefined) {
        x.fillStyle = '#6f8a7c'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `bold 32px ${FONT}`; x.fillText(`蛇尾←${tails[n]}`, px + cw / 2, py + cw - 34);
      } else if (tops[n] !== undefined) {
        x.fillStyle = '#5c7a47'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `bold 32px ${FONT}`; x.fillText(`梯頂←${tops[n]}`, px + cw / 2, py + cw - 34);
      }
      if (n === 100) { x.fillStyle = '#7a4a0c'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `bold 44px ${FONT}`; x.fillText('終點', px + cw / 2, py + cw - 40); }
      if (n === 1) { x.fillStyle = '#7a4a0c'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `bold 36px ${FONT}`; x.fillText('起步', px + cw / 2, py + cw - 34); }
    }
  }, 'atlas');
}

// 文字看板（Sprite 或平面），可重畫
export function textBoard(lines, opt = {}) {
  const w = opt.w || 512, h = opt.h || 160;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const draw = (ls, o2 = {}) => {
    const x = c.getContext('2d'); x.clearRect(0, 0, w, h);
    x.fillStyle = o2.bg || opt.bg || 'rgba(250,242,222,0.96)'; x.beginPath(); x.roundRect(4, 4, w - 8, h - 8, 20); x.fill();
    x.strokeStyle = o2.stroke || opt.stroke || COL.ink; x.lineWidth = 6; x.stroke();
    const n = ls.length, fs = Math.min(opt.font || 50, (h - 24) / n * 0.82);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    ls.forEach((l, i) => {
      const line = typeof l === 'string' ? { t: l } : l;
      x.fillStyle = line.c || o2.fg || opt.fg || COL.ink; x.font = `bold ${fs * (line.s || 1)}px ${FONT}`;
      x.fillText(line.t, w / 2, h / 2 + (i - (n - 1) / 2) * fs * 1.2, w - 30);
    });
    t.needsUpdate = true;
  };
  draw(lines);
  let obj;
  if (opt.plane) {
    obj = new THREE.Mesh(new THREE.PlaneGeometry(opt.scale || 1.6, (opt.scale || 1.6) * h / w), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, transparent: true }));
  } else {
    obj = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: opt.depthTest ?? true }));
    const s = opt.scale || 1.6; obj.scale.set(s, s * h / w, 1);
  }
  obj.userData.set = draw;
  return obj;
}

// 問號徽章（蛇頭紅、梯底綠）
export function qBadge(kind) {
  const tex = canvasTex(128, 160, (x) => {
    const c = kind === 'snake' ? COL.snake : COL.ladder;
    x.fillStyle = c; x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.moveTo(44, 110); x.lineTo(84, 110); x.lineTo(64, 152); x.fill();
    x.strokeStyle = '#fff6e0'; x.lineWidth = 7; x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#fff'; x.font = 'bold 88px "Segoe UI", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 64, 70);
  }, 'q' + kind);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sp.scale.set(0.34, 0.425, 1); sp.center.set(0.5, 0);
  return sp;
}

// ---------------- 答題棋偶（手臂、頭部各有樞軸；色相＋帽頂形狀區分） ----------------
export function makePawn(color, shape) {
  const g = new THREE.Group();
  const robe = mat(color, { roughness: 0.7 });
  const trim = mat('#f4ead2', { roughness: 0.7 });
  const skin = mat('#f0c9a0', { roughness: 0.6 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.07, 28), mat(color, { roughness: 0.4, metalness: 0.15 }));
  base.position.y = 0.035; g.add(base);
  const body = new THREE.Group(); g.add(body);                 // 身體樞軸（走路搖擺）
  const pts = [[0, 0.07], [0.17, 0.07], [0.15, 0.2], [0.11, 0.36], [0.085, 0.48], [0.06, 0.52], [0, 0.53]].map(([a, b]) => new THREE.Vector2(a, b));
  const robeM = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), robe); body.add(robeM);
  const sash = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 8, 24), trim); sash.rotation.x = Math.PI / 2; sash.position.y = 0.3; body.add(sash);
  const neck = new THREE.Group(); neck.position.y = 0.53; body.add(neck);   // 頭部樞軸
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 14), skin); head.position.y = 0.09; neck.add(head);
  const eyeM = new THREE.MeshBasicMaterial({ color: '#2a1a10' });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), eyeM); e.position.set(0.035 * s, 0.1, 0.085); neck.add(e); }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.105, 0.05, 20), mat('#2a2520', { roughness: 0.5 })); cap.position.y = 0.17; neck.add(cap);
  const mark = shapeMark(shape, color); mark.position.y = 0.26; neck.add(mark);
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0.1 * s, 0.45, 0); body.add(sh);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.2, 10), robe); arm.position.y = -0.1; sh.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), skin); hand.position.y = -0.21; sh.add(hand);
    arms.push(sh);
  }
  // 右手拿答題小卡（翻軸）
  const cardPivot = new THREE.Group(); cardPivot.position.set(0, -0.2, 0.04); arms[1].add(cardPivot);
  const card = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.008), trim); card.position.set(0, 0.06, 0.02); cardPivot.add(card);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // 接觸陰影（假影，顯示落腳）
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.26, 24), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.004; g.add(blob);
  g.userData = { body, neck, arms, cardPivot, mark, blob };
  return g;
}

export function shapeMark(shape, color) {
  const s = new THREE.Shape();
  if (shape === '圓') s.absarc(0, 0, 0.065, 0, Math.PI * 2);
  else if (shape === '方') { s.moveTo(-0.055, -0.055); s.lineTo(0.055, -0.055); s.lineTo(0.055, 0.055); s.lineTo(-0.055, 0.055); }
  else if (shape === '三角') { s.moveTo(0, 0.075); s.lineTo(0.07, -0.05); s.lineTo(-0.07, -0.05); }
  else { s.moveTo(0, 0.08); s.lineTo(0.06, 0); s.lineTo(0, -0.08); s.lineTo(-0.06, 0); }
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1 });
  geo.center();
  return new THREE.Mesh(geo, mat(color, { emissive: color, emissiveIntensity: 0.3, roughness: 0.35 }));
}

// ---------------- 青瓷蛇（頭粗尾細的管體＋開片紋） ----------------
export function makeSnake(curve, seed = 1) {
  const seg = 110, rad = 12;
  const geo = new THREE.TubeGeometry(curve, seg, 0.085, rad, false);
  const pos = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPointAt(t), k = 1.0 - 0.72 * t;
    for (let j = 0; j <= rad; j++) { const idx = i * (rad + 1) + j; v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(k).add(c); pos.setXYZ(idx, v.x, v.y, v.z); }
  }
  geo.computeVertexNormals();
  const tex = canvasTex(1024, 64, (x, w, h) => {
    x.fillStyle = COL.celadon; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 32; i++) { x.fillStyle = i % 2 ? 'rgba(40,90,75,0.35)' : 'rgba(230,250,240,0.25)'; x.beginPath(); x.ellipse(i * w / 32 + 16, h / 2, 12, h * 0.42, 0, 0, Math.PI * 2); x.fill(); }
    const r = rand(9); x.strokeStyle = 'rgba(60,80,70,0.35)'; x.lineWidth = 1;
    for (let i = 0; i < 140; i++) { x.beginPath(); let px = r() * w, py = r() * h; x.moveTo(px, py); for (let k = 0; k < 3; k++) x.lineTo(px += (r() - 0.5) * 22, py += (r() - 0.5) * 22); x.stroke(); }
  }, 'celadon');
  const g = new THREE.Group();
  const porcelain = new THREE.MeshStandardMaterial({ color: '#ffffff', map: tex, roughness: 0.22, metalness: 0.05 });
  const body = new THREE.Mesh(geo, porcelain); g.add(body);
  const p0 = curve.getPointAt(0), t0 = curve.getTangentAt(0);
  const headPivot = new THREE.Group(); headPivot.position.copy(p0); g.add(headPivot);   // 頭部樞軸（擊退時後仰）
  headPivot.lookAt(p0.clone().addScaledVector(t0, -1));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 12), new THREE.MeshStandardMaterial({ color: '#7fb79f', roughness: 0.2, metalness: 0.05 }));
  head.scale.set(1, 0.68, 1.4); head.position.z = 0.07; headPivot.add(head);
  const eyeM = new THREE.MeshBasicMaterial({ color: '#2b1a12' });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), eyeM); e.position.set(0.075 * s, 0.05, 0.13); headPivot.add(e); }
  const tongue = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.12, 4), new THREE.MeshBasicMaterial({ color: COL.snake }));
  tongue.rotation.x = Math.PI / 2; tongue.position.set(0, -0.01, 0.26); headPivot.add(tongue);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = { headPivot, tongue, porcelain, seed };
  return g;
}

// ---------------- 折木梯（兩段梯身＋中間鉸鏈） ----------------
export function makeLadder(a, apex, b) {
  const g = new THREE.Group();
  const wood = mat('#ffffff', { map: woodTexture('#a8743e', 4), roughness: 0.7 });
  const rungM = mat('#c9955a', { roughness: 0.65 });
  const segs = [[a, apex], [apex, b]], rungs = [];
  const dirAB = new THREE.Vector3().subVectors(b, a); dirAB.y = 0; dirAB.normalize();
  const side = new THREE.Vector3(-dirAB.z, 0, dirAB.x);   // 水平垂直方向
  for (const [p, q] of segs) {
    const len = p.distanceTo(q), mid = p.clone().add(q).multiplyScalar(0.5);
    const dir = q.clone().sub(p).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, len, 0.045), wood);
      rail.position.copy(mid).addScaledVector(side, 0.16 * s); rail.quaternion.copy(quat); g.add(rail);
    }
    const n = Math.max(2, Math.round(len / 0.24));
    for (let i = 1; i < n; i++) {
      const pt = p.clone().lerp(q, i / n);
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.32, 8), rungM);
      rung.position.copy(pt); rung.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), side); g.add(rung);
      rungs.push(pt.clone());
    }
  }
  // 鉸鏈
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 12), mat('#6b6158', { metalness: 0.6, roughness: 0.35 }));
  hinge.position.copy(apex); hinge.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), side); g.add(hinge);
  // 撐腳
  for (const s of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, apex.y - a.y, 6), wood);
    foot.position.set(apex.x + side.x * 0.16 * s, (apex.y + a.y) / 2, apex.z + side.z * 0.16 * s); g.add(foot);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = { rungs, wood, side };
  return g;
}

// ---------------- 骰子 ----------------
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
export const DIE_FACE_ORDER = [3, 4, 1, 6, 2, 5]; // +x,-x,+y,-y,+z,-z
const FACE_NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export function makeDie() {
  const mats = DIE_FACE_ORDER.map(v => new THREE.MeshStandardMaterial({ roughness: 0.45, map: canvasTex(128, 128, (x) => {
    x.fillStyle = '#f6efe0'; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = '#b89a6a'; x.lineWidth = 8; x.strokeRect(4, 4, 120, 120);
    x.fillStyle = v === 1 ? COL.snake : '#2a1c10';
    for (const [p, q] of PIPS[v]) { x.beginPath(); x.arc(64 + p * 32, 64 + q * 32, v === 1 ? 18 : 12, 0, Math.PI * 2); x.fill(); }
  }, 'die' + v) }));
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), mats);
  m.castShadow = true;
  return m;
}
export function dieUpQuat(value, yaw = 0) {
  const n = FACE_NORMALS[DIE_FACE_ORDER.indexOf(value)];
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...n), new THREE.Vector3(0, 1, 0));
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(q);
}

// ---------------- 答題亭（亭頂、櫃台、固定答題板、可翻面題卡） ----------------
export function makeBooth() {
  const g = new THREE.Group();
  const wood = mat('#ffffff', { map: woodTexture('#7a4b26', 7), roughness: 0.7 });
  const red = mat('#9c3a2a', { roughness: 0.6 });
  const floor = new THREE.Mesh(rbox(2.2, 0.16, 1.7, 0.04), mat('#bfae8c', { map: slabTexture('#bfae8c', 3) })); floor.position.y = 0.08; g.add(floor);
  for (const [x, z] of [[-0.95, -0.7], [0.95, -0.7], [-0.95, 0.7], [0.95, 0.7]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.7, 10), red); post.position.set(x, 1.0, z); g.add(post);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.6, 4, 1), mat('#3f5f55', { roughness: 0.55 }));
  roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 0.85); roof.position.y = 2.1; g.add(roof);
  const eave = new THREE.Mesh(rbox(2.4, 0.08, 1.9, 0.03), wood); eave.position.y = 1.83; g.add(eave);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), mat(COL.gold, { metalness: 0.6, roughness: 0.3 })); finial.position.y = 2.45; g.add(finial);
  const counter = new THREE.Mesh(rbox(1.6, 0.55, 0.45, 0.04), wood); counter.position.set(0, 0.44, 0.35); g.add(counter);
  // 題卡（翻軸在下緣）
  const flip = new THREE.Group(); flip.position.set(0, 0.73, 0.3); g.add(flip);
  const cardTex = { cur: null };
  const cardFront = textBoard(['題目卡'], { w: 384, h: 256, plane: true, scale: 0.9 });
  cardFront.position.set(0, 0.3, 0.012); flip.add(cardFront);
  const cardBack = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.62, 0.02), mat('#5a3a1e'));
  cardBack.position.set(0, 0.3, 0); flip.add(cardBack);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = { flip, cardFront, cardTex };
  return g;
}

// 書房背景（低飽和，放後景）
export function makeBookshelf(seed = 1) {
  const g = new THREE.Group();
  const wood = mat('#ffffff', { map: woodTexture('#5a4030', 11), roughness: 0.85 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 0.06), wood); back.position.set(0, 1.3, -0.25); g.add(back);
  for (const s of [-1, 1]) { const sd = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 0.6), wood); sd.position.set(s * 2.06, 1.3, 0); g.add(sd); }
  for (let s = 0; s < 4; s++) { const sh = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.06, 0.6), wood); sh.position.set(0, 0.22 + s * 0.8, 0); g.add(sh); }
  const r = rand(seed);
  const hues = ['#8a5a4a', '#5e6e7a', '#7a7250', '#6a5a7a', '#8a7a5a', '#4e6a5a'];
  for (let s = 0; s < 3; s++) {
    let x = -1.9;
    while (x < 1.8) {
      const w = 0.08 + r() * 0.1, h = 0.45 + r() * 0.25;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), mat(hues[Math.floor(r() * hues.length)], { roughness: 0.9 }));
      b.position.set(x + w / 2, 0.25 + s * 0.8 + h / 2, 0.08); g.add(b); x += w + 0.015;
    }
  }
  return g;
}
