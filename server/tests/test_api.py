import os
import sys
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp()) / "test.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.as_posix()}"
os.environ["ADMIN_KEY"] = "test-key"
os.environ["HASH_SALT"] = "test-salt"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app as api  # noqa: E402

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36"
PHONE = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36"
KEY = {"X-Admin-Key": "test-key"}


@pytest.fixture()
def c():
    api.Base.metadata.drop_all(api.engine)
    api.init_db()
    with TestClient(api.app) as client:
        yield client


def visit(c, path="/", ua=UA, ip="1.1.1.1", **extra):
    return c.post("/api/visit", json={"path": path, **extra}, headers={"User-Agent": ua, "X-Forwarded-For": ip})


def summary(c, **params):
    return c.get("/api/admin/summary", headers=KEY, params=params).json()


def test_health(c):
    assert c.get("/api/health").json() == {"ok": True}


def test_visits_counted_with_unique_visitors(c):
    assert visit(c, "/").status_code == 204
    visit(c, "/projects")
    visit(c, "/projects", ua=PHONE, ip="2.2.2.2")
    s = summary(c)
    assert s["totals"]["views"] == 3
    assert s["totals"]["visitors"] == 2
    assert (s["pages"][0]["key"], s["pages"][0]["views"], s["pages"][0]["visitors"]) == ("/projects", 2, 2)
    assert {d["key"] for d in s["devices"]} == {"desktop", "mobile"}
    assert len(s["per_day"]) == 30 and s["per_day"][-1]["views"] == 3 and sum(s["per_hour"]) == 3
    assert summary(c, days=1)["totals"]["views"] == 3


def test_query_string_and_own_referrer_are_dropped(c):
    visit(c, "/blog/x?email=a@b.com#frag", referrer="https://www.linkedin.com/feed/?x=1")
    visit(c, "/epoch", referrer="http://testserver/projects")
    s = summary(c)
    assert {p["key"] for p in s["pages"]} == {"/blog/x", "/epoch"}
    assert s["sources"] == [{"key": "linkedin.com", "views": 1, "visitors": 1}]


def test_no_raw_ip_is_stored(c):
    visit(c, "/", ip="203.0.113.77")
    with api.SessionLocal() as s:
        row = s.query(api.Visit).one()
        assert "203.0.113.77" not in " ".join(str(v) for v in vars(row).values())
        assert len(row.visitor) == 32


def test_bots_are_ignored(c):
    visit(c, "/", ua="Googlebot/2.1 (+http://www.google.com/bot.html)")
    c.post("/api/visit", json={"path": "/"}, headers={"User-Agent": ""})
    assert summary(c)["totals"]["views"] == 0


def test_visit_rate_limit(c):
    for _ in range(api.MAX_VISITS_PER_MINUTE + 10):
        visit(c, "/")
    assert summary(c)["totals"]["views"] == api.MAX_VISITS_PER_MINUTE


def test_bad_visit_payload_rejected(c):
    assert c.post("/api/visit", json={"path": "x" * 600}, headers={"User-Agent": UA}).status_code == 422
    assert c.post("/api/visit", json={"path": "/", "session": "bad session!"}, headers={"User-Agent": UA}).status_code == 422


GOOD = {"name": "Asha Rao", "email": "asha@example.com", "topic": "mentorship", "message": "I would like guidance on moving into ML."}


def send(c, ip="9.9.9.9", **over):
    return c.post("/api/contact", json={**GOOD, **over}, headers={"User-Agent": UA, "X-Forwarded-For": ip})


def test_contact_saved_and_listed(c):
    assert send(c, page="/projects?x=1").json() == {"ok": True}
    s = summary(c)
    assert s["totals"]["messages"] == 1 and s["totals"]["messages_new"] == 1
    m = s["messages"][0]
    assert (m["name"], m["email"], m["topic"], m["page"], m["status"]) == ("Asha Rao", "asha@example.com", "mentorship", "/projects", "new")


@pytest.mark.parametrize("over", [
    {"email": "not-an-email"}, {"topic": "spam"}, {"message": "short"}, {"name": "A"}, {"message": "x" * 4001},
])
def test_contact_validation(c, over):
    assert send(c, **over).status_code == 422
    assert summary(c)["totals"]["messages"] == 0


def test_honeypot_is_silently_dropped(c):
    assert send(c, website="http://spam.example").json() == {"ok": True}
    assert summary(c)["totals"]["messages"] == 0


