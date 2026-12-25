# -*- coding: utf-8 -*-
"""Integration tests: fixture logs -> generator -> compressed payload -> HTML."""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SCRIPTS = os.path.join(ROOT, "scripts")
sys.path.insert(0, SCRIPTS)

import token_dash_codec as codec  # noqa: E402
import make_fixture  # noqa: E402


def run_gen(projects, out, *extra):
    cmd = [sys.executable, os.path.join(SCRIPTS, "gen_dashboard.py"), "--projects", projects, "--out", out, *extra]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise AssertionError("generator failed: %s\n%s" % (r.stdout, r.stderr))
    return r


def load_payload(path):
    s = open(path, encoding="utf-8").read()
    m = re.search(r"window\.D\s*=\s*(\{.*\})\s*;?\s*$", s, re.S)
    assert m, "window.D not found"
    return json.loads(m.group(1))


class GeneratorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="td-test-")
        cls.fixture = os.path.join(cls.tmp, "fixture")
        # make_fixture reads sys.argv; call its main with a temporary override
        old = sys.argv
        sys.argv = ["make_fixture.py", cls.fixture]
        try:
            cls.projects = make_fixture.main()
        finally:
            sys.argv = old
        cls.out = os.path.join(cls.tmp, "out", "token-dashboard.html")
        run_gen(cls.projects, cls.out)
        cls.html = open(cls.out, encoding="utf-8").read()
        cls.data_path = os.path.join(os.path.dirname(cls.out), "token-data.js")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_compressed_payload_decodes_to_expected_rows(self):
        obj = load_payload(self.data_path)
        self.assertEqual(obj["v"], 2)
        self.assertEqual(obj["enc"], "col-delta-varint-b64")
        data = codec.decode(obj)
        self.assertEqual(len(data["sess"]), 3)
        self.assertEqual(sum(len(s["r"]) for s in data["sess"]), 12)
        # 5 rows in sess-a + 3 subagent rows; sess-b 2; sess-c 2
        counts = sorted(len(s["r"]) for s in data["sess"])
        self.assertEqual(counts, [2, 2, 8])

    def test_models_and_merge(self):
        data = codec.decode(load_payload(self.data_path))
        self.assertIn("glm-5.2", data["models"])
        self.assertNotIn("glm-5.2-x", data["models"])
        self.assertIn("claude-opus-4-8", data["models"])
        self.assertEqual(len(data["models"]), 5)

    def test_titles_extracted_from_user_query(self):
        data = codec.decode(load_payload(self.data_path))
        titles = [s["t"] for s in data["sess"]]
        self.assertIn("帮我检查构建并修复失败的单测", titles)
        self.assertIn("整理周报", titles)
        self.assertIn("写一个响应式落地页", titles)
        self.assertFalse(any("system-reminder" in t for t in titles))

    def test_cache_write_and_totals_survive(self):
        data = codec.decode(load_payload(self.data_path))
        rows = [r for s in data["sess"] for r in s["r"]]
        self.assertTrue(any(r[6] == 5000 for r in rows))
        claude = [r for r in rows if r[6] == 5000][0]
        self.assertEqual(claude[3:6], [30000, 4000, 10000])

    def test_html_contains_new_shell_and_cache_busted_data_tag(self):
        self.assertIn('class="macos-window"', self.html)
        self.assertIn("id=\"themeBtn\"", self.html)
        self.assertIn("data/token-data.js?v=", self.html)
        self.assertNotIn("__GEN_MS__", self.html)
        self.assertNotIn("TEMPLATE = r'''", self.html)
        self.assertIn("token-dash decoder v2", self.html)
        self.assertIn('id="costCard"', self.html)
        self.assertIn('id="insights"', self.html)
        self.assertIn('id="cmdModal"', self.html)
        self.assertIn('TD_FAMILY', self.html)
        self.assertIn('TD_DENSITY', self.html)
        self.assertIn('TDX_PRINT', self.html)
        self.assertIn('tdx-pr-title', self.html)
        self.assertLess(len(self.html), 300_000)

    def test_standalone_inlines_data(self):
        out2 = os.path.join(self.tmp, "standalone", "token-dashboard.html")
        run_gen(self.projects, out2, "--standalone")
        html = open(out2, encoding="utf-8").read()
        self.assertIn("window.D=", html)
        self.assertNotIn('src="data/token-data.js', html)
        self.assertNotIn("__GEN_MS__", html)

    def test_no_compress_falls_back_to_plain_json(self):
        out3 = os.path.join(self.tmp, "plain", "token-dashboard.html")
        run_gen(self.projects, out3, "--no-compress")
        obj = load_payload(os.path.join(os.path.dirname(out3), "token-data.js"))
        self.assertNotIn("v", obj)
        self.assertIn("sess", obj)
        self.assertEqual(len(obj["sess"]), 3)


if __name__ == "__main__":
    unittest.main()
