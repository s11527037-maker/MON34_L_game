// 問答蛇梯 3D — JSON API 包裝（開局／取狀態／提交動作／重開）
async function call(url, body) {
  const opt = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  let r;
  try { r = await fetch(url, opt); } catch (e) { return { ok: false, error: 'network', message: '連線失敗，請確認伺服器仍在執行' }; }
  try { return await r.json(); } catch (e) { return { ok: false, error: 'bad_json', message: `伺服器回應異常（${r.status}）` }; }
}
let seq = 0;
export const newActionId = () => (crypto.randomUUID ? crypto.randomUUID() : `a${Date.now()}-${Math.random().toString(36).slice(2)}`) + '-' + (++seq);
export const api = {
  meta: () => call('/api/meta'),
  newGame: body => call('/api/new', body),
  state: id => call('/api/state?game_id=' + encodeURIComponent(id)),
  action: body => call('/api/action', body),
  restart: body => call('/api/restart', body),
};
