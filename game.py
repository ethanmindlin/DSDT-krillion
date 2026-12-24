"""Questions, grading and score storage. Nothing here depends on Shiny."""
import base64
import binascii
import csv
import io
import json
import os
import re
import time
import unicodedata
import zlib
from pathlib import Path

import sqlalchemy as sa

HERE = Path(__file__).parent
SECONDS = 25


def pack_answers(path):
    """The answer key as one line of text, for the ANSWER_KEY setting on a host. Leaves out the status and source notes."""
    out = io.StringIO()
    w = csv.DictWriter(out, ["question", "answer", "points", "also_accept"], extrasaction="ignore", lineterminator="\n")
    w.writeheader()
    with open(path, encoding="utf-8-sig", newline="") as f:
        w.writerows(csv.DictReader(f))
    return base64.urlsafe_b64encode(zlib.compress(out.getvalue().encode(), 9)).decode()


class SetupError(Exception):
    """Something the person who runs the game has to fix. The message is shown on the page, so it never holds a password."""


def open_answers(folder):
    """answers.csv if it is there, otherwise the ANSWER_KEY setting."""
    path, packed = Path(folder) / "answers.csv", re.sub(r"^\W*ANSWER_KEY\W*|[^\w=-]", "", os.environ.get("ANSWER_KEY", ""))
    if path.exists():
        return open(path, encoding="utf-8-sig", newline="")
    if not packed:
        raise SetupError("The answer key is missing. Add a variable named ANSWER_KEY, or put answers.csv next to app.py.")
    try:
        return io.StringIO(zlib.decompress(base64.urlsafe_b64decode(packed)).decode())
    except (binascii.Error, zlib.error, ValueError):
        raise SetupError("ANSWER_KEY is incomplete. Copy the whole line again, from the first character to the last.") from None


def load_questions(folder=HERE):
    """Reads questions.csv and the answer key. Rows with no answer or no points are skipped."""
    answers = {}
    with open_answers(folder) as f:
        for row in csv.DictReader(f):
            name, points = row["answer"].strip(), row["points"].strip()
            if not name or not points:
                continue
            alt = [a.strip() for a in (row.get("also_accept") or "").split(";") if a.strip()]
            answers.setdefault(row["question"].strip(), []).append({"n": name, "p": max(0, min(100, int(float(points)))), "alt": alt})
    with open(Path(folder) / "questions.csv", encoding="utf-8-sig", newline="") as f:
        rows = [r for r in csv.DictReader(f) if r["question"].strip() in answers]
    return [{"id": r["question"].strip(), "q": r["prompt"], "note": r["note"], "answers": answers[r["question"].strip()]} for r in rows]


# ---- grading ----
def norm(s):
    s = "".join(c for c in unicodedata.normalize("NFD", str(s or "")) if not "\u0300" <= c <= "\u036f").lower()
    s = re.sub(r"[^a-z0-9]+", " ", re.sub(r"['’.]", "", s)).strip()
    return re.sub(r"^(coach|dr|mr|ms|mrs) (?=.)", "", s)


def lev(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
    return row[-1]


def near(a, b):
    return a == b or (len(b) >= 5 and lev(a, b) <= (2 if len(b) >= 10 else 1))


def grade(question, raw):
    """The matching answer, or None. A guess that fits several people gets the lowest-scoring one."""
    t = norm(raw)
    if not t:
        return None
    words = t.split(" ")

    def partial(key):
        first, *rest = key.split(" ")
        last = " ".join(rest)
        if len(words) == 2 and len(words[1]) == 1:
            return words[0] == first and last.startswith(words[1])
        return t == first or t in rest or (len(last) >= 6 and near(t, last))

    keyed = [(a, [norm(k) for k in [a["n"], *a["alt"]]]) for a in question["answers"]]
    for test in (lambda k: k == t, lambda k: near(t, k), partial):
        hits = [a for a, keys in keyed if any(test(k) for k in keys)]
        if hits:
            return min(hits, key=lambda a: a["p"])
    return None


# ---- scores ----
def clean_url(text):
    """The connection string on its own, even if it was pasted with quotes or as a whole psql command."""
    found = re.search(r"(postgres(?:ql)?(?:\+\w+)?|sqlite)://[^\s'\"]+", text)
    if not found:
        raise SetupError("DATABASE_URL should be the Neon text that starts with postgresql://")
    if "****" in found[0]:
        raise SetupError("DATABASE_URL has a hidden password. In Neon, show the password first, then copy the text again.")
    return re.sub(r"^postgres(ql)?://", "postgresql+psycopg://", found[0])


def explain(error):
    """A database error in plain words. The full error can name the server, so only the log gets that."""
    text = str(error).lower()
    if "password" in text or "authentication" in text:
        return "The database didn't accept the password in DATABASE_URL. Copy the text from Neon again."
    if "unable to open database file" in text or "readonly" in text:
        return "DATABASE_URL is missing. Add a variable with that name and paste in the Neon text that starts with postgresql://"
    return "The database in DATABASE_URL isn't answering. Check that you copied all of the Neon text, then reload this page."


class Scores:
    """One row per diver, first dive only. SQLite by default; set DATABASE_URL to keep scores in Postgres."""

    def __init__(self, url=None):
        url = clean_url(url or os.environ.get("DATABASE_URL") or f"sqlite:///{HERE / 'scores.db'}")
        # Hosted Postgres often sits behind a connection pooler, which can break psycopg's automatic prepared statements.
        args = {"prepare_threshold": None, "connect_timeout": 10} if url.startswith("postgresql") else {}
        self.engine = sa.create_engine(url, pool_pre_ping=True, connect_args=args)
        meta = sa.MetaData()
        self.table = sa.Table(
            "krillion_scores", meta,
            sa.Column("slug", sa.String(80), primary_key=True), sa.Column("name", sa.String(40), nullable=False),
            sa.Column("score", sa.Integer, nullable=False), sa.Column("at", sa.Float, nullable=False), sa.Column("picks", sa.Text),
        )
        meta.create_all(self.engine)

    def add(self, name, score, picks, at=None):
        """True if this dive counted, False if the name already has one. Safe to retry with the same `at`."""
        at, slug = at or time.time(), norm(name)
        try:
            with self.engine.begin() as c:
                c.execute(self.table.insert().values(slug=slug, name=name, score=score, at=at, picks=json.dumps(picks)))
            return True
        except sa.exc.IntegrityError:
            with self.engine.connect() as c:
                return c.scalar(sa.select(self.table.c.at).where(self.table.c.slug == slug)) == at

    def all(self):
        t = self.table
        with self.engine.connect() as c:
            return [{"name": n, "score": s, "slug": g} for n, s, g in c.execute(sa.select(t.c.name, t.c.score, t.c.slug).order_by(t.c.score.desc(), t.c.at))]


if __name__ == "__main__":
    print(pack_answers(HERE / "answers.csv"))