def test_contact_rate_limit_is_per_visitor(c):
    for _ in range(api.MAX_MESSAGES_PER_HOUR):
        assert send(c).status_code == 200
    assert send(c).status_code == 429
    assert send(c, ip="8.8.4.4").status_code == 200


def test_html_is_stored_as_plain_text(c):
    send(c, message="<script>alert(1)</script> hello there")
    assert summary(c)["messages"][0]["message"] == "<script>alert(1)</script> hello there"


def test_admin_requires_key(c):
    assert c.get("/api/admin/summary").status_code == 401
    assert c.get("/api/admin/summary", headers={"X-Admin-Key": "wrong"}).status_code == 401
    assert c.patch("/api/admin/messages/1", json={"status": "read"}).status_code == 401


def test_mark_message_read(c):
    send(c)
    mid = summary(c)["messages"][0]["id"]
    assert c.patch(f"/api/admin/messages/{mid}", json={"status": "read"}, headers=KEY).json() == {"ok": True}
    s = summary(c)
    assert s["messages"][0]["status"] == "read" and s["totals"]["messages_new"] == 0
    assert c.patch(f"/api/admin/messages/{mid}", json={"status": "bogus"}, headers=KEY).status_code == 422
    assert c.patch("/api/admin/messages/9999", json={"status": "read"}, headers=KEY).status_code == 404


def test_only_portfolio_tables_exist(c):
    assert set(api.Base.metadata.tables) == {"portfolio_visits", "portfolio_events", "portfolio_messages"}


VIEW = "a" * 32


def test_reading_time_only_goes_up(c):
    visit(c, "/", session="s1")
    visit(c, "/blog/x", view=VIEW, session="s1")
    for seconds, scroll in ((40, 80), (12, 30)):
        assert c.post("/api/leave", json={"view": VIEW, "seconds": seconds, "scroll": scroll}).status_code == 204
    s = summary(c)
    page = next(p for p in s["pages"] if p["key"] == "/blog/x")
    assert (page["seconds"], page["scroll"], s["totals"]["seconds"]) == (40, 80, 40)
    assert s["now"] == {"people": 1, "pages": ["/blog/x"]} and s["visits"][0]["live"]


def test_leave_for_unknown_view_is_harmless(c):
    assert c.post("/api/leave", json={"view": "b" * 32, "seconds": 5, "scroll": 5}).status_code == 204
    assert c.post("/api/leave", json={"view": "b" * 32, "seconds": 99999, "scroll": 5}).status_code == 422


def test_country_comes_from_time_zone_and_source_from_link(c):
    visit(c, "/", tz="Asia/Calcutta", source="LinkedIn", session="s1")
    visit(c, "/", tz="Not/AZone", source="someone@example.com", session="s2", ip="2.2.2.2")
    s = summary(c)
    assert s["countries"] == [{"key": "IN", "views": 1, "visitors": 1}]
    assert {x["key"] for x in s["sources"]} == {"linkedin", "Direct or unknown"}


def test_visits_follow_a_tab_and_split_after_a_pause(c):
    for p in ("/", "/lab/", "/lab"):
        visit(c, p, session="s1")
    s = summary(c)
    assert s["totals"]["visits"] == 1 and s["totals"]["one_page"] == 0
    assert [p["path"] for p in s["visits"][0]["pages"]] == ["/", "/lab", "/lab"]
    assert {p["key"]: p["entries"] for p in s["pages"]} == {"/": 1, "/lab": 0}
    with api.SessionLocal() as db:
        v = db.query(api.Visit).order_by(api.Visit.id).first()
        v.created_at = v.seen_at = api.now() - api.timedelta(minutes=45)
        db.commit()
        rows = db.query(api.Visit).order_by(api.Visit.created_at).all()
        assert len(api.split_visits(rows)) == 2


def test_events(c):
    visit(c, "/", session="s1")
    head = {"User-Agent": UA, "X-Forwarded-For": "1.1.1.1"}
    ev = {"name": "outbound", "label": "github.com/x?token=secret", "path": "/", "session": "s1"}
    assert c.post("/api/event", json=ev, headers=head).status_code == 204
    assert c.post("/api/event", json={**ev, "name": "nope"}, headers=head).status_code == 422
    c.post("/api/event", json=ev, headers={"User-Agent": "Googlebot"})
    s = summary(c)
    assert s["clicks"] == [{"name": "outbound", "label": "github.com/x", "views": 1}]
    assert s["visits"][0]["events"] == [{"name": "outbound", "label": "github.com/x"}]


