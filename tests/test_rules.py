"""問答蛇梯 規則與 API 測試。所有隨機都以 seed、固定骰序、固定題序或固定電腦結果鎖定。"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ["SNAKEQ_TEST"] = "1"

import rules  # noqa: E402
import app as server  # noqa: E402

HUMANS = [{"name": "甲"}, {"name": "乙"}]


def game(dice, deck=None, players=HUMANS, cpu=None, seed=1):
    return rules.Game(players, seed=seed, dice=dice, deck=deck, cpu_results=cpu)


def ans(qid):
    return rules.QBANK[qid]["answers"][0]


class PureFunctions(unittest.TestCase):
    def test_board_matches_week2_source(self):
        self.assertEqual(rules.LADDERS[28], 54)
        self.assertEqual(len(rules.SNAKES), 10)
        self.assertEqual(len(rules.LADDERS), 8)
        self.assertTrue(rules.validate_board())

    def test_no_chain_possible_on_source_map(self):
        ends = set(rules.SNAKES.values()) | set(rules.LADDERS.values())
        self.assertTrue(ends.isdisjoint(set(rules.SNAKES) | set(rules.LADDERS)))

    def test_classify_cell(self):
        self.assertEqual(rules.classify_cell(16), "snake")
        self.assertEqual(rules.classify_cell(4), "ladder")
        self.assertEqual(rules.classify_cell(5), "normal")
        self.assertEqual(rules.classify_cell(100), "goal")
        self.assertEqual(rules.classify_cell(6), "normal")    # 蛇尾是普通格
        self.assertEqual(rules.classify_cell(14), "normal")   # 梯頂是普通格

    def test_move_bounce(self):
        self.assertEqual(rules.move_player(97, 3)[0], 100)
        to, path = rules.move_player(97, 6)
        self.assertEqual(to, 97)
        self.assertEqual(path, [98, 99, 100, 99, 98, 97])
        self.assertEqual(rules.move_player(99, 6)[0], 95)
        self.assertEqual(rules.move_player(97, 6, bounce_back=False)[0], 100)

    def test_grade_synonym_case_space(self):
        self.assertTrue(rules.grade_question("Q01", "盲文"))
        self.assertTrue(rules.grade_question("Q01", "  點字 "))
        self.assertTrue(rules.grade_question("Q08", "wEdNeSdAy"))
        self.assertTrue(rules.grade_question("Q10", "ai"))
        self.assertFalse(rules.grade_question("Q01", "點 字"))
        self.assertFalse(rules.grade_question("Q01", ""))
        self.assertFalse(rules.grade_question("Q01", None))

    def test_resolve(self):
        self.assertEqual(rules.resolve_snake_question(47, True), 47)
        self.assertEqual(rules.resolve_snake_question(47, False), 26)
        self.assertEqual(rules.resolve_ladder_question(28, True), 54)
        self.assertEqual(rules.resolve_ladder_question(28, False), 28)

    def test_question_bank_copied(self):
        self.assertEqual(len(rules.QUESTIONS), 20)
        self.assertEqual(rules.QBANK["Q05"]["answers"], ["12月3日", "十二月三日"])
        for q in rules.QUESTIONS:
            self.assertTrue(q["q"].startswith("【" + q["topic"] + "】"))


class GameFlow(unittest.TestCase):
    def test_initial_state(self):
        g = game([])
        st = g.to_dict()
        self.assertEqual([p["pos"] for p in st["players"]], [0, 0])
        self.assertEqual((st["phase"], st["current"], st["version"]), ("roll", 0, 0))
        self.assertEqual(st["deck_left"], 20)

    def test_player_count_and_human(self):
        with self.assertRaises(rules.RuleError):
            rules.Game([{"name": "a"}])
        with self.assertRaises(rules.RuleError):
            rules.Game([{}] * 5)
        with self.assertRaises(rules.RuleError):
            rules.Game([{"ai": True}, {"ai": True}])

    def test_blank_and_duplicate_names(self):
        g = rules.Game([{"name": ""}, {"name": "甲"}, {"name": "甲"}], seed=1)
        self.assertEqual([p["name"] for p in g.players], ["玩家1", "甲", "玩家3"])

    def test_normal_cell_no_question(self):
        g = game([5])
        ev = g.roll(0)
        self.assertEqual([e["type"] for e in ev], ["roll", "move"])
        self.assertEqual(g.phase, "roll")
        self.assertIsNone(g.pending)
        self.assertEqual(g.current, 1)
        self.assertEqual(g.players[0]["pos"], 5)

    def test_snake_correct_stays(self):
        g = game([6, 1, 6, 1, 4], deck=["Q02", "Q03"])
        g.roll(0)                            # 0→6
        g.roll(1)
        g.roll(0)                            # 6→12
        g.roll(1)
        ev = g.roll(0)                       # 12→16 蛇頭
        self.assertEqual(ev[-1]["type"], "question")
        self.assertEqual(ev[-1]["kind"], "snake")
        self.assertEqual(g.phase, "question")
        res = g.answer(0, "Q02", "手語")
        self.assertTrue(res[0]["correct"])
        self.assertEqual(res[1]["type"], "snake_guard")
        self.assertEqual(g.players[0]["pos"], 16)
        self.assertEqual(g.players[0]["correct_count"], 1)

    def test_snake_wrong_slides(self):
        g = game([6, 1, 6, 1, 4], deck=["Q02"])
        for s in (0, 1, 0, 1, 0):
            g.roll(s)
        res = g.answer(0, "Q02", "不知道")
        self.assertFalse(res[0]["correct"])
        self.assertEqual(res[1]["type"], "snake_slide")
        self.assertEqual(g.players[0]["pos"], 6)
        self.assertEqual(g.players[0]["wrong_count"], 1)

    def test_ladder_correct_climbs(self):
        g = game([4], deck=["Q10"])
        ev = g.roll(0)
        self.assertEqual(ev[-1]["kind"], "ladder")
        self.assertEqual(ev[-1]["target"], 14)
        res = g.answer(0, "Q10", "AI")
        self.assertEqual(res[1]["type"], "ladder_climb")
        self.assertEqual(g.players[0]["pos"], 14)
        self.assertEqual(g.current, 1)

    def test_ladder_wrong_stays(self):
        g = game([4], deck=["Q10"])
        g.roll(0)
        res = g.answer(0, "Q10", "")
        self.assertEqual(res[1]["type"], "ladder_stay")
        self.assertEqual(g.players[0]["pos"], 4)

    def test_must_answer_before_roll(self):
        g = game([4, 3], deck=["Q01"])
        g.roll(0)
        with self.assertRaises(rules.RuleError) as c:
            g.roll(0)
        self.assertEqual(c.exception.code, "wrong_phase")
        with self.assertRaises(rules.RuleError) as c:
            g.answer(1, "Q01", "點字")
        self.assertEqual(c.exception.code, "not_your_turn")

    def test_resubmit_answer_rejected_no_double_move(self):
        g = game([4, 2], deck=["Q01"])
        g.roll(0)
        g.answer(0, "Q01", "點字")
        self.assertEqual(g.players[0]["pos"], 14)
        with self.assertRaises(rules.RuleError):
            g.answer(0, "Q01", "點字")
        self.assertEqual(g.players[0]["pos"], 14)
        self.assertEqual(g.players[0]["correct_count"], 1)

    def test_wrong_question_id_rejected(self):
        g = game([4], deck=["Q01"])
        g.roll(0)
        with self.assertRaises(rules.RuleError) as c:
            g.answer(0, "Q02", "手語")
        self.assertEqual(c.exception.code, "wrong_question")
        self.assertEqual(g.players[0]["pos"], 4)

    def test_exact_100_wins_without_question(self):
        g = game([3])
        g.players[0]["pos"] = 97
        ev = g.roll(0)
        self.assertEqual(ev[-1]["type"], "win")
        self.assertEqual((g.phase, g.winner), ("over", 0))
        self.assertIsNone(g.pending)
        with self.assertRaises(rules.RuleError) as c:
            g.roll(1)
        self.assertEqual(c.exception.code, "game_over")
        self.assertEqual(g.to_dict()["ranking"][0], 0)

    def test_overshoot_bounces(self):
        g = game([6])
        g.players[0]["pos"] = 97
        ev = g.roll(0)
        self.assertTrue(ev[1]["bounced"])
        self.assertEqual(g.players[0]["pos"], 97)
        self.assertEqual(g.phase, "roll")

    def test_bounce_onto_snake_asks(self):
        g = game([6], deck=["Q03"])
        g.players[0]["pos"] = 96          # 96+6=102 → 反彈到 98（蛇頭）
        ev = g.roll(0)
        self.assertEqual(ev[1]["to"], 98)
        self.assertEqual(ev[-1]["type"], "question")
        g.answer(0, "Q03", "x")
        self.assertEqual(g.players[0]["pos"], 78)

    def test_ladder_to_99_not_win(self):
        g = game([4], deck=["Q01"])
        g.players[0]["pos"] = 76
        g.roll(0)
        g.answer(0, "Q01", "點字")
        self.assertEqual(g.players[0]["pos"], 99)
        self.assertEqual(g.phase, "roll")
        self.assertIsNone(g.winner)

    def test_no_chain_after_ladder(self):
        g = game([1], deck=["Q01"])
        g.players[0]["pos"] = 8           # 9 → 31，31 是普通格
        g.roll(0)
        ev = g.answer(0, "Q01", "點字")
        self.assertEqual(len(ev), 2)
        self.assertEqual(g.players[0]["pos"], 31)
        self.assertEqual(g.phase, "roll")

    def test_deck_exhaust_reshuffles_without_repeat(self):
        g = game([4] * 30, seed=7)
        seen = []
        for _ in range(20):
            g.players[0]["pos"] = 0
            g.current = 0
            ev = g.roll(0)
            qid = ev[-1]["question"]["id"]
            self.assertFalse(ev[-1]["refilled"])
            seen.append(qid)
            g.answer(0, qid, "")
        self.assertEqual(sorted(seen), sorted(rules.QBANK))
        self.assertEqual(g.to_dict()["deck_left"], 0)
        g.players[0]["pos"] = 0
        g.current = 0
        ev = g.roll(0)
        self.assertTrue(ev[-1]["refilled"])
        self.assertEqual(g.reshuffles, 1)
        self.assertEqual(g.to_dict()["deck_left"], 19)

    def test_seeded_reproducible(self):
        def run(seed):
            g = rules.Game(HUMANS, seed=seed)
            out = []
            for _ in range(30):
                if g.phase == "over":
                    break
                if g.phase == "question":
                    out.append(g.answer(g.current, g.pending["question_id"], "x")[1]["to"])
                else:
                    out.append(g.roll(g.current)[1]["to"])
            return out
        self.assertEqual(run(42), run(42))

    def test_cpu_fixed_results(self):
        g = game([4, 4], deck=["Q01", "Q02"], players=[{"name": "人"}, {"name": "電腦", "ai": True, "accuracy": 0}], cpu=[True])
        g.roll(0)
        g.answer(0, "Q01", "錯")
        g.roll(1)
        res = g.answer(1, "Q02", "這段文字會被忽略")
        self.assertTrue(res[0]["correct"])
        self.assertEqual(g.players[1]["pos"], 14)

    def test_cpu_accuracy_extremes(self):
        for acc, expect in ((0, 4), (100, 14)):
            g = rules.Game([{"name": "人"}, {"ai": True, "accuracy": acc}], seed=3, dice=[1, 4], deck=["Q01"])
            g.roll(0)
            g.roll(1)
            g.answer(1, "Q01")
            self.assertEqual(g.players[1]["pos"], expect)

    def test_state_hides_answers(self):
        g = game([4], deck=["Q05"])
        g.roll(0)
        st = g.to_dict()
        q = st["pending"]["question"]
        self.assertNotIn("answers", q)
        self.assertNotIn("explanation", q)
        self.assertNotIn("12月3日", str(st))

    def test_full_game_ends(self):
        g = rules.Game([{"name": "人"}, {"ai": True, "accuracy": 70}], seed=11)
        steps = 0
        while g.phase != "over" and steps < 5000:
            if g.phase == "question":
                qid = g.pending["question_id"]
                g.answer(g.current, qid, ans(qid) if g.players[g.current]["ai"] is False else None)
            else:
                g.roll(g.current)
            steps += 1
        self.assertEqual(g.phase, "over")
        self.assertEqual(g.players[g.winner]["pos"], 100)


class Api(unittest.TestCase):
    def setUp(self):
        server.TEST_MODE = True
        self.c = server.app.test_client()

    def new(self, **kw):
        body = {"players": [{"name": "甲"}, {"name": "乙"}], "seed": 5, **kw}
        r = self.c.post("/api/new", json=body).get_json()
        self.assertTrue(r["ok"])
        return r

    def act(self, g, st, **kw):
        body = {"game_id": g["game_id"], "token": g["token"], "version": st["version"], "seat": st["current"],
                "action_id": kw.pop("aid", "a" + str(st["version"])), **kw}
        return self.c.post("/api/action", json=body)

    def test_index_and_meta(self):
        self.assertEqual(self.c.get("/").status_code, 200)
        m = self.c.get("/api/meta").get_json()
        self.assertEqual(m["goal"], 100)
        self.assertEqual(m["ladders"]["28"], 54)

    def test_resend_same_answer_no_double_move(self):
        g = self.new(dice=[4], deck=["Q01"])
        st = g["state"]
        r = self.act(g, st, type="roll").get_json()
        st = r["state"]
        self.assertEqual(st["phase"], "question")
        r1 = self.act(g, st, type="answer", question_id="Q01", answer="點字", aid="ans-1")
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.get_json()["state"]["players"][0]["pos"], 14)
        r2 = self.act(g, st, type="answer", question_id="Q01", answer="點字", aid="ans-1")
        self.assertEqual(r2.status_code, 409)
        self.assertEqual(r2.get_json()["error"], "duplicate")
        r3 = self.act(g, st, type="answer", question_id="Q01", answer="點字", aid="ans-2")
        self.assertEqual(r3.status_code, 409)
        self.assertEqual(r3.get_json()["error"], "stale")
        self.assertEqual(r3.get_json()["state"]["players"][0]["pos"], 14)
        self.assertEqual(r3.get_json()["state"]["players"][0]["correct_count"], 1)

    def test_bad_token_and_wrong_seat(self):
        g = self.new()
        st = g["state"]
        r = self.c.post("/api/action", json={"game_id": g["game_id"], "token": "x", "version": 0, "seat": 0,
                                             "action_id": "z", "type": "roll"})
        self.assertEqual(r.status_code, 403)
        r = self.act(g, dict(st, current=1), type="roll")
        self.assertEqual(r.get_json()["error"], "not_your_turn")

    def test_question_payload_has_no_answer(self):
        g = self.new(dice=[4], deck=["Q08"])
        r = self.act(g, g["state"], type="roll")
        self.assertNotIn("Wednesday", r.get_data(as_text=True))
        r2 = self.act(g, r.get_json()["state"], type="answer", question_id="Q08", answer="wednesday")
        self.assertIn("Wednesday", r2.get_data(as_text=True))

    def test_restart_resets(self):
        g = self.new(dice=[5, 5])
        self.act(g, g["state"], type="roll")
        r = self.c.post("/api/restart", json={"game_id": g["game_id"], "token": g["token"]}).get_json()
        self.assertTrue(r["ok"])
        st = r["state"]
        self.assertEqual([p["pos"] for p in st["players"]], [0, 0])
        self.assertEqual((st["version"], st["phase"], st["turns"]), (0, "roll", 0))


if __name__ == "__main__":
    unittest.main()
