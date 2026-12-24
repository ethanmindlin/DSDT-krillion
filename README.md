# DSDT-krillion

A pixel trivia dive about Duke swim and dive, 2024 to now. Built with Shiny for Python. The leaderboard updates live for everyone who has the page open.

## Put it online

Everything happens in the browser. You need two values to paste:

- `ANSWER_KEY`: the answer key as one line. Make it from `answers.csv` with `python game.py`.
- `DATABASE_URL`: the connection string of a free [Neon](https://neon.com) database. Open the project, click **Connect** and copy it from `postgresql://` to the end. It contains a password, so keep it out of git. Without it, scores go in a local file that a host may wipe on restart. The app creates its own table, `krillion_scores`.

Then, on [Posit Connect Cloud](https://connect.posit.cloud):

1. Sign in with GitHub and click **Publish**, then **Shiny**.
2. Pick this repository and branch, with `app.py` as the primary file.
3. Under **Advanced settings**, add the two variables above.
4. Click **Publish** and share the link.

Every push to that branch republishes the app. After changing `answers.csv`, paste a new `ANSWER_KEY`.

## Run it on your computer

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

25 seconds a question. A wrong guess costs nothing and the clock keeps running; the first right answer locks in. Running out of time or passing scores 0. Each point is 10 metres, so a 100-point answer dives 1,000 m. The first finished dive under each name goes on the board, and later ones are practice.

## Answers and questions

- `answers.csv`: one row per answer. `points` is 10 (obvious), 30, 60, 85 or 100 (one in a krillion). `also_accept` takes nicknames and other spellings, separated by semicolons. Last names, first names and small typos already work. `status` and `source` are notes for you; the game ignores them.
- `questions.csv`: the prompts, in order. Every question that has answers is used, so adding one means a row here and its answers in `answers.csv`.

Restart or republish the app after a change.

**Take a score down.** In Neon, open Tables, pick `krillion_scores`, select the row and delete it. The board catches up within about 10 seconds.

If the database is slow or unreachable, games carry on and finished scores are retried until they save, as long as the app keeps running.

## Tests

```bash
pip install pytest && pytest
```

`game.py` has the grading and storage, `app.py` the Shiny server, `www/` the look and the ocean.
