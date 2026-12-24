# DSDT-krillion

A pixel trivia dive about Duke swim and dive, 2024 to now. Built with Shiny for Python. The leaderboard updates live for everyone who has the page open.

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

25 seconds a question. A wrong guess costs nothing and the clock keeps running; the first right answer locks in. Running out of time or passing scores 0. Each point is 10 metres, so a 100-point answer dives 1,000 m. The first finished dive under each name goes on the board, and later ones are practice.

## Answers and questions

- `answers.csv`: one row per answer. `points` is 10 (obvious), 30, 60, 85 or 100 (one in a krillion). `also_accept` takes nicknames and other spellings, separated by semicolons. Last names, first names and small typos already work. `status` and `source` are notes for you; the game ignores them.
- `questions.csv`: the prompts, in order. Every question that has answers is used, so adding one means a row here and its answers in `answers.csv`.

Restart or republish the app after a change.

## Put it online

**1. Make the database.** Scores go in a local file, `scores.db`, unless you connect a database, and a host may wipe that file when the app restarts.

1. Sign up at [neon.com](https://neon.com) (free, no card) and create a project.
2. Click **Connect** and copy the connection string, from `postgresql://` to the end. It contains the password, so don't put it in a file or in git.

The app creates its own table, `krillion_scores`, the first time it starts.

**2. Publish from Positron** with the built-in Posit Publisher ([guide](https://docs.posit.co/connect-cloud/user/publish/ide.html)).

1. Open the Publisher icon in the Activity Bar. Next to Credentials, click **+**, pick Posit Connect Cloud and sign in.
2. Next to Deployments, click **+**, choose `app.py` and give it a title.
3. Under Project Files, tick `app.py`, `game.py`, `page.html`, `questions.csv`, `answers.csv`, `requirements.txt` and the `www` folder. Leave out `scores.db`.
4. Under Secrets, add `DATABASE_URL` with the connection string as its value.
5. Click **Deploy Your Project**.

To publish a change, click **Deploy Your Project** again, then check that `DATABASE_URL` is still listed under Variables in the app's Connect Cloud settings.

**Take a score down.** In Neon, open Tables, pick `krillion_scores`, select the row and delete it. The board catches up within about 10 seconds.

If the database is slow or unreachable, games carry on and finished scores are retried until they save, as long as the app keeps running.

## Tests

```bash
pip install pytest && pytest
```

`game.py` has the grading and storage, `app.py` the Shiny server, `www/` the look and the ocean.
