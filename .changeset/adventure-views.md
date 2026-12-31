---
"@heroiclands/package-build": patch
---

**Content and notes**

- An adventure's page shows views built from its scenes: where and when, what it requires, each scene's needs, gives, obstacles and objectives, the clock, and tables of obstacles, revelations and clues, random encounters, rewards, handouts, cast and maps.
- A view appears only when the front matter holds its data, at the page's end if the body lacks its heading; an adventure without the `gm` tag shows only Player objectives, those visible to `player`, with notes, never GM notes.
- A gm-tagged adventure whose scenes state `minutes` gets a Time budget of each session's likely and worst-case minutes, encounters included, and Short on and Strong in lines naming each `party.assumes` threshold and its scenes, unless the body writes its own.
- Without the `gm` tag, the SQL tables and front matter drop `gmnotes`, GM-only objectives, twists, `text`, `condition`, `without`, `odds`, clock `event`, map `text` and rewards or prerequisites naming hidden entries, keeping list entries' `id`, `ref`, `name`, `kind`, `role`, `count`.
- The guide and template leave the clock, obstacle and clue tables and the Rewards and Loose threads lines to the build, time scenes without aftermath, count body prose only, and make `kind` optional on the opening and climax.

**Builds and commands**

- The `adventures` report skips the adventure scene when counting or timing, puts a sessionless scene of a one-session adventure in session 1, prints "from cast" beside `combatants`, and drops the worst-case warning when the body fills **If it runs long.**
- Random encounters join each session's budget at one check per scene, costing the named scenario's minutes or `adventures.encounterMinutes`, 15 by default, and `--check-body` wants no **Clues.** line from a gm-tagged adventure, whose card lists each clue.
