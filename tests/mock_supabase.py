"""A tiny in-memory stand-in for the parts of Supabase the app uses, for testing sync locally.

  python tests/mock_supabase.py      # listens on http://127.0.0.1:8766

In the app's Sync screen use URL http://127.0.0.1:8766 and any key (20+ characters).
Mirrors docs/supabase.sql: newest updated_at wins; synced_at is set by the server.
"""
import json
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

USERS = {}    # email -> password
ROWS = {}     # (email, store, id) -> row


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "apikey, authorization, content-type, prefer")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, HEAD")

    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def user(self):
        auth = self.headers.get("Authorization", "")
        return auth[len("Bearer tok-"):] if auth.startswith("Bearer tok-") else None

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}")

    def session(self, email):
        return {"access_token": f"tok-{email}", "refresh_token": f"ref-{email}", "expires_in": 3600, "user": {"email": email}}

    def do_POST(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/auth/v1/signup":
            b = self.body()
            if b["email"] in USERS:
                return self.reply(400, {"msg": "User already registered"})
            USERS[b["email"]] = b["password"]
            return self.reply(200, self.session(b["email"]))
        if u.path == "/auth/v1/token":
            b = self.body()
            if q.get("grant_type") == ["refresh_token"]:
                return self.reply(200, self.session(b["refresh_token"][4:]))
            if USERS.get(b.get("email")) != b.get("password"):
                return self.reply(400, {"error_description": "Invalid login credentials"})
            return self.reply(200, self.session(b["email"]))
        if u.path == "/rest/v1/rpc/sync_push":
            email = self.user()
            if not email:
                return self.reply(401, {"message": "JWT required"})
            n = 0
            for r in self.body()["rows"]:
                key = (email, r["store"], r["id"])
                cur = ROWS.get(key)
                if cur is None or cur["updated_at"] < r["updated_at"]:
                    ROWS[key] = {"store": r["store"], "id": r["id"], "data": r["data"], "updated_at": r["updated_at"],
                                 "deleted": bool(r.get("deleted")), "synced_at": now_iso()}
                    n += 1
            return self.reply(200, n)
        self.reply(404, {"message": "not found"})

    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/rest/v1/records":
            email = self.user()
            if not email:
                return self.reply(401, {"message": "JWT required"})
            after = q.get("synced_at", ["gte.1970-01-01T00:00:00Z"])[0][4:]
            after_dt = datetime.fromisoformat(after.replace("Z", "+00:00"))
            rows = [r for (e, _, _), r in ROWS.items()
                    if e == email and datetime.fromisoformat(r["synced_at"].replace("Z", "+00:00")) >= after_dt]
            rows.sort(key=lambda r: r["synced_at"])
            limit = int(q.get("limit", ["1000"])[0])
            return self.reply(200, rows[:limit])
        if u.path == "/debug":
            return self.reply(200, {"users": list(USERS), "rows": len(ROWS)})
        self.reply(404, {"message": "not found"})


if __name__ == "__main__":
    print("mock supabase on http://127.0.0.1:8766", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8766), H).serve_forever()
