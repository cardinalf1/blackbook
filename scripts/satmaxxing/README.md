# Satmaxxing build

Builds the Blackbook browser build with **Teach mode** into one offline file.

```
python3 scripts/satmaxxing/build.py Blackbook.html SAT_Revision_App.html sims.js Satmaxxing.html [--desmos none|embedded|PATH]
```

None of the inputs is in this repo, and neither is the output.

## Desmos

By default (`--desmos none`) the file has no Desmos copy, so it carries no API key. Blackbook's own flow takes over: in Settings, each person enters their own free Desmos key (desmos.com/my-api) once and presses **Get offline copy**. Teach's calculator uses that same saved copy. `--desmos PATH` embeds a Desmos API script you downloaded with your key. `--desmos embedded` keeps the copy already in `Blackbook.html`. A file built either way contains a key, so it must not be committed or shared (rule 10).

## What it changes in the browser build

- **Teach mode** (`teach.js`, `teach_data.py`, `teach.css`): "Teach me" on the home screen. Every skill code gets a lesson built from the revision book: the basics, each question type with step-by-step worked examples, simulations and try-it checks, then a recap. The last step starts a normal Blackbook drill on that skill, using real questions from your bank, so every answer lands in the dashboard and mistake log. After the drill, Teach shows your score for that set. A skill is marked learned once every step is read and the last set is at least 80% over 5 or more questions. The home view ranks skills by your accuracy, and explanations get a "Learn this in Teach" button.
- **Dashboard fix:** sql.js `export()` drops the TEMP table `qmeta` (same fix as `server/analytics.ts`).
- **Underlines and calculator drag:** the same fixes as `src/index.css` and `CalculatorPanel.tsx`, applied to the compiled bundle.
- **Size:** KaTeX fonts keep only woff2, and the Desmos copy, when there is one, is stored gzipped.

`build.py` patches exact, unique strings in a minified bundle and exits with an error if any of them is missing or appears more than once.