def test_no_comparison_until_a_full_earlier_period_exists(c):
    visit(c, "/")
    assert summary(c, days=1)["previous"] is None
    with api.SessionLocal() as db:
        db.add(api.Visit(path="/", visitor="v", device="desktop", created_at=api.now() - api.timedelta(days=3)))
        db.commit()
    assert summary(c, days=1)["previous"]["views"] == 0


def test_export(c):
    visit(c, "/", source="-sum", tz="Asia/Kolkata")
    assert c.get("/api/admin/export.csv").status_code == 401
    lines = c.get("/api/admin/export.csv", headers=KEY).text.splitlines()
    assert lines[0].startswith("time_india,page") and ",'-sum," in lines[1] and ",IN," in lines[1]


def test_old_table_gains_new_columns_and_keeps_its_rows(c):
    api.Base.metadata.drop_all(api.engine)
    with api.engine.begin() as x:
        x.execute(api.text("CREATE TABLE portfolio_visits (id INTEGER PRIMARY KEY, created_at DATETIME NOT NULL, path VARCHAR(255) NOT NULL, referrer VARCHAR(255), "
                           "visitor VARCHAR(32) NOT NULL, session VARCHAR(40), device VARCHAR(12) NOT NULL, browser VARCHAR(20), country VARCHAR(2))"))
        x.execute(api.text("INSERT INTO portfolio_visits (created_at, path, visitor, device) VALUES (:t, '/old', 'v', 'desktop')"), {"t": api.now()})
    api.init_db()
    api.init_db()
    visit(c, "/new", view=VIEW)
    assert {p["key"] for p in summary(c)["pages"]} == {"/old", "/new"}


def read(c, path, seconds, scroll, ip="1.1.1.1", session="tab1", **extra):
    view = f"v{abs(hash((path, ip, session, seconds))):x}".ljust(20, "0")[:40]
    visit(c, path, ip=ip, session=session, view=view, **extra)
    c.post("/api/leave", json={"view": view, "seconds": seconds, "scroll": scroll})


def test_sections_and_read_share(c):
    read(c, "/daily/2026-12-28/", 120, 90)
    read(c, "/daily/2026-12-27", 5, 10)
    read(c, "/blog/x", 60, 80, ip="2.2.2.2", session="tab2")
    s = summary(c)
    daily = next(x for x in s["sections"] if x["key"] == "/daily")
    assert (daily["views"], daily["pages"], daily["visitors"], daily["total_seconds"], daily["read"]) == (2, 2, 1, 125, 50)
    page = next(x for x in s["pages"] if x["key"] == "/daily/2026-12-28")
    assert (page["read"], page["total_seconds"], page["before"]) == (100, 120, None)
    assert s["per_day"][-1]["seconds"] == 185


def test_page_detail(c):
    read(c, "/", 8, 30, referrer="https://google.com/")
    read(c, "/daily/2026-12-28", 200, 95)
    read(c, "/blog/x", 40, 60)
    c.post("/api/event", json={"name": "story", "label": "Netflix graph", "path": "/daily/2026-12-28"}, headers={"User-Agent": UA})
    get = lambda p: c.get("/api/admin/page", params={"path": p}, headers=KEY).json()
    d = get("/daily/2026-12-28")
    assert (d["views"], d["read"], d["came_from"], d["went_to"]) == (1, 100, [{"key": "/", "views": 1}], [{"key": "/blog/x", "views": 1}])
    assert d["sources"] == [{"key": "google.com", "views": 1}] and d["time_spread"] == [0, 0, 0, 0, 1, 0] and d["scroll_spread"] == [0, 0, 0, 0, 1]
    assert d["events"] == [{"name": "story", "label": "Netflix graph", "views": 1}] and d["per_day"][-1] == {"day": d["per_day"][-1]["day"], "views": 1, "seconds": 200}
    assert get("/daily/*")["views"] == 1 and get("/nothing")["views"] == 0
    assert get("/blog/x")["went_to"] == [{"key": "(left the site)", "views": 1}]
    s = summary(c)
    assert s["stories"] == [{"key": "Netflix graph", "views": 1, "visitors": 1}] and s["clicks"] == []


def test_page_detail_requires_key(c):
    assert c.get("/api/admin/page", params={"path": "/"}).status_code == 401
