#!/usr/bin/env python3
"""Serves this folder for development:  python3 serve.py [port]

The page is plain ES modules and needs no build step, but browsers will not load modules from file:// URLs,
so it has to come from a server. This one also tells the browser never to cache, so a reload always shows
the files as they are now.
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8173
    handler = partial(Handler, directory=str(Path(__file__).resolve().parent))
    print(f'Endless kaleidoscope at http://127.0.0.1:{port}/')
    ThreadingHTTPServer(('127.0.0.1', port), handler).serve_forever()
