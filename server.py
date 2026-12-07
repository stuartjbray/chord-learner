"""Chord Learner - local web server.

Serves the static web app and a small JSON API backed by a local SQLite
database (progress.db) so progress persists between sessions.

Run:  python server.py            (opens http://127.0.0.1:8000)
      python server.py --port 9000 --no-browser
"""

import argparse
import json
import os
import sqlite3
import threading
import time
import webbrowser
from datetime import date, timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
DB_PATH = Path(os.environ.get("CHORD_DB", ROOT / "progress.db"))

RECENT_WINDOW = 20  # attempts used for mastery / struggling calculations
FORMATS = {"keys", "notes", "name"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS attempts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    ts            REAL    NOT NULL,
    group_id      TEXT    NOT NULL,
    chord_id      TEXT    NOT NULL,
    transposed    INTEGER NOT NULL,
    key_name      TEXT,
    shown_chord   TEXT,
    prompt_format TEXT    NOT NULL,
    answer_format TEXT    NOT NULL,
    correct       INTEGER NOT NULL,
    chosen        TEXT,
    response_ms   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_attempts_group ON attempts (group_id, transposed, id);

CREATE TABLE IF NOT EXISTS sessions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    started    REAL    NOT NULL,
    ended      REAL    NOT NULL,
    group_id   TEXT    NOT NULL,
    transposed INTEGER NOT NULL,
    score      INTEGER NOT NULL,
    total      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""

DEFAULT_SETTINGS = {
    "transpose": False,
    "formats": ["keys", "notes", "name"],
    "hideMastered": False,
    "sound": True,
    "sessionLength": 10,
    "learnSpeed": 1.5,      # seconds between reveals in learning mode
    "learnGroup": None,     # last group used in learning mode
    "learnFirst": "random", # which format learning mode shows first
}

_db_lock = threading.Lock()


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with connect() as conn:
        conn.executescript(SCHEMA)


# --------------------------------------------------------------------------
# Queries
# --------------------------------------------------------------------------

def get_settings(conn):
    settings = dict(DEFAULT_SETTINGS)
    for row in conn.execute("SELECT key, value FROM settings"):
        try:
            settings[row["key"]] = json.loads(row["value"])
        except json.JSONDecodeError:
            pass
    return settings


def day_streak(conn):
    days = {
        date.fromisoformat(r[0])
        for r in conn.execute(
            "SELECT DISTINCT date(ts, 'unixepoch', 'localtime') FROM attempts"
        )
    }
    if not days:
        return 0
    today = date.today()
    cursor = today if today in days else today - timedelta(days=1)
    streak = 0
    while cursor in days:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def get_progress(conn):
    groups = {}
    for r in conn.execute(
        """SELECT group_id, transposed, COUNT(*) AS attempts, SUM(correct) AS correct,
                  MAX(ts) AS last_ts
           FROM attempts GROUP BY group_id, transposed"""
    ):
        g = groups.setdefault(r["group_id"], {})
        g[str(r["transposed"])] = {
            "attempts": r["attempts"],
            "correct": r["correct"] or 0,
            "lastTs": r["last_ts"],
            "recent": [],
        }

    # Most recent N results per group/mode, oldest first.
    for r in conn.execute(
        """SELECT group_id, transposed, correct FROM (
               SELECT group_id, transposed, correct, id,
                      ROW_NUMBER() OVER (PARTITION BY group_id, transposed ORDER BY id DESC) AS rn
               FROM attempts)
           WHERE rn <= ? ORDER BY id ASC""",
        (RECENT_WINDOW,),
    ):
        groups[r["group_id"]][str(r["transposed"])]["recent"].append(r["correct"])

    chords = {}
    for r in conn.execute(
        """SELECT group_id, transposed, chord_id, COUNT(*) AS a, SUM(correct) AS c
           FROM attempts GROUP BY group_id, transposed, chord_id"""
    ):
        chords.setdefault(r["group_id"], {}).setdefault(str(r["transposed"]), {})[
            r["chord_id"]
        ] = {"attempts": r["a"], "correct": r["c"] or 0}

    formats = [
        {
            "prompt": r["prompt_format"],
            "answer": r["answer_format"],
            "attempts": r["a"],
            "correct": r["c"] or 0,
        }
        for r in conn.execute(
            """SELECT prompt_format, answer_format, COUNT(*) AS a, SUM(correct) AS c
               FROM attempts GROUP BY prompt_format, answer_format"""
        )
    ]

    t = conn.execute("SELECT COUNT(*), COALESCE(SUM(correct), 0) FROM attempts").fetchone()
    sessions = conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]

    return {
        "groups": groups,
        "chords": chords,
        "formats": formats,
        "totals": {
            "attempts": t[0],
            "correct": t[1],
            "sessions": sessions,
            "streak": day_streak(conn),
        },
        "recentWindow": RECENT_WINDOW,
        "settings": get_settings(conn),
    }


# --------------------------------------------------------------------------
# Validation helpers
# --------------------------------------------------------------------------

class BadRequest(Exception):
    pass


