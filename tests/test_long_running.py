"""Isolated regression checks; never open the installation's database."""
import concurrent.futures
import pathlib
import tempfile
import threading
import time
import types
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[1]


class LongRunningTests(unittest.TestCase):
    def test_large_history(self):
        module = types.ModuleType("moonfox_test")
        module.__file__ = str(ROOT / "moonfox_server.py")
        source = pathlib.Path(module.__file__).read_text(encoding="utf-8-sig")
        # Load the definitions without instantiating the production Store/Monitor.
        exec(compile(source.split("\nSTORE = Store(DB_PATH)")[0], module.__file__, "exec"), module.__dict__)
        with tempfile.TemporaryDirectory() as directory:
            module.DATA_DIR = pathlib.Path(directory)
            module.JSON_PATH = module.DATA_DIR / "missing.json"
            listener = module.start_logging()
            handler = listener.handlers[0]
            original_emit = handler.emit
            entered, release = threading.Event(), threading.Event()

            def blocked_emit(record):
                entered.set()
                release.wait(5)
                original_emit(record)

            handler.emit = blocked_emit
            try:
                module.log("Log regression test")
                self.assertTrue(entered.wait(2))
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                    # A blocked log sink and a full queue must not block callers.
                    pool.submit(lambda: [module.log("queued") for _ in range(2200)]).result(timeout=2)
                self.assertLessEqual(listener.queue.qsize(), 2000)
            finally:
                release.set()
                listener.queue.join()
                listener.stop()
                handler.close()
            self.assertIn("Log regression test", (module.DATA_DIR / "moonfox.log").read_text(encoding="utf-8"))
            store = module.Store(module.DATA_DIR / "test.db")
            now = int(time.time() * 1000)
            with store.session() as db:
                db.execute("""
                    WITH RECURSIVE n(x) AS (
                        SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<300000
                    ) INSERT INTO history
                    (ts_ms,ts,time,kind,object_id,name,value,ok,code,status,data)
                    SELECT ?-x*1000,'','',CASE WHEN x%2=0 THEN 'site' ELSE 'router' END,
                           'object','test',x%1000,1,200,'OK','{}' FROM n
                """, (now,))
                plan = list(db.execute("EXPLAIN QUERY PLAN SELECT data FROM history ORDER BY ts_ms DESC,id DESC LIMIT 500"))
                self.assertTrue(any("idx_history_ts_id" in row[3] for row in plan))
                self.assertFalse(any("TEMP B-TREE" in row[3] for row in plan))

            def read(_):
                state = store.state_payload()
                self.assertEqual(state["historyTotal"], 300000)
                self.assertEqual(len(state["history"]), 500)
                result = store.history_query("site", 10080, max_points=1200)
                self.assertLessEqual(result["returned"], 1200)
                self.assertTrue(result["compacted"])

            rows = module.report(store,168)
            self.assertEqual(sum(r["checks"] for r in rows),300000)
            self.assertEqual(sum(r["successes"] for r in rows),300000)
            started = time.perf_counter()
            with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
                list(pool.map(read, range(16)))
            print(f"16 concurrent state/history reads, 300000 rows: {time.perf_counter()-started:.2f}s")
            with store.session() as db:
                self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0], "ok")
                store.prune_history(db, {"historyRetentionMode": "records", "historyMaxRecords": 1000})
                self.assertEqual(db.execute("SELECT COUNT(*) FROM history").fetchone()[0], 1000)
                self.assertEqual(db.execute("SELECT MAX(ts_ms) FROM history").fetchone()[0], now-1000)


if __name__ == "__main__":
    unittest.main()
