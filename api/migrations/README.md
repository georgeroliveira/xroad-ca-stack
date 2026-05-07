# Migrations

Numbered SQL files. Applied in lexical order at API startup by
`src.db.run_migrations`.

## Naming convention

```
NNN_short_description.sql
```

- `NNN` — zero-padded version number (`001`, `002`, …). Sorting is
  lexical, so always pad to the same width.
- `short_description` — snake_case summary (`add_user_email`,
  `widen_subject_dn_column`).

## Tracking

The runner creates this table on first run if absent:

```sql
CREATE TABLE schema_migrations (
    version    VARCHAR PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT NOW()
);
```

Each successful migration writes its `version` (the file stem,
e.g. `001_initial`) into that table inside the same transaction.
Re-running the API never re-applies an already-recorded version.

## Adding a new migration

1. Create the next file: `migrations/002_describe_change.sql`.
2. Write SQL that's safe to apply against the live schema. Prefer
   additive changes (new column, new index) over destructive ones.
3. If you must destruct (drop/rename), check the change is safe under
   our deployment story (single instance, brief restart). For columns
   in active use, prefer expand–migrate–contract.
4. Restart the API. Watch `docker-compose logs ca-api` for
   `migration_applying` / `migration_applied` events.

## Rollback

There is no automated `down` step in this iteration. To undo a
migration:

1. Write a corrective forward migration (`003_revert_002.sql`).
2. Or, in an emergency, delete the `schema_migrations` row for the
   bad version *and* manually undo the schema change. The runner will
   then re-apply on next start, so don't leave the file in place if
   you do this — move it out of the directory first.

## Testing

Tests don't run migrations — they use SQLModel's
`SQLModel.metadata.create_all()` against an in-memory SQLite DB. Keep
the SQL portable enough that the **schema** matches what the models
declare; if you add Postgres-only DDL (e.g. partial indexes), mirror
the intent in a model-level constraint or accept divergence.
