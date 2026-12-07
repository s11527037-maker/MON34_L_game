"""問答蛇梯 3D — Flask 權威伺服器（MON34 L 組）。

狀態、擲骰、抽題、判分、移動、回合與勝負都只在這裡決定；前端只負責畫面與動畫。
題目正解在作答前不會送到瀏覽器。
啟動：python app.py（預設 http://127.0.0.1:5130，環境變數 SNAKEQ_PORT 可改埠）
測試模式：SNAKEQ_TEST=1 時 /api/new 可帶 dice（固定骰序）、deck（固定題序）、cpu_results（固定電腦對錯）。
"""
import os
import secrets
import threading

from flask import Flask, jsonify, render_template, request

import rules

app = Flask(__name__)
app.json.sort_keys = False
app.json.ensure_ascii = False
TEST_MODE = os.environ.get("SNAKEQ_TEST") == "1"

GAMES: dict = {}
LOCK = threading.Lock()


def err(code, message, status=400, entry=None):
    body = {"ok": False, "error": code, "message": message}
    if entry is not None:
        body["state"] = entry["game"].to_dict()
    return jsonify(body), status


def parse_players(raw):
    if not isinstance(raw, list):
        return None
    out = []
    for p in raw:
        if not isinstance(p, dict):
            return None
        out.append({"name": str(p.get("name") or "")[:8], "ai": bool(p.get("ai")), "accuracy": p.get("accuracy", 50)})
    return out


def create_game(cfg):
    kw = {}
    if TEST_MODE:
        for k in ("dice", "deck", "cpu_results"):
            if isinstance(cfg.get(k), list):
                kw[k] = cfg[k]
    g = rules.Game(cfg["players"], seed=cfg.get("seed"), **kw)
    gid = secrets.token_hex(6)
    entry = {"game": g, "token": secrets.token_urlsafe(12), "config": cfg, "seen": {}, "id": gid}
    with LOCK:
        GAMES[gid] = entry
        while len(GAMES) > 200:
            GAMES.pop(next(iter(GAMES)))
    return entry


def new_response(entry):
    return jsonify({"ok": True, "game_id": entry["id"], "token": entry["token"], "state": entry["game"].to_dict()})


def lookup(gid, token):
    entry = GAMES.get(str(gid or ""))
    if not entry:
        return None, False
    return entry, bool(token) and secrets.compare_digest(str(token), entry["token"])


@app.get("/")
def index():
    return render_template("index.html", test_mode=TEST_MODE)


@app.get("/api/meta")
def api_meta():
    return jsonify({
        "goal": rules.GOAL, "snakes": rules.SNAKES, "ladders": rules.LADDERS,
        "players": [rules.MIN_PLAYERS, rules.MAX_PLAYERS], "looks": rules.PLAYER_LOOK,
        "cpu_default": rules.CPU_DEFAULT_ACCURACY, "deck_total": len(rules.QUESTIONS),
        "topics": sorted({q["topic"] for q in rules.QUESTIONS}),
        "tentative": rules.TENTATIVE, "test_mode": TEST_MODE,
    })


@app.post("/api/new")
def api_new():
    data = request.get_json(silent=True) or {}
    players = parse_players(data.get("players"))
    if players is None:
        return err("bad_players", "玩家資料格式錯誤")
    seed = data.get("seed")
    if not isinstance(seed, (int, str)) or seed == "" or isinstance(seed, bool):
        seed = None
    cfg = {"players": players, "seed": seed}
    for k in ("dice", "deck", "cpu_results"):
        if k in data:
            cfg[k] = data[k]
    try:
        entry = create_game(cfg)
    except rules.RuleError as e:
        return err(e.code, e.message)
    return new_response(entry)


@app.post("/api/restart")
def api_restart():
    data = request.get_json(silent=True) or {}
    entry, ok = lookup(data.get("game_id"), data.get("token"))
    if not entry:
        return err("no_game", "找不到這一局，請重新開局", 404)
    if not ok:
        return err("bad_token", "身分驗證失敗，不能重開這一局", 403)
    ne = create_game(dict(entry["config"]))
    with LOCK:
        GAMES.pop(entry["id"], None)
    return new_response(ne)


@app.get("/api/state")
def api_state():
    entry, _ = lookup(request.args.get("game_id"), None)
    if not entry:
        return err("no_game", "找不到這一局", 404)
    return jsonify({"ok": True, "state": entry["game"].to_dict()})


@app.post("/api/action")
def api_action():
    data = request.get_json(silent=True) or {}
    entry, ok = lookup(data.get("game_id"), data.get("token"))
    if not entry:
        return err("no_game", "找不到這一局，請重新開局", 404)
    if not ok:
        return err("bad_token", "身分驗證失敗", 403)
    g = entry["game"]
    action_id = str(data.get("action_id") or "")[:64]
    if not action_id:
        return err("bad_action_id", "缺少動作識別碼", entry=entry)
    with LOCK:
        if action_id in entry["seen"]:
            return err("duplicate", "這個動作已經處理過了（重送已忽略，不會重複移動）", 409, entry)
        if data.get("version") != g.version:
            return err("stale", "畫面狀態已過時，已同步最新狀態", 409, entry)
        seat = data.get("seat")
        if not isinstance(seat, int) or isinstance(seat, bool):
            return err("bad_seat", "缺少行動者", entry=entry)
        kind = data.get("type")
        try:
            if kind == "roll":
                events = g.roll(seat)
            elif kind == "answer":
                events = g.answer(seat, str(data.get("question_id") or ""), data.get("answer"))
            else:
                return err("bad_type", "不支援的動作", entry=entry)
        except rules.RuleError as e:
            return err(e.code, e.message, 409 if e.code in ("not_your_turn", "game_over", "wrong_phase", "wrong_question") else 400, entry)
        entry["seen"][action_id] = True
    return jsonify({"ok": True, "events": events, "state": g.to_dict()})


if __name__ == "__main__":
    port = int(os.environ.get("SNAKEQ_PORT", "5130"))
    app.run(host="127.0.0.1", port=port, debug=False, threaded=True)