def req_str(body, key, max_len=64, optional=False):
    v = body.get(key)
    if v is None and optional:
        return None
    if not isinstance(v, str) or not v or len(v) > max_len:
        raise BadRequest(f"'{key}' must be a non-empty string")
    return v


def req_format(body, key):
    v = req_str(body, key)
    if v not in FORMATS:
        raise BadRequest(f"'{key}' must be one of {sorted(FORMATS)}")
    return v


# --------------------------------------------------------------------------
# HTTP handler
# --------------------------------------------------------------------------

class Handler(SimpleHTTPRequestHandler):
    # Windows registries sometimes map .js to text/plain, which breaks ES modules.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".html": "text/html",
        ".svg": "image/svg+xml",
        ".json": "application/json",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STATIC), **kwargs)

    def log_message(self, fmt, *args):  # keep the console quiet
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    # -- plumbing ----------------------------------------------------------

    def send_json(self, obj, status=200):
        data = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > 64 * 1024:
            raise BadRequest("body too large")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw or b"{}")
        except json.JSONDecodeError:
            raise BadRequest("invalid JSON")
        if not isinstance(body, dict):
            raise BadRequest("body must be a JSON object")
        return body

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            return self.handle_api("GET", path)
        return super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            return self.handle_api("POST", path)
        self.send_error(404)

    def handle_api(self, method, path):
        route = {
            ("GET", "/api/progress"): self.api_progress,
            ("POST", "/api/attempt"): self.api_attempt,
            ("POST", "/api/session"): self.api_session,
            ("POST", "/api/settings"): self.api_settings,
            ("POST", "/api/reset"): self.api_reset,
        }.get((method, path))
        if route is None:
            return self.send_json({"error": "not found"}, 404)
        try:
            body = self.read_json() if method == "POST" else {}
            with _db_lock, connect() as conn:
                result = route(conn, body)
            self.send_json(result)
        except BadRequest as e:
            self.send_json({"error": str(e)}, 400)
        except Exception as e:  # pragma: no cover - surfaced to the client
            self.send_json({"error": f"server error: {e}"}, 500)

    # -- endpoints ---------------------------------------------------------

    def api_progress(self, conn, body):
        return get_progress(conn)

    def api_attempt(self, conn, body):
        correct = body.get("correct")
        if not isinstance(correct, bool):
            raise BadRequest("'correct' must be a boolean")
        ms = body.get("responseMs")
        if ms is not None and not isinstance(ms, (int, float)):
            raise BadRequest("'responseMs' must be a number")
        conn.execute(
            """INSERT INTO attempts (ts, group_id, chord_id, transposed, key_name, shown_chord,
                                     prompt_format, answer_format, correct, chosen, response_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                time.time(),
                req_str(body, "groupId"),
                req_str(body, "chordId"),
                1 if body.get("transposed") else 0,
                req_str(body, "keyName", optional=True),
                req_str(body, "shownChord", optional=True),
                req_format(body, "promptFormat"),
                req_format(body, "answerFormat"),
                1 if correct else 0,
                req_str(body, "chosen", 200, optional=True),
                int(ms) if ms is not None else None,
            ),
        )
        return {"ok": True}

    def api_session(self, conn, body):
        score, total, started = body.get("score"), body.get("total"), body.get("started")
        if not all(isinstance(v, (int, float)) for v in (score, total, started)):
            raise BadRequest("'score', 'total' and 'started' must be numbers")
        conn.execute(
            """INSERT INTO sessions (started, ended, group_id, transposed, score, total)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (
                started / 1000.0,
                time.time(),
                req_str(body, "groupId"),
                1 if body.get("transposed") else 0,
                int(score),
                int(total),
            ),
        )
        return {"ok": True}

    def api_settings(self, conn, body):
        for key, value in body.items():
            if key not in DEFAULT_SETTINGS:
                raise BadRequest(f"unknown setting '{key}'")
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, json.dumps(value)),
            )
        return {"settings": get_settings(conn)}

    def api_reset(self, conn, body):
        group_id = body.get("groupId")
        if group_id is None:
            conn.execute("DELETE FROM attempts")
            conn.execute("DELETE FROM sessions")
        else:
            gid = req_str(body, "groupId")
            conn.execute("DELETE FROM attempts WHERE group_id = ?", (gid,))
            conn.execute("DELETE FROM sessions WHERE group_id = ?", (gid,))
        return {"ok": True}


class Server(ThreadingHTTPServer):
    # On Windows, SO_REUSEADDR lets a second copy bind the same port and silently
    # share requests with the first. Refuse that so a duplicate start fails clearly.
    allow_reuse_address = os.name != "nt"
    daemon_threads = True


def main():
    parser = argparse.ArgumentParser(description="Chord Learner local server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    init_db()
    url = f"http://{args.host}:{args.port}/"
    try:
        server = Server((args.host, args.port), Handler)
    except OSError:
        print(f"Port {args.port} is already in use. Chord Learner may already be running at {url}")
        print("Close the other copy, or choose another port with --port.")
        return
    print(f"Chord Learner running at {url}", flush=True)
    print(f"Progress database: {DB_PATH}")
    print("Press Ctrl+C to stop.")
    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
