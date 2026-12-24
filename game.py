"""Questions, grading and score storage. Nothing here depends on Shiny."""
import csv
import json
import os
import re
import time
import unicodedata
from pathlib import Path

import sqlalchemy as sa

HERE = Path(__file__).parent
SECONDS = 25


def load_questions(folder=HERE):
    """Reads questions.csv and answers.csv. Rows with no answer or no points are skipped."""
    path = Path(folder) / "answers.csv"
    if not path.exists():
        raise FileNotFoundError(f"{path} is missing. It holds the answer key and is kept out of git; put your copy there.")
    answers = {}
    with open(path, encoding="utf-8-sig", newline="") as f:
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
class Scores:
    """One row per diver, first dive only. SQLite by default; set DATABASE_URL to keep scores in Postgres."""

    def __init__(self, url=None):
        url = url or os.environ.get("DATABASE_URL") or f"sqlite:///{HERE / 'scores.db'}"
        url = re.sub(r"^postgres(ql)?://", "postgresql+psycopg://", url)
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
