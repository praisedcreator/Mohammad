"""Loopback-only demonstration UI, review API and optional webhook relay."""
import argparse
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import urllib.request
from urllib.parse import urlsplit

from agent import Store
from documents import LIMIT, read_pack
from review import CASES, ROOT
from workflow import run

WEB = ROOT.parent / "docs/insurance-review"
TYPES = {".html": "text/html", ".css": "text/css", ".js": "text/javascript",
         ".pdf": "application/pdf", ".txt": "text/plain", ".mp4": "video/mp4", ".vtt": "text/vtt"}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def deliver(store, target):
    """Forward queued demo events only to an explicitly selected loopback receiver."""
    if not re.fullmatch(r"http://127\.0\.0\.1:[1-9]\d{0,4}/[a-zA-Z0-9/_-]*", target):
        raise ValueError("Use a local HTTP receiver on 127.0.0.1 with a port and path")
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    delivered = 0
    rows = store.db.execute("SELECT event_id,body FROM outbox WHERE delivered=0").fetchall()
    for eid, body in rows:
        req = urllib.request.Request(target, body.encode(), {"Content-Type": "application/json",
                                                             "Idempotency-Key": eid})
        with client.open(req, timeout=5) as response:
            if 200 <= response.status < 300:
                with store.db:
                    store.db.execute("UPDATE outbox SET delivered=1 WHERE event_id=?", (eid,))
                delivered += 1
    return delivered


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, code, obj, mime="application/json"):
        data = obj if isinstance(obj, bytes) else json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        host = "127.0.0.1:" + str(self.server.server_port)
        return (self.headers.get("Host") == host and
                self.headers.get("Origin", "http://" + host) == "http://" + host)

    def do_GET(self):
        if not self.allowed():
            return self.respond(403, {"error": "Use the printed loopback address."})
        path = urlsplit(self.path).path
        if path == "/api/status":
            return self.respond(200, {"local": True, "gemini": self.server.live})
        if path == "/api/events":
            with closing(Store(self.server.db)) as store:
                events = [{"payload": json.loads(body), "delivered": bool(sent)}
                          for body, sent in store.db.execute("SELECT body,delivered FROM outbox ORDER BY rowid DESC LIMIT 50")]
                return self.respond(200, events)
        name = path[1:] or "index.html"
        if not re.fullmatch(r"[a-zA-Z0-9_.-]+", name) or Path(name).suffix not in TYPES:
            return self.respond(404, {})
        file = WEB / name
        if not file.is_file() or file.resolve().parent != WEB.resolve():
            return self.respond(404, {})
        return self.respond(200, file.read_bytes(), TYPES[file.suffix])

    def do_POST(self):
        if not self.allowed() or self.headers.get("X-Review-Demo") != "1":
            return self.respond(403, {"error": "Only local demo requests are accepted."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= LIMIT:
                return self.respond(413, {"error": "Provide up to 2 MiB."})
            self.connection.settimeout(15)
            data = self.rfile.read(length)
            if len(data) != length:
                raise ValueError("Incomplete request")
            with closing(Store(self.server.db)) as store:
                if self.path == "/api/review":
                    if self.headers.get_content_type() == "application/pdf":
                        try:
                            case = read_pack(data)
                        except Exception:
                            return self.respond(400, {"error": "Use a readable three-page practice PDF."})
                    elif self.headers.get_content_type() == "application/json":
                        case = CASES[json.loads(data)["case"]]
                    else:
                        return self.respond(415, {})
                    ai = self.headers.get("X-Review-AI") == "gemini"
                    if ai and not self.server.live:
                        return self.respond(403, {"error": "Live mode is disabled."})
                    result = run(case, store, ai)
                elif self.path == "/api/decision":
                    body = json.loads(data)
                    if not all(isinstance(body[k], str) and 0 < len(body[k]) <= 80
                               for k in ("id", "hash", "reviewer", "decision")):
                        raise ValueError("Invalid reviewer or decision")
                    reviewed = store.review(body["id"], body["hash"], body["reviewer"], body["decision"])
                    result = {"id": reviewed["id"], "status": reviewed["status"],
                              "reviewer": reviewed["reviewer"], "event_id": reviewed["id"] + ".reviewed"}
                else:
                    return self.respond(404, {})
        except (KeyError, ValueError, TypeError, AttributeError, OSError):
            return self.respond(400, {"error": "Check the case, proposal version and reviewer. A decision can only be recorded once."})
        return self.respond(200, result)


def server(db, port=8787, live=False):
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    httpd.db, httpd.live = db, live
    return httpd


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db", type=Path, default=ROOT / ".runtime/reviews.sqlite")
    p.add_argument("--port", type=int, default=8787)
    p.add_argument("--gemini", action="store_true", help="Allow explicit live brief requests")
    p.add_argument("--deliver", help="Relay pending events to an explicit local webhook and exit")
    args = p.parse_args()
    args.db.parent.mkdir(parents=True, exist_ok=True)
    if args.deliver:
        with closing(Store(args.db)) as store:
            print("Delivered events", deliver(store, args.deliver))
    else:
        with server(args.db, args.port, args.gemini) as app:
            print("Open http://127.0.0.1:" + str(app.server_port), flush=True)
            app.serve_forever()
