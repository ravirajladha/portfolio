"""Portfolio API: page-view tracking, contact form and private stats.

Three tables in their own MySQL database (`portfolio`) on the server:
  portfolio_visits    one row per page view (no raw IP is ever stored, no cookies are set)
  portfolio_events    one row per click worth knowing about (outside link, download, lab piece)
  portfolio_messages  one row per contact-form submission

Run locally:  uvicorn app:app --reload --port 8200   (from this folder)
"""
from __future__ import annotations

import csv
import hashlib
import hmac
import io
import json
import os
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import DateTime, Index, Integer, String, Text, create_engine, func, inspect, select, text, update
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./portfolio-local.db")
ADMIN_KEY = os.environ.get("ADMIN_KEY", "")
HASH_SALT = os.environ.get("HASH_SALT", "dev-salt")
ALLOWED_ORIGINS = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()]

TOPICS = {"mentorship", "project", "aiml", "job", "feedback", "other"}
BOT_RE = re.compile(r"bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|curl|wget|python-requests|httpx", re.I)
MAX_MESSAGES_PER_HOUR = 5      # per visitor
MAX_VISITS_PER_MINUTE = 60     # per visitor
MAX_EVENTS_PER_MINUTE = 60     # per visitor
MAX_ROWS = 100_000             # newest page views one report will read

