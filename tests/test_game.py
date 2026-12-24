"""Uses a made-up answer key, so it runs without answers.csv."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
from game import Scores, grade, load_questions, pack_answers  # noqa: E402

Q = {"answers": [
    {"n": "Alex Rivers", "p": 10, "alt": []}, {"n": "Alex Marsh-Lake", "p": 85, "alt": ["Lex Marsh-Lake"]},
    {"n": "Tyna O'Brook", "p": 60, "alt": []}, {"n": "Ömer Stream", "p": 100, "alt": []}, {"n": "Jo Pond", "p": 30, "alt": []},
]}


@pytest.mark.parametrize("guess,want", [
    ("alex rivers", "Alex Rivers"), ("Coach Rivers", "Alex Rivers"), ("alex", "Alex Rivers"), ("alex m", "Alex Marsh-Lake"),
    ("marsh lake", "Alex Marsh-Lake"), ("LEX", "Alex Marsh-Lake"), ("obrook", "Tyna O'Brook"), ("o brook", "Tyna O'Brook"),
    ("omer stream", "Ömer Stream"), ("alex riverz", "Alex Rivers"), ("pond", "Jo Pond"), ("Sam Pond", None), ("bond", None), ("", None), ("a", None),
])
def test_grade(guess, want):
    hit = grade(Q, guess)
    assert (hit and hit["n"]) == want


def test_first_dive_counts(tmp_path):
    s = Scores(f"sqlite:///{tmp_path / 's.db'}")
    assert s.add("Jo Pond", 300, []) and s.add("Al", 500, [])
    assert not s.add("jo  pond", 900, [])
    assert s.add("Lex", 100, [], at=5.0) and s.add("Lex", 100, [], at=5.0)  # a retried save still counts
    assert not s.add("lex", 900, [], at=6.0)
    assert [(r["name"], r["score"]) for r in s.all()] == [("Al", 500), ("Jo Pond", 300), ("Lex", 100)]


def test_load_questions(tmp_path, monkeypatch):
    monkeypatch.delenv("ANSWER_KEY", raising=False)
    with pytest.raises(FileNotFoundError, match="answer key"):
        load_questions(tmp_path)
    (tmp_path / "questions.csv").write_text("question,prompt,note\na,Name A,\nb,Name B,\n")
    (tmp_path / "answers.csv").write_text("question,answer,points,also_accept\na,Jo Pond,60,Joey; J\na,No Points,,\n")
    qs = load_questions(tmp_path)
    assert [q["id"] for q in qs] == ["a"] and qs[0]["answers"] == [{"n": "Jo Pond", "p": 60, "alt": ["Joey", "J"]}]

    # the same key pasted as a setting, with a line break picked up on the way
    packed = pack_answers(tmp_path / "answers.csv")
    (tmp_path / "answers.csv").unlink()
    monkeypatch.setenv("ANSWER_KEY", packed[:20] + "\n" + packed[20:] + " ")
    assert load_questions(tmp_path) == qs
    monkeypatch.setenv("ANSWER_KEY", packed[:-9])
    with pytest.raises(ValueError, match="damaged"):
        load_questions(tmp_path)
