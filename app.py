"""Duke Krillion: a Shiny for Python trivia game with a live leaderboard."""
import asyncio
import re
import time
from pathlib import Path

from shiny import App, reactive, ui
from sqlalchemy.exc import SQLAlchemyError

from game import SECONDS, Scores, SetupError, explain, grade, load_questions, norm

HERE = Path(__file__).parent
GRACE = 2  # seconds allowed for the last guess to travel
RANKS = [(64, "One in a krillion"), (50, "Deep cut"), (35, "Rare"), (20, "Schooler"), (0, "Plankton")]  # average points per question

questions, scores = [], None

# Shared by every session: setting it pushes the new board to everyone who has the page open.
board = reactive.value([])


def setup():
    """Loads the answer key and connects the scores. Returns what is wrong in plain words, or None once the game is ready."""
    global questions, scores
    if scores:
        return None
    try:
        questions = load_questions()
        if not questions:
            return "The answer key has no answers that match questions.csv."
        ready = Scores()
        board.set(ready.all())
        scores = ready
        return None
    except SetupError as e:
        problem = str(e)
    except SQLAlchemyError as e:
        print("Database error:", e, flush=True)
        problem = explain(e)
    print("Setup problem:", problem, flush=True)
    return problem


# Database calls run in worker threads, so a slow or sleeping database never freezes anyone's game.
viewers, tasks, watching = set(), set(), set()


def background(job):
    task = asyncio.create_task(job)
    tasks.add(task)
    task.add_done_callback(tasks.discard)


async def refresh():
    try:
        board.set(await asyncio.to_thread(scores.all))
    except SQLAlchemyError as e:
        print("Leaderboard not refreshed:", type(e).__name__, flush=True)


async def watch_board():
    """Catches changes made outside this process, such as a deleted row. Stops when nobody is here, so the database can sleep."""
    try:
        while viewers:
            await refresh()
            await asyncio.sleep(10)
    finally:
        watching.clear()


async def save(name, score, picks, tell):
    """Keeps trying until the score is stored, even if the player leaves."""
    at, wait = time.time(), 5
    while True:
        try:
            counted = await asyncio.to_thread(scores.add, name, score, picks, at)
            break
        except SQLAlchemyError as e:
            print("Score not saved yet, trying again:", type(e).__name__, flush=True)
            await tell("saving", late=True)
            await asyncio.sleep(wait)
            wait = min(wait * 2, 60)
    await tell("saved", name=name, counted=counted)
    await refresh()


game_page = ui.TagList(
    ui.head_content(
        ui.tags.title("Duke Krillion"),
        ui.tags.meta(name="viewport", content="width=device-width, initial-scale=1"),
        ui.tags.link(rel="stylesheet", href="https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap"),
        ui.tags.link(rel="stylesheet", href="krillion.css"),
    ),
    ui.HTML((HERE / "page.html").read_text(encoding="utf-8")),
    ui.tags.script(src="krillion.js"),
)


def app_ui(request):
    problem = setup()  # tried again on every visit until it works
    if not problem:
        return game_page
    return ui.page_fluid(
        ui.tags.title("Duke Krillion"), ui.tags.meta(name="viewport", content="width=device-width, initial-scale=1"),
        ui.tags.link(rel="stylesheet", href="krillion.css"),
        ui.div(ui.h2("Almost ready"), ui.p(problem, style="margin-top:14px"), class_="card", style="max-width:560px;margin:15vh auto"),
    )


def server(input, output, session):
    if not scores:
        return

    # This player's dive. The browser only ever sees the current question, never the answer key.
    dive = {"name": "", "i": 0, "picks": [], "open": False, "ends": 0.0}

    @reactive.effect
    def _arrive():
        viewers.add(session.id)
        session.on_ended(lambda: viewers.discard(session.id))
        if not watching:
            watching.add(True)
            background(watch_board())

    async def tell(kind, **data):
        await session.send_custom_message("krillion", {"kind": kind, **data})

    def total():
        return sum(p["p"] for p in dive["picks"])

    async def ask():
        q = questions[dive["i"]]
        dive.update(open=True, ends=time.time() + SECONDS)
        await tell("ask", i=dive["i"], of=len(questions), q=q["q"], note=q["note"], seconds=SECONDS, score=total())

    async def close(raw, hit, why=""):
        dive["open"] = False
        dive["picks"].append({"raw": raw, "n": hit["n"] if hit else "", "p": hit["p"] if hit else 0})
        await tell("reveal", raw=raw, why=why, score=total(), last=dive["i"] + 1 == len(questions), **{k: dive["picks"][-1][k] for k in ("n", "p")})

    @reactive.effect
    async def _push_board():
        await tell("board", rows=board.get())

    @reactive.effect
    @reactive.event(input.start)
    async def _start():
        name = re.sub(r"\s+", " ", str(input.start())).strip()[:24]
        if norm(name):
            dive.update(name=name, i=0, picks=[])
            await ask()

    @reactive.effect
    @reactive.event(input.guess)
    async def _guess():
        guess = input.guess()
        if not dive["open"] or guess["i"] != dive["i"]:
            return
        raw = str(guess["text"]).strip()[:60]
        hit = grade(questions[dive["i"]], raw) if time.time() <= dive["ends"] + GRACE else None
        if hit:
            await close(raw, hit)
        elif guess["final"] or time.time() > dive["ends"] + GRACE:
            await close(raw, None, "time")
        else:
            await tell("miss", raw=raw)

    @reactive.effect
    @reactive.event(input.skip)
    async def _skip():
        if dive["open"] and input.skip() == dive["i"]:
            await close("", None, "pass")

    @reactive.effect
    @reactive.event(input.next)
    async def _next():
        if dive["open"] or input.next() != dive["i"] or len(dive["picks"]) != dive["i"] + 1:
            return
        dive["i"] += 1
        if dive["i"] < len(questions):
            await ask()
            return
        score, n = total(), len(questions)
        review = []
        for i, (q, p) in enumerate(zip(questions, dive["picks"])):
            top = max(a["p"] for a in q["answers"])
            best = [a["n"] for a in q["answers"] if a["p"] == top]
            review.append({"q": q["q"], **p, "top": top, "best": best[(score + i) % len(best)]})
        rank = next(label for floor, label in RANKS if score / n >= floor)
        await tell("end", name=dive["name"], me=norm(dive["name"]), score=score, max=n * 100, rank=rank, review=review)
        background(save(dive["name"], score, dive["picks"], tell))


app = App(app_ui, server, static_assets=HERE / "www")
