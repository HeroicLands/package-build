---
"@heroiclands/package-build": patch
---

**Content build**

- `package-build content build --sql-timings` reports the SQL work behind a slow build: the slowest queries, the query texts and notes that cost the most, and the time by kind of query.
- The report tells apart how often a query is asked, how often it actually runs, the time spent loading each audience's database, and the stub checks that ran a query.
- `--sql-timings-file <path>` writes the report to a file of its own under `build/` instead of stderr, and `PACKAGE_BUILD_SQL_TIMINGS=1` turns it on from the environment. A path outside `build/`, or one that names a source, the configuration or another build output, is refused before the build starts.
- Without the switch the build is unchanged, and with it every output file is identical.
