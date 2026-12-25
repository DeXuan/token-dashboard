# -*- coding: utf-8 -*-
"""Unit tests for token_dash_codec (stdlib unittest)."""

import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "scripts"))

import token_dash_codec as codec  # noqa: E402


def make_data(n_models=3, rows=None):
    if rows is None:
        rows = [
            [100, 0, 10, 7, 3, 2, 0],
            [101, 1, 20, 15, 5, 10, 0],
            [102, 2, 30, 20, 10, 15, 4],
        ]
    models = ["m%d" % i for i in range(n_models)]
    sess = [
        {"w": 0, "id": "aaaa", "t": "标题", "st": rows[0][0], "r": rows[:2]},
        {"w": 1, "id": "bbbb", "t": "title 2", "st": rows[0][0], "r": rows[2:]},
    ]
    return {"genMs": 1234567890000, "gen": "2026-01-01 00:00", "ws": ["ws0", "ws1"], "models": models, "sess": sess}


class CodecTest(unittest.TestCase):
    def test_roundtrip_basic(self):
        data = make_data()
        enc = codec.encode(data)
        self.assertEqual(enc["v"], 2)
        self.assertEqual(enc["n"], 3)
        back = codec.decode(enc)
        self.assertEqual(back["gen"], data["gen"])
        self.assertEqual(back["models"], data["models"])
        self.assertEqual(back["ws"], data["ws"])
        for a, b in zip(data["sess"], back["sess"]):
            self.assertEqual(a["t"], b["t"])
            self.assertEqual(a["r"], b["r"])

    def test_cache_write_column_is_preserved(self):
        data = make_data(rows=[[1, 0, 10, 7, 3, 2, 9], [2, 1, 20, 15, 5, 10, 0], [3, 2, 30, 20, 10, 15, 7]])
        enc = codec.encode(data)
        self.assertIn("c6", enc["p"])
        back = codec.decode(enc)
        self.assertEqual(back["sess"][0]["r"][0][6], 9)
        self.assertEqual(back["sess"][1]["r"][0][6], 7)

    def test_col2_exception_is_preserved(self):
        # total != input + output for the middle row
        data = make_data(rows=[[1, 0, 10, 7, 3, 2, 0], [2, 1, 99, 15, 5, 10, 0], [3, 2, 30, 20, 10, 15, 0]])
        enc = codec.encode(data)
        self.assertEqual(codec.decode(enc)["sess"][0]["r"][1][2], 99)

    def test_more_than_128_models_uses_varint_index(self):
        rows = [[1, 0, 10, 7, 3, 2, 0], [2, 127, 20, 15, 5, 10, 0], [3, 128, 30, 20, 10, 15, 0]]
        data = make_data(n_models=130, rows=rows)
        enc = codec.encode(data)
        self.assertEqual(enc["c1m"], "v")
        back = codec.decode(enc)
        self.assertEqual([r[1] for r in back["sess"][0]["r"]], [0, 127])
        self.assertEqual(back["sess"][1]["r"][0][1], 128)

    def test_empty_data_raises(self):
        with self.assertRaises(ValueError):
            codec.encode({"sess": []})

    def test_js_wrapper_escapes_closing_script(self):
        js = codec.to_js({"x": "</script><b>"})
        self.assertNotIn("</script>", js)
        self.assertTrue(js.startswith("window.D="))
        self.assertTrue(js.endswith(";"))


if __name__ == "__main__":
    unittest.main()
