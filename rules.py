"""問答蛇梯棋 — 規則核心（MON34 L 組）。

規則以第二週程式 main.py（第二週程式碼 7z 內）為準，第一週 main.py、學習單、期中報告為對照：
- 2～4 人，從第 0 格（起點外）出發，依座位順序擲一顆六面骰前進。
- 只有停在「蛇頭」或「梯子底部」才抽一張題目紙條作答：
    蛇頭：答對 → 留在原格；答錯 → 滑到蛇尾。
    梯底：答對 → 爬到梯頂；答錯 → 留在原格。
  普通格不出題，不會「每次答對才擲骰」。
- 超過 100 格時往回反彈多出的步數；反彈後停在蛇頭／梯底一樣要答題。
- 剛好抵達第 100 格立即獲勝，不再判定特殊格。
- 蛇梯只結算一次（蛇尾、梯頂不再連鎖；本地圖兩端本來也不重疊）。
- 題目紙條洗牌後依序抽，抽完再把整副母題庫放回重洗。
- 作答比對：去除前後空白、忽略英文大小寫，符合任一同義詞即正確。

此模組不碰任何輸入輸出，由 Flask（app.py）呼叫；隨機數一律走 Game 自己的 random.Random，
測試可傳 seed、固定骰序（dice）、固定題序（deck）、固定電腦答題結果（cpu_results）。
"""
from __future__ import annotations

import random

GOAL = 100
MIN_PLAYERS, MAX_PLAYERS = 2, 4
BOUNCE_BACK = True          # 第二週 main.py：play_turn(..., bounce_back=True)
CPU_DEFAULT_ACCURACY = 50   # 第二週 main.py：simulate_game(win_rate=0.5)

# 第二週 main.py init_board()（梯子 28→54；第一週為 28→84，第二週報告說明為平衡而縮短）
SNAKES = {16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78}
LADDERS = {4: 14, 9: 31, 21: 42, 28: 54, 36: 44, 51: 67, 71: 91, 80: 99}

PLAYER_LOOK = [
    {"color": "#d2453a", "symbol": "●", "shape": "圓"},
    {"color": "#2f7fd0", "symbol": "■", "shape": "方"},
    {"color": "#e0a21c", "symbol": "▲", "shape": "三角"},
    {"color": "#7a4fc4", "symbol": "◆", "shape": "菱"},
]