LOCAL = timedelta(hours=5, minutes=30)   # reports use Indian time; the database stores UTC
NEW_VISIT_AFTER = timedelta(minutes=30)  # a pause this long starts a new visit
LIVE_FOR = timedelta(minutes=2)          # open pages report in every 30 seconds
EVENTS = {"outbound", "download", "contact", "lab", "story"}  # story: stayed on one digest story
# Browser time zone -> country code, from the public tz database. Avoids looking up IP addresses.
TZ_COUNTRY: dict[str, str] = json.loads((Path(__file__).with_name("tz_country.json")).read_text(encoding="utf-8"))

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_recycle=1800, connect_args=connect_args)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def now() -> datetime:
    """UTC, stored without tzinfo so MySQL and SQLite behave the same."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


class Visit(Base):
    __tablename__ = "portfolio_visits"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now, nullable=False)
    path: Mapped[str] = mapped_column(String(255), nullable=False)
    referrer: Mapped[str | None] = mapped_column(String(255))       # host only, e.g. linkedin.com
    visitor: Mapped[str] = mapped_column(String(32), nullable=False)  # salted daily hash, not reversible
    session: Mapped[str | None] = mapped_column(String(40))          # random id from the browser tab
    device: Mapped[str] = mapped_column(String(12), nullable=False)   # desktop | mobile | tablet
    browser: Mapped[str | None] = mapped_column(String(20))
    country: Mapped[str | None] = mapped_column(String(2))
    os: Mapped[str | None] = mapped_column(String(12))
    source: Mapped[str | None] = mapped_column(String(60))           # ?utm_source= or ?ref= on the link they followed
    view: Mapped[str | None] = mapped_column(String(40))             # random id, lets the page report reading time
    seconds: Mapped[int | None] = mapped_column(Integer)             # time the page was actually on screen
    scroll: Mapped[int | None] = mapped_column(Integer)              # furthest point reached, 0-100
    seen_at: Mapped[datetime | None] = mapped_column(DateTime)       # last time the open page reported in
    __table_args__ = (
        Index("ix_portfolio_visits_view", "view"),
        Index("ix_portfolio_visits_created", "created_at"),
        Index("ix_portfolio_visits_path", "path"),
        Index("ix_portfolio_visits_visitor", "visitor", "created_at"),
    )


class Event(Base):
    __tablename__ = "portfolio_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now, nullable=False)
    name: Mapped[str] = mapped_column(String(20), nullable=False)     # one of EVENTS
    label: Mapped[str] = mapped_column(String(160), nullable=False)   # e.g. github.com/ravirajladha
    path: Mapped[str] = mapped_column(String(255), nullable=False)    # page it happened on
    visitor: Mapped[str] = mapped_column(String(32), nullable=False)
    session: Mapped[str | None] = mapped_column(String(40))
    __table_args__ = (
        Index("ix_portfolio_events_created", "created_at"),
        Index("ix_portfolio_events_visitor", "visitor", "created_at"),
    )


class Message(Base):
    __tablename__ = "portfolio_messages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(190), nullable=False)
    topic: Mapped[str] = mapped_column(String(20), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    page: Mapped[str | None] = mapped_column(String(255))
    visitor: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(12), default="new", nullable=False)  # new | read | replied
    __table_args__ = (Index("ix_portfolio_messages_created", "created_at"),)


def init_db() -> None:
    """Creates missing portfolio_ tables, and adds columns or indexes newer than an existing table.
    Only ever adds: nothing is changed or dropped, and other tables are never touched."""
    Base.metadata.create_all(engine)
    for table in Base.metadata.sorted_tables:
        have = {c["name"] for c in inspect(engine).get_columns(table.name)}
        with engine.begin() as c:
            for col in table.columns:
                if col.name not in have:
                    c.execute(text(f"ALTER TABLE {table.name} ADD COLUMN {col.name} {col.type.compile(engine.dialect)} NULL"))
        indexed = {i["name"] for i in inspect(engine).get_indexes(table.name)}
        for ix in table.indexes:
            if ix.name not in indexed:
                ix.create(engine)


app = FastAPI(title="Portfolio API", docs_url=None, redoc_url=None, openapi_url=None)
if ALLOWED_ORIGINS:
    app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_methods=["GET", "POST", "PATCH"], allow_headers=["*"])


init_db()


def db():
    with SessionLocal() as s:
        yield s


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "0.0.0.0"


def visitor_id(request: Request) -> str:
    """Same person on the same day gets the same id; it changes daily and cannot be turned back into an IP."""
    day = now().strftime("%Y-%m-%d")
    raw = f"{day}|{client_ip(request)}|{request.headers.get('user-agent', '')}"
    return hmac.new(HASH_SALT.encode(), raw.encode(), hashlib.sha256).hexdigest()[:32]


def device_of(ua: str) -> str:
    if re.search(r"ipad|tablet", ua, re.I):
        return "tablet"
    if re.search(r"mobi|android|iphone", ua, re.I):
        return "mobile"
    return "desktop"


def browser_of(ua: str) -> str:
    for name, pat in (("Edge", r"edg/"), ("Opera", r"opr/"), ("Samsung", r"samsungbrowser"), ("Chrome", r"chrome/"), ("Firefox", r"firefox/"), ("Safari", r"safari/")):
        if re.search(pat, ua, re.I):
            return name
    return "Other"


def os_of(ua: str) -> str:
    for name, pat in (("Windows", r"windows"), ("Android", r"android"), ("iOS", r"iphone|ipad|ipod"), ("macOS", r"mac os"), ("ChromeOS", r"cros"), ("Linux", r"linux")):
        if re.search(pat, ua, re.I):
            return name
    return "Other"


def clean_path(p: str) -> str:
    p = urlparse(p).path or "/"   # drop query strings and fragments: they can hold personal data
    p = p.rstrip("/") or "/"      # /lab/ and /lab are the same page
    return p[:255] if p.startswith("/") else "/"


def ref_host(r: str | None, own_host: str | None) -> str | None:
    if not r:
        return None
    host = (urlparse(r).hostname or "").removeprefix("www.")
    if not host or (own_host and host == own_host.removeprefix("www.")):
        return None
    return host[:255]


# ---------- public: page views ----------

ID = r"^[A-Za-z0-9_-]*$"


class VisitIn(BaseModel):
    path: str = Field(max_length=500)
    referrer: str | None = Field(default=None, max_length=1000)
    session: str | None = Field(default=None, max_length=40, pattern=ID)
    view: str | None = Field(default=None, max_length=40, pattern=ID)
    tz: str | None = Field(default=None, max_length=64)
    source: str | None = Field(default=None, max_length=200)

    @field_validator("source")
    @classmethod
    def plain_source(cls, v: str | None) -> str | None:
        """Keeps simple campaign names; anything else (an email address, say) is dropped."""
        return v.lower() if v and re.fullmatch(r"[A-Za-z0-9_.-]{1,60}", v) else None


@app.post("/api/visit", status_code=204, response_class=Response)
def track(body: VisitIn, request: Request, s: Session = Depends(db)) -> Response:
    _record(body, request, s)
    return Response(status_code=204)


def _record(body: VisitIn, request: Request, s: Session) -> None:
    ua = request.headers.get("user-agent", "")
    if not ua or BOT_RE.search(ua):
        return  # bots are not people
    vid = visitor_id(request)
    recent = s.scalar(select(func.count()).select_from(Visit).where(Visit.visitor == vid, Visit.created_at > now() - timedelta(minutes=1)))
    if recent and recent >= MAX_VISITS_PER_MINUTE:
        return
    s.add(Visit(
        path=clean_path(body.path), referrer=ref_host(body.referrer, request.headers.get("host")),
        visitor=vid, session=body.session or None, device=device_of(ua), browser=browser_of(ua),
        country=TZ_COUNTRY.get(body.tz or ""), os=os_of(ua), source=body.source, view=body.view or None, seen_at=now(),
    ))
    s.commit()


class LeaveIn(BaseModel):
    view: str = Field(min_length=16, max_length=40, pattern=ID)
    seconds: int = Field(ge=0, le=3600)
    scroll: int = Field(ge=0, le=100)


@app.post("/api/leave", status_code=204, response_class=Response)
def leave(body: LeaveIn, s: Session = Depends(db)) -> Response:
    """Reading time and scroll depth for a page view. Sent while the page is open and again on leaving."""
    v = s.scalar(select(Visit).where(Visit.view == body.view, Visit.created_at > now() - timedelta(days=1)).limit(1))
    if v:
        s.execute(update(Visit).where(Visit.id == v.id).values(
            seconds=max(v.seconds or 0, body.seconds), scroll=max(v.scroll or 0, body.scroll), seen_at=now()))
        s.commit()
    return Response(status_code=204)


class EventIn(BaseModel):
    name: str
    label: str = Field(min_length=1, max_length=500)
    path: str = Field(max_length=500)
    session: str | None = Field(default=None, max_length=40, pattern=ID)

    @field_validator("name")
    @classmethod
    def known(cls, v: str) -> str:
        if v not in EVENTS:
            raise ValueError("unknown event")
        return v


@app.post("/api/event", status_code=204, response_class=Response)
def event(body: EventIn, request: Request, s: Session = Depends(db)) -> Response:
    ua = request.headers.get("user-agent", "")
    if ua and not BOT_RE.search(ua):
        vid = visitor_id(request)
        recent = s.scalar(select(func.count()).select_from(Event).where(Event.visitor == vid, Event.created_at > now() - timedelta(minutes=1)))
        if (recent or 0) < MAX_EVENTS_PER_MINUTE:
            s.add(Event(name=body.name, label=re.split(r"[?#]", body.label)[0][:160] or "-", path=clean_path(body.path), visitor=vid, session=body.session or None))
            s.commit()
    return Response(status_code=204)


# ---------- public: contact form ----------

class ContactIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    topic: str
    message: str = Field(min_length=10, max_length=4000)
    page: str | None = Field(default=None, max_length=500)
    website: str | None = Field(default=None, max_length=200)   # honeypot: real people leave it empty

    @field_validator("name", "message")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()

    @field_validator("topic")
    @classmethod
    def known_topic(cls, v: str) -> str:
        if v not in TOPICS:
            raise ValueError("unknown topic")
        return v


@app.post("/api/contact")
def contact(body: ContactIn, request: Request, s: Session = Depends(db)) -> dict:
    if body.website:
        return {"ok": True}  # pretend success so bots don't retry
    vid = visitor_id(request)
    recent = s.scalar(select(func.count()).select_from(Message).where(Message.visitor == vid, Message.created_at > now() - timedelta(hours=1)))
    if recent and recent >= MAX_MESSAGES_PER_HOUR:
        raise HTTPException(429, "Too many messages. Please try again in an hour, or email me directly.")
    s.add(Message(name=body.name, email=str(body.email), topic=body.topic, message=body.message,
                  page=clean_path(body.page) if body.page else None, visitor=vid))
    s.commit()
    return {"ok": True}


# ---------- private: stats ----------

def admin(x_admin_key: str = Header(default="")) -> None:
    if not ADMIN_KEY or not hmac.compare_digest(x_admin_key.encode(), ADMIN_KEY.encode()):
        raise HTTPException(401, "Wrong or missing admin key")


COLUMNS = (Visit.created_at, Visit.path, Visit.referrer, Visit.source, Visit.visitor, Visit.session, Visit.device, Visit.browser,
           Visit.os, Visit.country, Visit.seconds, Visit.scroll, Visit.seen_at)


def period(days: int) -> tuple[int, datetime]:
    """Number of days, and the UTC moment the first of them began in local time. days=1 is today."""
    days = max(1, min(days, 365))
    midnight = (now() + LOCAL).replace(hour=0, minute=0, second=0, microsecond=0)
    return days, midnight - timedelta(days=days - 1) - LOCAL


def split_visits(rows: list) -> list[list]:
    """Groups page views (oldest first) into visits: one browser tab, with no pause over 30 minutes."""
    visits, latest = [], {}
    for r in rows:
        key = r.session or r.visitor
        cur = latest.get(key)
        if cur is None or r.created_at - max(cur[-1].created_at, cur[-1].seen_at or cur[-1].created_at) > NEW_VISIT_AFTER:
            cur = latest[key] = []
            visits.append(cur)
        cur.append(r)
    return visits


def origin(visit: list) -> str:
    return visit[0].source or visit[0].referrer or "Direct or unknown"


def average(values) -> int | None:
    values = [v for v in values if v is not None]
    return round(sum(values) / len(values)) if values else None


def headline(rows: list, visits: list[list]) -> dict:
    times = [sum(r.seconds or 0 for r in v) for v in visits if any(r.seconds is not None for r in v)]
    return {
        "views": len(rows), "visitors": len({r.visitor for r in rows}), "visits": len(visits),
        "seconds": average(times), "one_page": round(100 * sum(len(v) == 1 for v in visits) / len(visits)) if visits else None,
    }


def section_of(path: str) -> str:
    """/daily/2026-12-28 -> /daily. The home page is its own section."""
    return "/" + path.strip("/").split("/")[0]


def was_read(r) -> bool:
    """A page counts as read after 30 seconds on screen and half the page seen."""
    return (r.seconds or 0) >= 30 and (r.scroll or 0) >= 50


def page_stats(rows: list) -> dict:
    timed = [r for r in rows if r.seconds is not None]
    return {
        "views": len(rows), "visitors": len({r.visitor for r in rows}), "seconds": average(r.seconds for r in rows), "scroll": average(r.scroll for r in rows),
        "total_seconds": sum(r.seconds for r in timed), "read": round(100 * sum(map(was_read, timed)) / len(timed)) if timed else None,
    }


@app.get("/api/admin/summary", dependencies=[Depends(admin)])
def summary(days: int = 30, s: Session = Depends(db)) -> dict:
    days, since = period(days)
    before = since - timedelta(days=days)
    found = s.execute(select(*COLUMNS).where(Visit.created_at >= before).order_by(Visit.created_at.desc(), Visit.id.desc()).limit(MAX_ROWS)).all()[::-1]
    rows, older = [r for r in found if r.created_at >= since], [r for r in found if r.created_at < since]
    visits = split_visits(rows)
    first = s.scalar(select(func.min(Visit.created_at)))
    events = s.execute(select(Event.created_at, Event.name, Event.label, Event.path, Event.session, Event.visitor).where(Event.created_at >= since).order_by(Event.created_at)).all()

    def top(pairs, n=12) -> list[dict]:
        """pairs: (key, visitor) -> the most common keys with how many people each."""
        count, people = Counter(), defaultdict(set)
        for k, v in pairs:
            count[k] += 1
            people[k].add(v)
        return [{"key": k, "views": c, "visitors": len(people[k])} for k, c in count.most_common(n)]

    by_page, entries = defaultdict(list), Counter(clean_path(v[0].path) for v in visits)
    for r in rows:
        by_page[clean_path(r.path)].append(r)
    earlier = Counter(clean_path(r.path) for r in older) if first and first <= before else None
    pages = [{"key": p, **page_stats(rs), "entries": entries[p], "before": earlier[p] if earlier is not None else None} for p, rs in by_page.items()]
    by_section = defaultdict(list)
    for p, rs in by_page.items():
        by_section[section_of(p)] += rs
    sections = [{"key": k, **page_stats(rs), "pages": sum(section_of(p) == k for p in by_page)} for k, rs in by_section.items()]

    by_day, by_hour = defaultdict(list), [0] * 24
    for r in rows:
        t = r.created_at + LOCAL
        by_day[t.date()].append(r)
        by_hour[t.hour] += 1
    day0 = (since + LOCAL).date()
    per_day = [{"day": str(d), "views": len(by_day[d]), "visitors": len({r.visitor for r in by_day[d]}), "seconds": sum(r.seconds or 0 for r in by_day[d])} for d in (day0 + timedelta(days=i) for i in range(days))]

    clicks = defaultdict(list)
    for e in events:
        clicks[e.session or e.visitor].append(e)

    def journey(v: list) -> dict:
        a, z = v[0], v[-1]
        end = max(z.created_at, z.seen_at or z.created_at)
        return {
            "at": a.created_at.isoformat() + "Z", "country": a.country, "device": a.device, "os": a.os, "browser": a.browser, "from": origin(v),
            "seconds": sum(r.seconds or 0 for r in v) if any(r.seconds is not None for r in v) else None,
            "live": now() - end < LIVE_FOR,
            "pages": [{"path": clean_path(r.path), "seconds": r.seconds} for r in v[:30]],
            "events": [{"name": e.name, "label": e.label} for e in clicks[a.session or a.visitor] if a.created_at <= e.created_at <= end + NEW_VISIT_AFTER][:20],
        }

    current = {(r.session or r.visitor): r for r in rows}.values()  # the page each tab opened last
    live = [r for r in current if r.seen_at and now() - r.seen_at < LIVE_FOR]
    msgs = s.scalars(select(Message).order_by(Message.created_at.desc()).limit(100)).all()
    return {
        "days": days, "since": (first.isoformat() + "Z") if first else None, "truncated": len(found) == MAX_ROWS,
        "now": {"people": len({r.visitor for r in live}), "pages": [p["key"] for p in top((clean_path(r.path), r.visitor) for r in live)]},
        "totals": {
            **headline(rows, visits), "views_all_time": s.scalar(select(func.count()).select_from(Visit)) or 0,
            "messages": s.scalar(select(func.count()).select_from(Message)) or 0,
            "messages_new": s.scalar(select(func.count()).select_from(Message).where(Message.status == "new")) or 0,
        },
        # Only compare with the period before when tracking was running for all of it.
        "previous": headline(older, split_visits(older)) if first and first <= before else None,
        "per_day": per_day, "per_hour": by_hour,
        "pages": sorted(pages, key=lambda p: -p["views"])[:500], "sections": sorted(sections, key=lambda p: -p["views"]),
        "sources": top((origin(v), v[0].visitor) for v in visits),
        "countries": top((v[0].country, v[0].visitor) for v in visits if v[0].country),
        "devices": top((v[0].device, v[0].visitor) for v in visits), "browsers": top((v[0].browser or "Other", v[0].visitor) for v in visits),
        "systems": top((v[0].os, v[0].visitor) for v in visits if v[0].os),
        "clicks": [{"name": k[0], "label": k[1], "views": c} for k, c in Counter((e.name, e.label) for e in events if e.name != "story").most_common(20)],
        "stories": top(((e.label, e.visitor) for e in events if e.name == "story"), 20),
        "visits": [journey(v) for v in visits[::-1][:40]],
        "messages": [{"id": m.id, "at": m.created_at.isoformat() + "Z", "name": m.name, "email": m.email, "topic": m.topic,
                      "message": m.message, "page": m.page, "status": m.status} for m in msgs],
    }


@app.get("/api/admin/page", dependencies=[Depends(admin)])
def page_detail(path: str, days: int = 30, s: Session = Depends(db)) -> dict:
    """Everything about one page, or about a whole section when the path ends in /* (for example /daily/*)."""
    days, since = period(days)
    whole, target = path.endswith("/*"), clean_path(path.removesuffix("*"))
    mine = (lambda p: section_of(p) == target) if whole else (lambda p: p == target)
    rows = s.execute(select(*COLUMNS).where(Visit.created_at >= since).order_by(Visit.created_at.desc(), Visit.id.desc()).limit(MAX_ROWS)).all()[::-1]
    visits, hits = split_visits(rows), [r for r in rows if mine(clean_path(r.path))]
    came, went, sources = Counter(), Counter(), Counter()
    for v in visits:
        paths = [clean_path(r.path) for r in v]
        if any(map(mine, paths)):
            sources[origin(v)] += 1
        for i, p in enumerate(paths):
            if not mine(p):
                continue
            if i == 0:
                came["(arrived here)"] += 1
            elif not mine(paths[i - 1]):
                came[paths[i - 1]] += 1
            if i == len(paths) - 1:
                went["(left the site)"] += 1
            elif not mine(paths[i + 1]):
                went[paths[i + 1]] += 1
    rank = lambda c, n=8: [{"key": k, "views": x} for k, x in c.most_common(n)]
    spread = lambda values, edges: [sum(a <= v < b for v in values) for a, b in zip(edges, edges[1:])]
    by_day = Counter((r.created_at + LOCAL).date() for r in hits)
    time_by_day = Counter()
    for r in hits:
        time_by_day[(r.created_at + LOCAL).date()] += r.seconds or 0
    day0 = (since + LOCAL).date()
    done = s.execute(select(Event.name, Event.label, Event.path).where(Event.created_at >= since)).all()
    return {
        "path": path, "days": days, **page_stats(hits),
        "per_day": [{"day": str(d), "views": by_day[d], "seconds": time_by_day[d]} for d in (day0 + timedelta(days=i) for i in range(days))],
        "time_spread": spread([r.seconds for r in hits if r.seconds is not None], [0, 10, 30, 60, 180, 600, 10**9]),
        "scroll_spread": spread([r.scroll for r in hits if r.scroll is not None], [0, 25, 50, 75, 90, 101]),
        "came_from": rank(came), "went_to": rank(went), "sources": rank(sources),
        "countries": rank(Counter(r.country for r in hits if r.country)), "devices": rank(Counter(r.device for r in hits)),
        "events": [{"name": k[0], "label": k[1], "views": n} for k, n in Counter((e.name, e.label) for e in done if mine(clean_path(e.path))).most_common(12)],
    }


@app.get("/api/admin/export.csv", dependencies=[Depends(admin)])
def export(days: int = 30, s: Session = Depends(db)) -> Response:
    _, since = period(days)
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["time_india", "page", "source", "referrer", "country", "device", "system", "browser", "seconds", "scroll_percent", "visitor", "session"])
    # A leading = + - @ would run as a formula in Excel, so such cells get a quote in front.
    safe = lambda v: "" if v is None else "'" + v if isinstance(v, str) and v[:1] in "=+-@\t\r" and v else v
    for r in s.execute(select(*COLUMNS).where(Visit.created_at >= since).order_by(Visit.created_at.desc()).limit(MAX_ROWS)):
        w.writerow([safe(v) for v in ((r.created_at + LOCAL).strftime("%Y-%m-%d %H:%M:%S"), r.path, r.source, r.referrer, r.country, r.device, r.os, r.browser, r.seconds, r.scroll, r.visitor, r.session)])
    return Response(out.getvalue(), media_type="text/csv; charset=utf-8")


class StatusIn(BaseModel):
    status: str = Field(pattern=r"^(new|read|replied)$")


@app.patch("/api/admin/messages/{mid}", dependencies=[Depends(admin)])
def set_status(mid: int, body: StatusIn, s: Session = Depends(db)) -> dict:
    m = s.get(Message, mid)
    if not m:
        raise HTTPException(404, "No such message")
    m.status = body.status
    s.commit()
    return {"ok": True}


@app.get("/api/health")
def health(s: Session = Depends(db)) -> dict:
    s.execute(select(1))
    return {"ok": True}
