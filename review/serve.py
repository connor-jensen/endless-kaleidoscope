#!/usr/bin/env python3
"""Serves the review page:  python3 review/serve.py [port]   and then open http://127.0.0.1:8174/review.html

Like ../serve.py, and it also keeps the ratings, in review/ratings.json: one record for each thing rated, with all there is
to know about it. Only pages from this server may write to it.
"""
import json
import os
import subprocess
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True
from serve import Handler  # noqa: E402

RATINGS = ROOT / 'review' / 'ratings.json'
LIMIT = 5_000_000
lock = threading.Lock()


def build():
    """The commit that last changed the picture, with a + if there are changes since."""
    def git(*words):
        return subprocess.run(['git', *words], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    return (git('log', '-1', '--format=%h', '--', 'src') or 'unknown') + ('+' if git('status', '--porcelain', '--', 'src') else '')


def read():
    return json.loads(RATINGS.read_text()) if RATINGS.exists() else {}


class Review(Handler):
    def answer(self, status, value):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != '/ratings':
            return super().do_GET()
        with lock:
            self.answer(200, {'build': build(), 'ratings': read()})

    def do_POST(self):
        host = self.headers.get('Host', '')
        ours = host.split(':')[0] in ('127.0.0.1', 'localhost') and self.headers.get('Origin') == f'http://{host}'
        size = int(self.headers.get('Content-Length') or 0)
        if self.path != '/ratings' or not ours or size > LIMIT:
            return self.answer(403, {'error': 'refused'})
        try:
            changes = json.loads(self.rfile.read(size))
            assert isinstance(changes, dict) and all(v is None or isinstance(v, dict) for v in changes.values())
        except (ValueError, AssertionError):
            return self.answer(400, {'error': 'not ratings'})
        with lock:
            ratings = read()
            for key, record in changes.items():
                if record is None:
                    ratings.pop(key, None)
                else:
                    ratings[key] = record
            fresh = RATINGS.with_suffix('.new')              # written beside it and moved over, so that it is never half there
            fresh.write_text(json.dumps(ratings, indent=1, ensure_ascii=False))
            os.replace(fresh, RATINGS)
        self.answer(200, {'kept': len(ratings)})

    def log_message(self, *_):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8174
    print(f'Review at http://127.0.0.1:{port}/review.html', flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), partial(Review, directory=str(ROOT))).serve_forever()