# 題庫：題目與答案逐字照抄第二週 main.py load_questions()（主題取自題目開頭【】）。
# difficulty 與 explanation 來源沒有，標「暫補」。
_SRC_QUESTIONS = [
    ("特殊教育", "【特殊教育】專為視障者設計、透過手指觸摸凸點來閱讀的文字系統稱為什麼？", ["點字", "盲文"], 1,
     "點字由凸點組成，視障者以指尖觸摸閱讀。"),
    ("特殊教育", "【特殊教育】聽覺障礙者最常使用雙手動作與表情來溝通的語言稱為什麼？", ["手語"], 1,
     "手語以手形、動作與臉部表情表達意思，是完整的語言。"),
    ("特殊教育", "【特殊教育】在公共建築常見、輪椅符號所在的無障礙傾斜通道稱為什麼？", ["無障礙坡道", "斜坡道", "坡道"], 1,
     "無障礙坡道讓輪椅使用者不必走樓梯即可進出。"),
    ("特殊教育", "【特殊教育】協助視障者安全行走、搭乘大眾運輸時不可隨意撫摸的工作犬稱為什麼？", ["導盲犬"], 1,
     "導盲犬工作時需要專心，旁人不應撫摸或餵食。"),
    ("特殊教育", "【特殊教育】在臺灣，每年幾月幾日是『國際身心障礙者日』？（格式如 1月1日）", ["12月3日", "十二月三日"], 2,
     "聯合國訂 12 月 3 日為國際身心障礙者日。"),
    ("英語", "【英語】英文單字『Library』的中文意思是什麼？", ["圖書館"], 1,
     "Library 是圖書館；書店是 bookstore。"),
    ("英語", "【英語】在公共場所看到綠色標誌寫著『EXIT』，代表什麼意思？", ["出口"], 1,
     "EXIT 指出口；入口是 ENTRANCE。"),
    ("英語", "【英語】『星期三』的英文單字怎麼拼？", ["Wednesday"], 2,
     "Wednesday 的第一個 d 不發音，拼寫時容易漏掉。"),
    ("英語", "【英語】英文成語『Break a leg』通常用來祝賀別人什麼事？（請填：祝你好運 / 祝你受傷）", ["祝你好運", "好運"], 2,
     "Break a leg 是演出前祝對方好運的俗語，不是真的要人受傷。"),
    ("英語", "【英語】代表『人工智慧』的兩個英文字母縮寫是什麼？", ["AI"], 1,
     "AI 是 Artificial Intelligence 的縮寫。"),
    ("文化", "【文化】農曆五月五日划龍舟、吃粽子、掛艾草是哪一個傳統節日？", ["端午節", "端午"], 1,
     "端午節在農曆五月初五，有划龍舟、吃粽子等習俗。"),
    ("文化", "【文化】臺灣原住民族中，以『飛魚祭』和拼板舟文化聞名的是哪一族？", ["達悟族", "雅美族"], 2,
     "蘭嶼的達悟族（舊稱雅美族）以飛魚祭與拼板舟聞名。"),
    ("文化", "【文化】日本傳統服飾『和服』的英文音譯常稱為什麼？（請填：Kimono / Sushi）", ["Kimono"], 1,
     "和服音譯為 Kimono；Sushi 是壽司。"),
    ("文化", "【文化】在臺灣傳統建築屋頂上常見、用來驅邪避煞的陶製獅子稱為什麼？", ["風獅爺"], 2,
     "風獅爺常見於金門等地，用來鎮風驅邪。"),
    ("文化", "【文化】世界三大宗教中，經典為《古蘭經》的是哪一個宗教？", ["伊斯蘭教", "回教"], 1,
     "《古蘭經》是伊斯蘭教（又稱回教）的經典。"),
    ("自然資源", "【自然資源】透過太陽能板將陽光轉換為電力的發電方式稱為什麼？", ["太陽能發電", "太陽能"], 1,
     "太陽能板利用光電效應把陽光轉成電能。"),
    ("自然資源", "【自然資源】地球上含量最多、佔地表約 70% 的液體資源是什麼？", ["水", "水資源", "海水"], 1,
     "地表約七成被水覆蓋，其中絕大部分是海水。"),
    ("自然資源", "【自然資源】由古代植物埋在地底經過高溫高壓轉化而成的黑色固體化石燃料是什麼？", ["煤炭", "煤", "煤礦"], 2,
     "煤炭是古代植物經長時間高溫高壓形成的化石燃料。"),
    ("自然資源", "【自然資源】為了減少塑膠垃圾，我們常提倡的環保 3R 原則分別是減量、重複使用與什麼？", ["回收", "資源回收", "再利用"], 1,
     "3R 指 Reduce 減量、Reuse 重複使用、Recycle 回收。"),
    ("自然資源", "【自然資源】被稱為『地球之肺』、能吸收大量二氧化碳並產生氧氣的生態系統是什麼？", ["森林", "雨林", "熱帶雨林"], 2,
     "森林（尤其熱帶雨林）行光合作用，吸收二氧化碳並釋放氧氣。"),
]
QUESTIONS = [
    {"id": f"Q{i + 1:02d}", "topic": t, "q": q, "answers": a, "difficulty": d, "explanation": e}
    for i, (t, q, a, d, e) in enumerate(_SRC_QUESTIONS)
]
QBANK = {x["id"]: x for x in QUESTIONS}
DIFF_TEXT = {1: "基礎", 2: "進階"}


class RuleError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


def validate_board(snakes=SNAKES, ladders=LADDERS, goal=GOAL):
    """對應第二週 init_board() 的三個 assert。"""
    assert all(head > tail and 1 < head < goal for head, tail in snakes.items()), "蛇的座標設定有誤！"
    assert all(b < t and 1 <= b < goal and t <= goal for b, t in ladders.items()), "梯子的座標設定有誤！"
    assert set(snakes).isdisjoint(ladders), "同一格不能同時有蛇頭與梯子底部！"
    return True


validate_board()


def classify_cell(cell: int) -> str:
    """回傳 'goal'、'snake'（蛇頭）、'ladder'（梯底）或 'normal'。"""
    if cell == GOAL:
        return "goal"
    if cell in SNAKES:
        return "snake"
    if cell in LADDERS:
        return "ladder"
    return "normal"


