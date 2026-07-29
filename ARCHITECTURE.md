# Architecture — moved

The canonical architecture map now lives at **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)**,
where every claim is tagged `[V]` verified, `[I]` inferred, or `[?]` not verified.

The content previously on this page was written against an earlier design and
had drifted — it described a Flask management API (it is FastAPI), a `users`
table that does not exist, and backup paths the `backup` service does not
mount. `docs/ARCHITECTURE.md` §13 tables those errors against the code. The
full previous text remains in this file's git history.
