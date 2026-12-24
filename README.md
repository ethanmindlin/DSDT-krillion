# DSDT-krillion

Ten-question pixel trivia dive about Duke swim and dive, 2024 to now. Built with Shiny for Python. The leaderboard updates live for everyone who has the page open.

## Run it in Positron

1. Put your copy of `answers.csv` in this folder. It holds the answer key and is kept out of git, because this repo is public.
2. In the terminal:

   ```bash
   pip install -r requirements.txt
   ```

3. Open `app.py` and press **Run App**, or:

   ```bash
   shiny run --reload app.py
   ```

## Rules

25 seconds a question. A wrong guess costs nothing and the clock keeps running; the first right answer locks in. Running out of time or passing scores 0. Each point is 10 metres, so 1,000 points reaches 10,000 m. The first finished dive under each name goes on the board, and later ones are practice.

## Answers and questions

- `answers.csv`: one row per answer. `points` is 10 (obvious), 30, 60, 85 or 100 (one in a krillion). `also_accept` takes nicknames and other spellings, separated by semicolons. Last names, first names and small typos already work. `status` and `source` are notes for you; the game ignores them.
- `questions.csv`: the prompts, in order. The first ten that have answers are used.

Restart or republish the app after a change.

## Put it online

Publish from Positron to [Posit Connect Cloud](https://docs.posit.co/connect-cloud/user/publish/ide.html) with the built-in Posit Publisher. Include `answers.csv` in the file list.

**Keep scores safe.** By default scores go in a local file, `scores.db`, which a host may wipe when the app restarts. For the real game, make a free Postgres database (Neon and Supabase both offer one) and set its connection string as a secret variable named `DATABASE_URL`. The app creates its own table, `krillion_scores`. To take a score down, delete its row there; the board catches up within about 10 seconds.

## Tests

```bash
pip install pytest && pytest
```

`game.py` has the grading and storage, `app.py` the Shiny server, `www/` the look and the ocean.