def move_player(current: int, steps: int, goal: int = GOAL, bounce_back: bool = BOUNCE_BACK):
    """第二週 move_player：超過終點就往回反彈多出的步數。回傳 (落點, 逐格路徑)。"""
    path, pos, direction = [], current, 1
    for _ in range(steps):
        if bounce_back and pos == goal:
            direction = -1
        if not bounce_back and pos == goal:
            break
        pos += direction
        path.append(pos)
    return pos, path


def check_winner(position: int, goal: int = GOAL) -> bool:
    return position == goal


def normalize(text) -> str:
    return str(text if text is not None else "").strip().lower()


def grade_question(qid: str, answer) -> bool:
    """第二週 draw_and_ask_question 的比對：strip + lower，命中任一同義詞即正確。"""
    q = QBANK[qid]
    return normalize(answer) in [a.lower() for a in q["answers"]]


def resolve_snake_question(cell: int, correct: bool) -> int:
    """蛇頭：答對留原格，答錯滑到蛇尾。"""
    return cell if correct else SNAKES[cell]


def resolve_ladder_question(cell: int, correct: bool) -> int:
    """梯底：答對爬到梯頂，答錯留原格。"""
    return LADDERS[cell] if correct else cell


def public_question(qid: str) -> dict:
    """送到瀏覽器的題面：不含答案與解析。"""
    q = QBANK[qid]
    return {"id": q["id"], "topic": q["topic"], "q": q["q"], "difficulty": q["difficulty"],
            "difficulty_text": DIFF_TEXT[q["difficulty"]] + "（暫補）"}


TENTATIVE = [
    {"item": "程式版本", "source": "第一週 main.py（已解壓）與第二週 main.py（7z，用 Windows 內建 tar 解出）",
     "adopt": "以第二週 main.py 為準：它是較新版本，且第二週報告逐條說明了改動原因"},
    {"item": "終點：剛好或可超過", "source": "期中報告 p5「最先抵達終點者獲勝(第100格)」未說明；第一週 main.py 超過直接停在 100；學習單與第二週 main.py：需剛好、超過往回反彈",
     "adopt": "需剛好抵達 100；超過就反彈多出的步數（例：97 擲 6 → 100 → 退回 97）"},
    {"item": "反彈後落在蛇頭／梯底", "source": "第二週報告 p4：讓反彈後的格子仍可能觸發特殊事件；第二週 main.py 依落點呼叫 handle_special_tile",
     "adopt": "反彈落點若是蛇頭或梯底，照樣抽題"},
    {"item": "梯子 28 的梯頂", "source": "第一週 main.py：28→84；第二週 main.py 與第二週報告：28→54（縮短跨度）",
     "adopt": "28→54"},
    {"item": "題庫抽完", "source": "第一週：抽完把整副放回後 random.choice；第二週：放回並 random.shuffle，再從牌堆 pop",
     "adopt": "開局洗牌依序抽；20 題抽完把整副放回重洗，同一輪不重複"},
    {"item": "蛇梯落點連鎖", "source": "來源程式每回合只呼叫一次 handle_special_tile，不再檢查蛇尾／梯頂；本地圖的蛇尾、梯頂也沒有落在其他蛇頭或梯底",
     "adopt": "每回合最多一題、只結算一次，不連鎖"},
    {"item": "何時答題", "source": "期中報告 p5、兩版 main.py 皆只在蛇頭與梯底抽卡",
     "adopt": "只在蛇頭、梯底出題；普通格與終點不出題；不採「每次答對才擲骰」"},
    {"item": "抵達 100 的優先權", "source": "main.py play_turn：if not check_winner(new_pos) 才處理特殊格",
     "adopt": "剛好到 100 立即獲勝，不出題（100 本來也不是蛇頭或梯底）"},
    {"item": "作答方式", "source": "main.py 用 input() 自由輸入，strip().lower() 後比對同義詞串列",
     "adopt": "網頁輸入框自由作答，比對規則相同；判分只在 Flask。空白送出或按「放棄作答」視同答錯（與原程式空字串比對結果一致）"},
    {"item": "答題時限", "source": "來源沒有時限",
     "adopt": "不設時限"},
    {"item": "答對統計", "source": "第二週 main.py correct_count，答對 +1（蛇頭、梯底都算）",
     "adopt": "照做，並在 HUD 與結算顯示；另記答錯數（純顯示用）"},
    {"item": "電腦對手", "source": "來源沒有電腦玩家；第二週 simulate_game(win_rate=0.5) 以機率決定答對",
     "adopt": "新增：席位可設電腦，答對率可調（預設 50%），由伺服器擲機率判定；至少 1 位真人"},
    {"item": "題目難度與解析", "source": "來源題庫只有題目、答案（主題寫在題目開頭【】內）",
     "adopt": "題目與答案逐字照抄；難度與解析為本版暫補，畫面上標「暫補」"},
    {"item": "平手／回合上限", "source": "來源依座位輪流，第一位剛好到 100 者立即結束；沒有回合上限",
     "adopt": "不會平手；不設回合上限。結算排名：勝者第 1，其餘依位置、再依答對數"},
]


