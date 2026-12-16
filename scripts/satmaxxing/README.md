# Satmaxxing build

Joins the Blackbook browser build (`Blackbook.html`) and the SAT revision book (`SAT_Revision_App.html`) into one offline file.

```
python3 scripts/satmaxxing/build.py Blackbook.html SAT_Revision_App.html Satmaxxing.html
```

Neither input is in this repo, and neither is the output. The output embeds the Desmos API build, which carries an API key, so it stays out of git (rule 10).

What it does:

- **Dashboard fix for the browser build.** sql.js `export()` reopens the database on every autosave and drops the TEMP table `qmeta`, so the dashboard failed with "no such table: qmeta". The same fix is in `server/analytics.ts`. `build.py` also patches the compiled bundle, and stops counting `BEGIN`/`COMMIT`/`ROLLBACK` as writes that schedule a save.
- **Size.** KaTeX fonts keep only woff2, and one gzipped Desmos copy is shared by Blackbook and the book (9.0 MB down to 4.9 MB).
- **Bridge (`parent.js`, `book.js`).** A BOOK button (or the `B` key) opens the book as a full-screen layer. It is hidden during tests. Every explanation gets a "Read in the book" button for its skill code, and each book chapter shows the Blackbook record for its skills, with buttons that start a drill.

`build.py` patches exact, unique strings in a minified bundle and exits with an error if any of them is missing, so a new Blackbook build needs those anchors checked.
