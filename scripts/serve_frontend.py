"""Serve frontend/ for local development: python scripts/serve_frontend.py [port]

Like `python -m http.server`, but:
  - sends Cache-Control: no-store, so edited JS/CSS is never served stale;
  - queues up to 128 connections (the stock server queues 5, and the app loads
    ~15 ES modules at once, which can make the browser see connection resets).
"""
import functools
import http.server
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend")


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with Server(("127.0.0.1", port), handler) as server:
        server.serve_forever()