class Game:
    def __init__(self, players, seed=None, dice=None, deck=None, cpu_results=None):
        if not isinstance(players, list) or not (MIN_PLAYERS <= len(players) <= MAX_PLAYERS):
            raise RuleError("bad_players", f"人數必須在 {MIN_PLAYERS} 到 {MAX_PLAYERS} 人之間")
        if not any(not p.get("ai") for p in players):
            raise RuleError("no_human", "至少要有 1 位真人玩家")
        self.rng = random.Random(seed)
        self.dice = list(dice) if dice else []
        for d in self.dice:
            if not isinstance(d, int) or not 1 <= d <= 6:
                raise RuleError("bad_dice", "測試骰序只能是 1～6 的整數")
        self.cpu_results = [bool(x) for x in (cpu_results or [])]
        self.fixed_deck = list(deck) if deck else []
        for q in self.fixed_deck:
            if q not in QBANK:
                raise RuleError("bad_deck", f"沒有這題：{q}")
        self.players = []
        used = set()
        for i, p in enumerate(players):
            name = str(p.get("name") or "").strip()[:8]
            if not name or name in used:      # 第二週 setup_players：空白或重複名稱 → 玩家i
                name = f"玩家{i + 1}"
            used.add(name)
            acc = p.get("accuracy", CPU_DEFAULT_ACCURACY)
            try:
                acc = max(0, min(100, int(acc)))
            except (TypeError, ValueError):
                acc = CPU_DEFAULT_ACCURACY
            look = PLAYER_LOOK[i]
            self.players.append({"seat": i, "name": name, "ai": bool(p.get("ai")), "accuracy": acc if p.get("ai") else None,
                                 "pos": 0, "correct_count": 0, "wrong_count": 0, **look})
        self.master = [q["id"] for q in QUESTIONS]
        self.draw_pile = list(self.master)
        self.rng.shuffle(self.draw_pile)        # 第二週 main：draw_pile = master.copy(); shuffle
        self.reshuffles = 0
        self.current = 0
        self.round = 1
        self.turns = 0
        self.version = 0
        self.phase = "roll"                    # roll → (question) → roll … → over
        self.pending = None                    # 目前待答事件
        self.last_roll = None
        self.last_answer = None
        self.winner = None
        self.log = ["開局：所有人在第 0 格（起點外）"]

    # ---------- 隨機來源 ----------
    def _roll(self) -> int:
        return self.dice.pop(0) if self.dice else self.rng.randint(1, 6)

    def _draw(self) -> tuple[str, bool]:
        refilled = False
        if not self.draw_pile:                 # 第二週：抽完 → 放回整副並洗牌
            self.draw_pile = list(self.master)
            self.rng.shuffle(self.draw_pile)
            self.reshuffles += 1
            refilled = True
        if self.fixed_deck:
            qid = self.fixed_deck.pop(0)
            if qid in self.draw_pile:
                self.draw_pile.remove(qid)
            return qid, refilled
        return self.draw_pile.pop(), refilled

    # ---------- 動作 ----------
    def _check_actor(self, seat, phase):
        if self.phase == "over":
            raise RuleError("game_over", "遊戲已結束")
        if self.phase != phase:
            raise RuleError("wrong_phase", "現在要先回答題目" if self.phase == "question" else "現在不是答題階段")
        if seat != self.current:
            raise RuleError("not_your_turn", f"現在輪到 {self.players[self.current]['name']}")

    def roll(self, seat: int) -> list[dict]:
        self._check_actor(seat, "roll")
        p = self.players[seat]
        value = self._roll()
        start = p["pos"]
        to, path = move_player(start, value)
        bounced = start + value > GOAL
        p["pos"] = to
        self.turns += 1
        self.last_roll = {"seat": seat, "value": value}
        self.last_answer = None
        events = [{"type": "roll", "seat": seat, "value": value},
                  {"type": "move", "seat": seat, "from": start, "to": to, "value": value, "path": path, "bounced": bounced}]
        msg = f"{p['name']} 擲 {value}：{start} → {to}" + ("（超過 100 反彈）" if bounced else "")
        kind = classify_cell(to)
        if kind == "goal":
            self.phase, self.winner, self.pending = "over", seat, None
            events.append({"type": "win", "seat": seat, "cell": to})
            self.log.append(msg + "，剛好抵達 100，獲勝！")
        elif kind in ("snake", "ladder"):
            qid, refilled = self._draw()
            target = SNAKES[to] if kind == "snake" else LADDERS[to]
            self.pending = {"seat": seat, "kind": kind, "cell": to, "target": target, "question_id": qid,
                            "number": self.turns}
            self.phase = "question"
            ev = {"type": "question", "seat": seat, "kind": kind, "cell": to, "target": target,
                  "question": public_question(qid), "refilled": refilled}
            events.append(ev)
            self.log.append(msg + (f"，踩到蛇頭（蛇尾 {target}），抽題" if kind == "snake" else f"，來到梯底（梯頂 {target}），抽題")
                            + ("（題庫抽完，已重洗）" if refilled else ""))
        else:
            self.log.append(msg + "，普通格")
            self._next_turn()
        self.version += 1
        return events

    def answer(self, seat: int, question_id: str, text=None) -> list[dict]:
        self._check_actor(seat, "question")
        pd = self.pending
        if question_id != pd["question_id"]:
            raise RuleError("wrong_question", "這不是目前待答的題目")
        p = self.players[seat]
        if p["ai"]:
            correct = self.cpu_results.pop(0) if self.cpu_results else (self.rng.random() * 100 < p["accuracy"])
            given = QBANK[question_id]["answers"][0] if correct else "（電腦沒答出來）"
        else:
            given = str(text if text is not None else "")[:60]
            correct = grade_question(question_id, given)
        cell, kind = pd["cell"], pd["kind"]
        if kind == "snake":
            to = resolve_snake_question(cell, correct)
            outcome = "snake_guard" if correct else "snake_slide"
        else:
            to = resolve_ladder_question(cell, correct)
            outcome = "ladder_climb" if correct else "ladder_stay"
        if correct:
            p["correct_count"] += 1
        else:
            p["wrong_count"] += 1
        p["pos"] = to
        q = QBANK[question_id]
        reveal = {"type": "verdict", "seat": seat, "question_id": question_id, "correct": correct, "given": given,
                  "answers": q["answers"], "explanation": q["explanation"], "kind": kind}
        res = {"type": outcome, "seat": seat, "from": cell, "to": to, "kind": kind}
        self.last_answer = {"seat": seat, "correct": correct, "question_id": question_id, "outcome": outcome,
                            "from": cell, "to": to, "answers": q["answers"], "explanation": q["explanation"], "given": given}
        text_map = {"snake_guard": f"答對，擊退蛇，留在 {cell}", "snake_slide": f"答錯，滑到蛇尾 {to}",
                    "ladder_climb": f"答對，爬上梯頂 {to}", "ladder_stay": f"答錯，留在梯底 {cell}"}
        self.log.append(f"{p['name']} {text_map[outcome]}")
        self.pending = None
        self.phase = "roll"
        self._next_turn()
        self.version += 1
        return [reveal, res]

    def _next_turn(self):
        self.current = (self.current + 1) % len(self.players)
        if self.current == 0:
            self.round += 1

    # ---------- 輸出 ----------
    def ranking(self):
        order = sorted(range(len(self.players)), key=lambda i: (i != self.winner, -self.players[i]["pos"],
                                                                  -self.players[i]["correct_count"], i))
        return order

    def to_dict(self) -> dict:
        pend = None
        if self.pending:
            pd = self.pending
            pend = {"seat": pd["seat"], "kind": pd["kind"], "cell": pd["cell"], "target": pd["target"],
                    "question": public_question(pd["question_id"])}
        return {
            "version": self.version, "phase": self.phase, "current": self.current, "round": self.round,
            "turns": self.turns, "players": [dict(p) for p in self.players], "pending": pend,
            "last_roll": self.last_roll, "last_answer": self.last_answer, "winner": self.winner,
            "ranking": self.ranking() if self.phase == "over" else None,
            "deck_left": len(self.draw_pile), "deck_total": len(self.master), "reshuffles": self.reshuffles,
            "log": self.log[-14:],
        }
