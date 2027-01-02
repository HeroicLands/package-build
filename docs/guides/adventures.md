---
shortcode: advauthguide
name: { full: "Adventure Authoring Guide" }
description: One standard way to design and write a tabletop roleplaying adventure as a scenario note.
type: doc
subType: howto
texinfo:
  parent: homepage-root
  after: [authoringdatesandcalendars]
  before: [guidespacks]
---

<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Adventure Authoring Guide

This guide defines one standard way to design and write a tabletop roleplaying adventure, so that a game master (GM) can pick it up and run it after about fifteen minutes of reading.

**A structure, not a script.** An adventure is a structure that helps the GM. It is not a script. Players do things nobody can anticipate, and the GM runs the adventure however the table needs. Every scene, obstacle, prerequisite and reward may be moved, swapped, skipped or replaced. The GM may give a reward at any time, drop a puzzle the players hate, or put an encounter that gives the same reward in its place. The lists in the front matter say what each scene is built on and what it gives. They let the GM see what changes when they change something. A scene's prerequisites and rewards are hints, never an order of play. An obstacle's `without` line says what the scene loses when the obstacle is dropped or replaced. That line is information.

**Connect lightly.** Players act in ways nobody planned. An adventure that must be played from A to B to C is one nobody wants to play. The GM is there to adapt the adventure as play goes. So scenes suggest where play may go next, and nothing says one scene must follow another.

**Written in rounds.** An adventure is developed in rounds: a concept, then an outline, then the full text, with play tests between them. One round may stop at an outline of scenes, or at a cast and a theme, and a table may play-test it at that stage. No section and no front-matter key has to be written, and the report reads only what a note states. Like every other note, an adventure note carries a shortcode, a name and a description. A scene that is written carries an `id`. The `draft` tag marks a note that is still in development.

An adventure is a `scenario` note of subtype `adventure`. The neutral template is on the [Adventure note template](adventure-template.md) page, as a note to copy. A content package that adopts this guide gives its own specifics in its own documentation: where adventure notes live, their tags and pack folder, and its prose rules. The package's [`adventures` configuration section](../configuration.md#adventures) turns on the advisory `package-build adventures` report described in [Validation rules](#validation-rules). The report runs on request only.

**IDs.** Every part that is referred to elsewhere has a short ID. IDs are unique within one adventure.

| ID             | Names                                         | Where its front matter lives               | Example                             |
| -------------- | --------------------------------------------- | ------------------------------------------ | ----------------------------------- |
| `SX`           | The adventure scene: the whole adventure      | A `data.scenes` entry, `role: adventure`   | `SX · The Drowned Chapel`           |
| `S0`           | The opening scene                             | A `data.scenes` entry                      | `S0 · The cut rope`                 |
| `S1`, `S2` ... | Middle scenes                                 | A `data.scenes` entry                      | `S2 · The camp`                     |
| `SC`           | The climax                                    | A `data.scenes` entry                      | `SC · The drowned chapel`           |
| `R1` ...       | A revelation the players need to reach        | An objective                               | `R2 · Odo is at the chapel`         |
| `T1` ...       | A twist: a revelation that changes the choice | An obstacle of kind `twist`                | `T1 · The reeve wants him silenced` |
| `C1` ...       | A clue                                        | A reward whose `ref` names the objective   | `C5`                                |
| `PZ1` ...      | A puzzle or riddle                            | An obstacle of kind `puzzle`               | `PZ1 · The mud map`                 |
| `N1` ...       | A named person or group in the cast           | Body only                                  | `N3 · Maud, eel-fisher`             |
| `P1` ...       | A keyed place                                 | A scene's `locations` entry with that `id` | `P4 · The Throat`                   |

An id is unique among every id the note's front matter and body declare. The report reads the patterns above: an `R`, `T`, `C` or `PZ` id marks what the entry is. Other entry ids are lower-case words, such as `wardens-seal`.

**The adventure scene.** One scene, `SX` by convention, stands for the whole adventure. Its `role` is `adventure`, and it is never played. It holds what applies in every scene: the cast, places and cultures of the whole adventure, the antagonist's clock, and the environment. Its prerequisites are what the whole adventure needs, earlier adventures included. Its rewards and obstacles can come in any scene. Its first objective names the adventure's question. It has no kind, session, minutes, combatants, fought mark, leans or leads. A playable scene's `leans` lists the capabilities the scene leans on: combat, healing, stealth, social, lore or travel. The party-fit lines read them. Every other scene is a playable scene. The opening `S0` has `role: opening`, and the climax `SC` has `role: climax`. Their `kind` is optional, because the role says what they are. Beside the scenes, the front matter holds the shape, the planned sessions, the subjects, the party, the parents and the pack folder.

**Objectives.** A scene's `objectives` say what the scene is for, as a virtual tabletop's quest log lists them. The adventure scene's objectives are the adventure's own. An objective is `{id, ref, name, notes, gmnotes, visibility, objectives, rewards, prerequisites}`:

- `name` is the objective in a few words, such as "Learn who cut the count".
- `notes` say more, and whoever sees the objective sees them.
- `gmnotes` are for the GM alone.
- `visibility` lists who sees the objective besides the GM; the players' default view omits every other objective as a spoiler. Each word is a slug naming a class of players, such as an archetype, and `player` means any player. An empty or missing `visibility` makes the objective a spoiler objective, for the GM alone in the default view.
- `objectives` holds sub-objectives in the same shape, up to eight levels deep.
- `rewards` are given when the objective is achieved, and `prerequisites` say what it is built on, both in the shape of a scene's.

An objective needs a `name` or a `ref`. Whether an objective is achieved is the GM's call, and the virtual tabletop records it. No rule asks that an objective be achieved. On the page, a scene's objectives belong in an **Objectives.** line on its card. The objectives whose `visibility` holds `player` make up the list players see.

**Adventure kind and rewards.** A campaign adventure belongs to a campaign and may reward clues, standing, debts or access that move the campaign along. A one-shot stands independently, has few prerequisites and can be played at any time or in any order. Its payoff is visible and durable: money, items, magic or power the party can take away. A campaign adventure lists its campaign in `data.parents`, and the campaign lists its adventures in its body. A one-shot leaves `data.parents` empty and may name related campaigns in its prose.

**What players see.** Players see objectives according to their visibility. The GM reads `.readaloud` text or shows a `.handout` when play reaches it. A handout block has its own player page on the site and in Foundry. A reward can name its `#id`, a separate handout note or an item note. Other adventure text stays GM-facing. A Foundry adventure with an extracted handout has Limited entry ownership, which shows players the adventure's title. Its GM pages retain None ownership; its handout pages have Observer ownership.

**Player blocks.** Write read-aloud text in `::: {.readaloud}`. Write a handout in `::: {.handout #letter title="Letter"}` with its own id and title. Either block may state `lang`, `enc` and `font` using the usual script rules. A read-aloud block may have a title.

**Visibility.** The visibility tiers are spoiler tiers: they mark what a reader who wants to be surprised should skip, and restrict no one, since anyone may read an adventure file and anyone may be the GM. Everything in an adventure file is a spoiler for players, with one exception. Text in a `.readaloud` or `.handout` fence is player-facing. Plain blockquotes remain supported as player-facing text; use explicit player blocks for new text. The GM may read or paraphrase it when the moment arrives. An alert, a blockquote that opens with a marker such as `> [!TIP]`, is a note to the GM and is not player-facing. The `gm` tag on the note is what marks it as a spoiler note on the site and in the book, so the note needs no secret sections.

**Structure and words.** Front matter holds the structure: IDs, kinds, links, counts and minutes. The body holds the words. Tools read the structure from front matter only, so anything that must be searched, checked or turned into structured data has a front-matter field. Where a fact appears in both, front matter is authoritative.

**Banner.** Like every note, an adventure may name a banner in `data.banner`: an `image` Address for the page's hero image, cut to 1792 by 768, or `none` for no banner. The banner appears on the adventure's page.

**Unfinished business.** An adventure with holes carries the `draft` tag. A problem with the note goes in the issue tracker. A problem the GM must know about at the table is written in the prose. The note holds no placeholder or `TODO` marker.

**Situation and canon.** An adventure may invent its situation: the antagonist's plan, the clues, unnamed people, and counts of people, days and distances. It never changes or adds a fact about an existing named note, such as a person, a place or a culture. A fact the adventure needs about a named note comes from that note.

**Field labels.** Body fields are written as a bold label ending in a full stop, then the text: `**Question.** Who learns what the hut holds?` The labels below are recommended. The report and the GM find a field by its label, so a field that keeps its label is easy to find. Nothing breaks when a label differs.

**Fixed vocabularies.** The report checks these words.

| List           | Values                                                                                  |
| -------------- | --------------------------------------------------------------------------------------- |
| Shape          | hub, gauntlet, web, site, countdown, siege, heist, journey                              |
| Scene kind     | confrontation, negotiation, investigation, exploration, puzzle, chase, dilemma, respite |
| Capability     | combat, healing, stealth, social, lore, travel                                          |
| Price          | time, resources, exposure, position                                                     |
| Encounter unit | round, minute, hour, day                                                                |

**Suggested words.** These lists accept any word, and the report never warns on one.

| List               | Suggested words                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Cast role          | protagonist, patron, ally, antagonist, rival, neutral, split, victim, witness, informant, bystander                                         |
| Location role      | start, scene, destination, route, refuge, lair, area, background                                                                            |
| Culture role       | host, visitor, background                                                                                                                   |
| Obstacle kind      | encounter, boss, puzzle, riddle, trap, hazard, guard, lock, negotiation, chase, pursuit, deadline, twist                                    |
| Subject kind       | combat, intrigue, puzzles, investigation, exploration, travel, heist, romance, horror, politics; nsfw, violence, cruelty, death, substances |
| Clue kind (advice) | object, witness, document, behavior, absence, consequence                                                                                   |

Each role is measured against the adventure's goal. A `split` group has members on both sides, and its `text` says which part takes which. The subject kinds name what the adventure offers, then what a table may want to avoid. A catalogue or a site searches and filters adventures by them.

## Principles

Every guideline later in this guide follows from these ten.

1. **The adventure is not the story.** The adventure sets the stage (places and people), the timeline (what happens if nobody acts) and the conditions (the truth, the stakes, what the opposition wants). The story is made at the table by the players and the GM together. Nobody owns it.
2. **Script the opposition, never the heroes.** Decide what the antagonist wants, has and will do. Never decide what the heroes choose, feel or say.
3. **Write questions, not answers.** The goal and every scene are questions with at least two written outcomes.
4. **Situations before sequences.** Describe what is true and who wants what. A forecast of how play will probably go is allowed, labelled as a forecast.
5. **Nothing essential hangs on one thing.** No single roll, item, clue, answer, route or specialist stands between the opening and the climax.
6. **Every obstacle can be beaten, and can be failed.** An obstacle that cannot be beaten is a wall. An obstacle that cannot be failed is scenery.
7. **Plan for progress. Victory is earned.** Build the adventure so the climax can arrive whatever the players do. Winning it depends on what the players did.
8. **Help comes from inside the world.** It is planted beforehand, partial and priced, and the heroes make the deciding move.
9. **Keep the table in the fiction.** Hints, rescues and course corrections work best as events in the world. An announcement from the GM pulls the table out of the story.
10. **Information is ordered for use.** What is needed first comes first. What is never used at the table is cut.

**Railroading** means cancelling a player's choice to force a planned result. It is the one thing this method exists to avoid. Consequences that follow from a choice are not railroading. They are what makes the choice matter.

## The spine

Every adventure has the same spine, whatever its shape.

```
Opening ───► Middle: scenes joined by clues and leads ───► Climax ───► Outcomes
                  ▲                                           ▲
                  └────── Clock: the antagonist's plan ───────┘
                          moves when the heroes stall;
                          can bring on the climax if it runs out
```

| Part        | What it is                                                            | Fixed or open                                       |
| ----------- | --------------------------------------------------------------------- | --------------------------------------------------- |
| Goal        | The question the adventure asks                                       | Fixed                                               |
| The truth   | What is really going on                                               | Fixed                                               |
| Antagonist  | Who or what opposes the goal: wants, has, will not                    | Fixed                                               |
| Clock       | The antagonist's steps if nobody interferes, each with a visible sign | A plan the GM paces, changed when the heroes act    |
| Revelations | What the players need to learn, and what would change their minds     | Fixed facts, open timing                            |
| Opening     | A first scene with something already happening                        | Planned                                             |
| Middle      | Scenes in the adventure's shape                                       | Open: order, route and method belong to the players |
| Climax      | The central conflict comes to a head                                  | Planned to happen, open how it goes                 |
| Outcomes    | What changes in the world for each result                             | Written for success, mixed, failure and walked away |

Fixed means the author settles the part before play. At the table, the GM may still change any part.

**The ledger.** Each middle scene hands the players an _advantage_ if it goes well and a _cost_ if it goes badly. Both are carried to the climax. The ledger is how earlier play decides the ending without any scene being compulsory.

## Shapes

The middle of an adventure takes one of eight shapes. Name the shape in the front matter, so the GM knows how the middle behaves before reading it.

| Shape     | The middle is                                                         | Suits                                    | Watch for                                                                  |
| --------- | --------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| hub       | Three or four situations, visited in any order                        | Trouble in a town, light investigation   | Flat tension. The clock supplies the rise                                  |
| gauntlet  | Scenes in a suggested order                                           | Chases, escorts, small delves            | Choice lives inside each scene                                             |
| web       | Scenes joined only by clues, three pointing at each                   | Whodunits, conspiracies                  | Clue bookkeeping. Stop at five or six scenes                               |
| site      | A keyed map explored freely, with loops and more than one way in      | Ruins, manors, caves                     | Needs a reason to enter and a reason to stop                               |
| countdown | The antagonist's steps run to a timetable. Players choose where to be | Feasts, rituals, raids, thrillers        | Players see the public deadlines, and the antagonist's steps only as signs |
| siege     | The heroes hold a place and events come to them                       | Defences, trials, one night in a bad inn | Passive players. Give them preparations to choose                          |
| heist     | Scout, plan, act, get away                                            | Thefts, rescues, infiltration            | Endless planning. Cap the planning scene                                   |
| journey   | Stops along a route, each a small situation                           | Voyages, pilgrimages, pursuit            | Unrelated encounters. Tie each stop to the goal                            |

Gauntlet, countdown and journey are linear in spirit. Even there, the order is a suggestion. The GM may reorder, skip or merge their scenes.

A plan for one session usually holds an opening, three or four middle scenes and a climax. [Length and time budget](#length-and-time-budget) gives the limits on length and the time budget that keeps a session honest.

## Authoring procedure

Work from the conflict outward and write the hook late. Writing in reading order tends to give a strong first scene and a vague ending.

1. **Goal.** One question the players could say aloud.
2. **Central conflict.** Who or what makes that hard? When it is settled, the adventure is over.
3. **The truth.** What is really going on, in 100 words at most.
4. **Antagonist and clock.** What they want, what they have, what they will not do, and three to six steps they take if nobody stops them. Give every step a sign the players would see.
5. **Shape.** Pick one from [Shapes](#shapes). Change it from your previous adventure.
6. **Revelations.** List what the players need to learn to reach the climax. Then list what would change how they see it. The second list holds the twist.
7. **Scenes.** An opening, the middle your shape calls for, and a climax. Phrase each as a question. Give each middle scene a different kind.
8. **Ways through.** At least two per scene, leaning on different capabilities, each with a price.
9. **Ledger.** For each middle scene, write the advantage a good result carries to the climax and the cost a bad result carries there.
10. **Clues.** Three per revelation, in three different places, of different kinds. Write each as an observation.
11. **Safety valves.** For each gate, fight and puzzle, write the second way through, the "if the heroes lose" line or the bypass.
12. **Contingencies.** One each for a stall, an easy run and a hard one. Apply the outside-rescue test in [Contingencies and the outside-rescue test](#contingencies-and-the-outside-rescue-test).
13. **Party fit.** State the party the design assumed, as counts per capability, with short and strong lines.
14. **Time budget.** Estimate every scene in minutes, using [Length and time budget](#length-and-time-budget). If a session runs over four hours, cut a scene or shrink a fight now.
15. **Outcomes.** Success, mixed, failure and walked away, with what each changes in the world.
16. **Hooks and opening.** Three reasons to care, then a first scene where something is already happening.
17. **Likely course.** One short paragraph forecasting how it probably runs.
18. **Cast, then cut.** Write up only people who appear. Delete anything the GM would never use at the table.
19. **Check.** Run `package-build adventures --check-body` for the automatic rules in [Validation rules](#validation-rules). Then read the body against the review rules.

## The template, section by section

Every section is optional. A section the adventure has works best in this order, under the heading shown. The report reads these headings, and the build places its [generated views](#generated-views) under them. Nothing breaks when one differs. Limits are upper bounds.

### At a glance

One page that lets a GM start. It must be enough to begin play if nothing else has been read.

- **Kind.** Name the adventure as a campaign adventure or a one-shot. Name its campaign or any related campaigns here.
- **Goal.** The question named by the adventure scene's first objective, repeated for the reader. It names what is at stake. It does not say how to win.
- **Where and when.** Place and season, in a phrase. The build writes this line from the adventure scene's `environment` and its `start` location. Write it yourself only when the front matter holds neither.
- **The truth.** 100 words at most.
- **Likely course.** Five sentences at most. A forecast, never a script. It must not depend on any one hero choice.
- **Essentials.** Exactly three things that must stay true for this to remain the same adventure. Everything else may be moved, merged or dropped by the GM.
- **Theme.** A question the players answer through play. Never a message the ending must prove.
- **Motifs.** Three images, sounds or objects to reuse. They give an improvising GM something consistent to reach for.
- **Stakes.** If they succeed, if they fail, and why now.
- **Left open.** Two to five questions the adventure deliberately does not answer. At least one is a question to put to a player, tying a real character to the situation.

### Party fit

The counts themselves are in `data.party.assumes`. The body says what to change when the real party differs from them.

- **Built for.** One sentence in capability words. It names the kind of travel when the kind matters, such as travel by sea.
- **Requires.** Hard conditions that are not capabilities, and what breaks without them. "None" is a good answer. The adventure scene's `prerequisites` state the same conditions in the front matter, earlier adventures included.
- **Short on X.** One line for each capability in `data.party.assumes`. It says what help to supply when the party has fewer proficient characters than the design.
- **Strong in X.** One line for each capability in `data.party.assumes`. It says what to add when the party has two or more above the design: opposition, clock steps, or advantages the climax needs.
- **Strong in X.** for a capability the design assumed at 0, only where a strong party would break a scene.
- For a capability whose line the body does not write, the build writes one with the thresholds and the scenes that lean on it. The advice is the author's to add.
- An obstacle table with one row per obstacle: what its scene leans on, and what happens without it. The build writes it from each scene's `leans` and each obstacle's `without`, so the body does not repeat it.

### Time budget

The minutes themselves are in `data.scenes`. A scene's minutes cover its obstacles, puzzles and planned encounters included. The adventure scene has no minutes. The build tables each session's likely and worst-case minutes under this heading. The report prints each scene's `combatants` beside a "from cast" figure: the counts of its planned obstacles' cast, plus four planned heroes. An entry with no `count` is one individual. The figure is information only, and no rule compares it with `combatants`. The body adds what numbers cannot say.

- **If it runs long.** What to cut or shorten first.
- **Break after session N.** For adventures longer than one session: a good turn for each session to end on.

### Hooks

Three hooks that pull on different motives: duty, gain and something personal. Each row of the hook table names its motive. The **Pulls on** column names the person or offer that delivers the hook, such as a reeve's summons or a merchant's purse. For each hook, say what it tells the players and what it hides.

### Antagonist

- **Who.** A person, a group or a force. A flood or a curse is a valid antagonist. Each is a cast entry with role `antagonist`, on the adventure scene.
- **Wants.** One aim.
- **Has.** People, places, tools and leverage. Anything the antagonist uses later must be listed here.
- **Will not.** The line they will not cross, or what makes them stop. This gives players something to exploit and keeps the GM consistent.
- **When interfered with.** A default reaction.
- **Clock.** Three to six steps. Each has a sign the players would see. State when the clock advances and what happens if it runs out. The steps are in the adventure scene's `clock`, each with its `event` and `sign`. The build tables them under the **Clock** heading, so the body writes only **Advances.** and **If it runs out.**

### Revelations

- `R` entries are what the players need to learn to reach the climax. Keep to two or three for each session of length. In the front matter, each is an objective with its `R` id, and its `name` states it, as "Learn who cut the count". A prerequisite whose `ref` is `"#R1"` marks the scene that needs it.
- `T` entries are twists. Each has a **Changes.** line saying what it changes about the players' choice. In the front matter, each is an obstacle of kind `twist` with its `T` id, on the scene where it lands. Its `text` states the twist and what it changes.
- Each entry has its clues. In the front matter, each clue is a reward with its `C` id on the scene that gives it, and its `ref` names the revelation, as `ref: "#R1"`. The build lists every entry's clues by scene under the **Revelations** heading, so the body does not list them again.

### Opening, Scenes, Climax

Each scene is a card. Fields are in the order they are needed at the table.

- **Question.** What this scene decides. When it is answered, the scene is over.
- **Starts with.** Opening only. Something already happening when play begins.
- **At a glance.** Player-facing. What they see, hear and smell first. Key things in bold. Two sentences.
- **On a closer look.** What an ordinary search or a sensible question turns up.
- **Hidden.** What takes effort, skill or the right idea.
- **Usable.** Climax only. Three things in the place the heroes can turn to their purpose.
- **Who is here.** Cast IDs, what each wants, and what each is doing as the heroes arrive.
- **Opposition.** Climax only. What the opponents want, short of killing, and what makes them break off.
- **Pressure.** What makes waiting costly.
- **Clues.** The clue IDs found here. In an adventure tagged `gm`, the build lists each clue on the card's **Gives.** line, so only an untagged adventure needs this field.
- **Ways through.** At least two, as a numbered list. Each names a capability and a price. They are examples. Any plan that would work, works.
- **If it goes well.** The advantage carried to the climax.
- **If it goes badly.** The cost carried to the climax, and how play continues.
- **Advantages earned.** Climax only. One for each middle scene that can go well.
- **Costs carried.** Climax only. One for each middle scene that can go badly.
- **If the heroes lose.** Climax only. How play continues after a defeat.
- **If it comes early.** Climax only. How the climax differs if the heroes arrive before the clock runs out.
- **Leads.** Where the players commonly go next. These are suggestions, never a required path. Suggest at least two in hub, web and site shapes.
- **If skipped.** Where this scene's clues and function move to.

The scene's kind, session, minutes, capabilities and suggested leads are in its `data.scenes` entry. The entry also holds three lists:

- **`prerequisites`.** What the scene is built on: a fact, an item, a revelation, an earlier scene's outcome, or an earlier adventure. The opening's prerequisites are what its first scene needs.
- **`rewards`.** What the party gains in the scene: an item, a handout, a clue, money or a favor. The climax's rewards are the final rewards, and a climax reward naming another scenario is a loose thread.
- **`obstacles`.** What stands in the way: an encounter, a puzzle, a twist, a hazard and the like. Its `kind` names the sort, and `without` says what happens, or which way remains, when the party cannot overcome it. Its `cast` lists the beings that make it up, one entry per part, such as a gang's leader, archers and fighters.

A scene may also hold its own `cast`, `locations` and `cultures`, a `clock` for a local countdown, and an `environment` with its own `when` and `conditions`.

Each entry is `{id, ref, text, condition}`, and an obstacle adds `kind`, `cast`, `odds` and `without`. The `text` is GM-facing. Each key on its own is optional. An entry still states a `ref` or a `text`, and an obstacle may state a `cast` instead. A `ref` names a note, an anchor in a note, or an anchor in this note: `scenario-hrsfrstrd`, `place-thornhaven#the-gate` or `"#R1"`. A ref that starts with `#` is quoted, because YAML reads an unquoted `#` as a comment. The address in a `ref` carries its type, because a `ref` accepts every note type. `condition` says when the entry applies; a reward with none comes on completing the scene.

```yaml
- id: S3
  title: The gatehouse at dusk
  role: middle
  kind: confrontation
  minutes: 70
  leans: [combat, stealth]
  prerequisites:
    - {
        ref: "#wardens-seal",
        text: The gate opens at night only to the wardens' seal,
        condition: After dark,
      }
  obstacles:
    - {
        id: PZ1,
        kind: puzzle,
        ref: "#P1",
        text: The gate-bar lifts only in the right order,
        without: Breaking the bar costs an hour,
      }
  rewards:
    - { id: C3, ref: "#R1", text: The scorched tally carries the upper hall's mark }
```

A prerequisite is a hint to the GM. It never blocks a scene. Scenes may be played in any order, or skipped, and a reward may come in another scene. When the players reach a scene by another path, the GM may want to make sure they have some way to its prerequisites. A prerequisite whose `ref` names `#id` in this note names what another entry gives. The report lists the scenes that give it. It warns only when nothing in the adventure gives it.

**Random encounters.** A random encounter is an obstacle with `odds`. An obstacle without `odds` is planned. Each odds row is `{scene, prob, period, unit, text}`. An encounter that can occur in several scenes sits on the adventure scene, with one row for each scene it can reach. There, `scene` is a playable scene id, a keyed area id or a puzzle id, and a row with no `scene` applies to every playable scene. An encounter on a playable scene leaves `scene` out, and its rows apply to that scene. `prob` is the percent chance, from 0 to 100, that the encounter occurs in each period. One period is `period` units of game time, and `unit` is `round`, `minute`, `hour` or `day`. So `prob: 5, period: 1, unit: minute` reads "a 5% chance each minute", and `prob: 100` means once each period. A check made at an occasion, such as "roll when the party puts in", leaves out `period` and `unit`, and its `text` gives the occasion. A planned encounter in one scene is an obstacle of kind `encounter` with no `odds`.

#### Fields by scene role

Each scene role suits a different set of fields. In the table below, R means recommended, O means optional, and a dash means the role does not use the field. A card leaves out every field its role does not use.

| Field              | Opening | Middle | Climax |
| ------------------ | ------- | ------ | ------ |
| Question           | R       | R      | R      |
| Starts with        | R       | -      | -      |
| At a glance        | R       | R      | R      |
| On a closer look   | R       | R      | O      |
| Hidden             | O       | R      | O      |
| Usable             | -       | -      | R      |
| Who is here        | R       | R      | R      |
| Opposition         | -       | -      | R      |
| Pressure           | O       | R      | -      |
| Clues              | R       | R      | -      |
| Ways through       | -       | R      | -      |
| If it goes well    | -       | R      | -      |
| If it goes badly   | -       | R      | -      |
| Advantages earned  | -       | -      | R      |
| Costs carried      | -       | -      | R      |
| If the heroes lose | -       | -      | R      |
| If it comes early  | -       | -      | R      |
| Leads              | R       | R      | -      |
| If skipped         | -       | R      | -      |

The opening starts play, so its card has no **If skipped.** line. It is not an obstacle, so it has no ways through and adds nothing to the ledger. The climax ends the adventure, so its card has no leads and no **If skipped.** line. The climax's usable things and its opposition take the place of ways through. The GM may still move, change or replace the opening or the climax. The clues the players need are placed before the climax. The Outcomes section records how the climax ends.

### Puzzles

Optional. In the front matter, a puzzle is an obstacle of kind `puzzle` with its `PZ` id, in the scene that holds it. A puzzle in a keyed area names the area, as `ref: "#P1"`. Its three clues elsewhere are rewards in other scenes whose `ref` names the puzzle. Each puzzle card has **Guards.**, **Solution.**, **Clues elsewhere.** (three), **Hints.** (three), **Bypass and price.** and **A wrong answer.** See [Puzzles and riddles](#puzzles-and-riddles).

### Contingencies

A table of three rows: Stalled, Too easy, Too hard. See [Contingencies and the outside-rescue test](#contingencies-and-the-outside-rescue-test).

### Outcomes

**Success.**, **Mixed.**, **Failure.**, **Walked away.** and **World changes.** The rewards and the loose threads are the climax's `rewards`. Loose threads are hooks for later adventures. A reward for an ending other than success has a `condition`, and a loose thread's `ref` names the next adventure. The build writes the **Rewards.** and **Loose threads.** lines from them.

### Cast

One card per person or group in the cast. A card may name a role with no being note, such as the senior grain factor. Seven at most for each session of length. A walk-on with no card gets one clause where they appear.

A scene's `cast` lists the people, groups and forces it uses. The adventure scene's `cast` holds those that matter across the adventure. An entry is a bare Address, or `{ref, name, text, role, count}`, and it states a `ref`, a `name` or a `text`. A bare shortcode names a being, and any other note type carries its type, as `affiliation-vrystwldvlgcncl`. `name` is what the GM calls the individual or group, where it differs from the note's name or no note exists, as `{name: Grukar-Uk raiders, role: antagonist}`. `count` is how many are present: 0, 1, 2 and up. A vague or ranged number goes in `text`. `role` is one of the suggested cast roles, or any other word. An entry with only a `text` and a `role` is a valid person or group with no note of its own, as `{text: The senior grain factor, role: antagonist}`. Protagonists, patrons, allies, antagonists and factions are all cast entries with that role. An obstacle's `cast` takes the same entries, and its `role` says the part each plays, such as leader, archer or guard. The SQL tables, the infobox and the site search show one cast: every scene's and every obstacle's entries, each note once.

- **Looks.** One detail.
- **Manner.** One habit of speech or movement.
- **Wants.** What they are after, and how far they will go.
- **Knows.** Clue IDs and anything else they can tell.
- **Secret.** Optional.
- **Found.** Scene or place IDs.

### Places

Recommended for the site shape, optional otherwise. Each place is keyed in the same three tiers as a scene: at a glance, on a closer look, hidden. Add **Exits.** and **Clues.**

A scene's `locations` lists the places it uses, each a bare Address or `{ref, text, role}`, and its `cultures` lists the cultures that matter to it in the same way. The adventure scene's lists hold the places and cultures of the whole adventure. A keyed area is a location entry with an `id` in the `P` pattern and role `area`, as `{id: P1, text: The gate-chamber, role: area}`. A scene's entries, a random encounter's odds and the body name it as `#P1`. The SQL tables give `data.locations` and `data.cultures` as the union over every scene.

A scene's `maps` lists the maps it uses. The adventure scene's map is the map of the whole adventure. An entry is a bare Address, or `{id, ref, name, text}`, and it states a `ref`, a `name` or a `text`. `ref` names a map note, which carries its Foundry scene, or an `image` Address for a plain picture. A bare shortcode names a map note. `name` is what the GM calls the map, and `text` is GM-facing. A map's `id` joins the note's ids, so an entry or the body can name it as `#M1`.

The adventure scene's `environment` holds where and when the adventure is set: `region`, `when`, `travel`, `layouts`, `conditions`, `world`, `languages` and `economy`. A playable scene's `environment` holds only its own `when` and `conditions`. A fact a place note already states, such as its routes or its market, is read from the place note and not copied.

### Rules appendix

Stat blocks, difficulty numbers, treasure values and the numbers of any crowd-fight procedure. Nothing else in the file contains a rules number. A rules number is a difficulty level, a modifier or a stat value. Counts of people, days and distances are fiction. They are front-matter facts, and the body may mention them too. A person's or creature's stat block lives on its being note, whose compiled Actor carries the numbers for each game system. The appendix names each opponent and links its being note, and states the difficulty numbers and treasure values itself.

### Playtest

Absent until the adventure is first run at a table. It records each run: the date, the table's size, the party's makeup and the scenes covered, the difficulty as played, and what the party did that the adventure did not foresee. A hole found in play is fixed in the adventure itself.

### See Also

The last section. It links the notes the adventure draws on: its places, its people's being notes, its factions and its handouts. A handout the party gains is a reward naming its block anchor or its note, on the scene that gives it.

**Handouts.** An adventure may hold a handout in `::: {.handout #letter title="Letter"}`. Give the block a unique id and title. Name it as a reward on the scene or objective that gives it: `{ref: "#letter", text: The letter the warden carries}`. The body may link it with `[[#letter|Letter]]`. The site and Foundry publish a separate handout page; previews and books show the block inline. See [Player blocks](../authoring/links-and-markup.md#player-blocks) for script attributes, ownership and diagnostics.

A shared handout may remain a separate `lore` note with `subType: handout`, tagged `printable`, in the handouts pack folder. A reward names that note with a reference such as `lore-wardens-letter`. Players read the handout; the reward's `text` stays GM-facing. `data.lore` is deprecated, and a handout is never listed there.

## Generated views

The build writes some parts of an adventure from its front matter, so each fact is written once. A generated view is a short block of lines or a table. The build places it directly under the heading it belongs to, before the prose. The build changes nothing in the note's file, and it leaves each heading as written.

A view appears only when the front matter holds its data. An adventure that is only an idea gets no view. A view gives no advice and makes no check. The `package-build adventures` report does that, on request.

| Heading                     | View                                                                  | Built from                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| At a glance                 | **Where and when.**                                                   | The adventure scene's `environment`, with its `region` and `when`, and its locations with role `start`                          |
| At a glance                 | **Objectives.**                                                       | The adventure scene's `objectives`, each with who sees it                                                                       |
| At a glance                 | **Requires.**                                                         | The adventure scene's `prerequisites`, then the opening's                                                                       |
| Party fit                   | **Short on X.** and **Strong in X.**                                  | Each capability in `data.party.assumes`, with the scenes whose `leans` name it                                                  |
| Party fit                   | Obstacle table                                                        | Each planned obstacle, with its scene's `leans` and its own `without`. The adventure scene's obstacles come first, as Any scene |
| Time budget                 | Time budget table                                                     | Each session's scenes and their `minutes` and `combatants`, with the random encounters that apply to them                       |
| Clock                       | Clock table                                                           | The adventure scene's `clock`, with each step's `day` and `time`                                                                |
| Revelations                 | **Revelation map.**                                                   | Each entry a reward names as `#id`, the scenes whose prerequisites name it or where a twist lands, and its clues by scene       |
| Revelations                 | **Clue index.**                                                       | Every reward whose `ref` is `#id`, grouped by the scene that gives it                                                           |
| A scene's card              | **Objectives.**, **Needs.**, **Obstacles.**, **Gives.** and **Maps.** | The scene's own lists. An obstacle's cast is listed under it, with each entry's name, role and count                            |
| A scene's card              | **Clock.**                                                            | The scene's own `clock`                                                                                                         |
| A scene's or an area's card | **Random encounters.**                                                | Each obstacle with `odds` that applies to that scene or keyed area                                                              |
| Outcomes                    | **Rewards.**, **Loose threads.** and **At any point.**                | The climax's `rewards`, a loose thread being one whose `ref` names a scenario, then the adventure scene's `rewards`             |
| Handouts                    | Handout list                                                          | Each reward whose `ref` names a handout note, with the scene that gives it                                                      |
| Cast                        | Cast roster                                                           | Every cast entry of every scene and obstacle, each once, with its role, count and scenes                                        |
| Places                      | **Maps.**                                                             | The adventure scene's `maps`                                                                                                    |
| Player objectives           | Objective list                                                        | Each objective whose `visibility` holds `player`                                                                                |

A scene's card is its `### <id> · <title>` heading, and a keyed area's card is its `### P1 · <title>` heading. The build finds every other heading by its words, in any case. It looks only at level two or above, except for **Clock**, which may sit at level three under the antagonist. A deeper heading with the same words, such as a Clock inside a scene card, keeps its own text. When the body lacks a view's heading, the build adds the view at the end of the note, under that heading. An outline that holds only front matter therefore still shows its views.

The **Short on X.** line gives the count below which a party is short on a capability, and the **Strong in X.** line the count at which it is strong, two above the design. Each names the scenes that lean on the capability. Neither says what to change, which is the author's to write. A **Short on X.** or **Strong in X.** line the body writes itself appears in place of the generated one.

The time budget table gives one row for each planned session, with its scenes, its likely minutes and its worst-case minutes. It appears once a scene states its `minutes`. The figures are the report's: every session starts at the planning constant, and the worst case counts each fight at ten minutes for each combatant. Each random encounter is one check in each scene it applies to. Its cost is the minutes of the scenario note its `ref` names, or 15 minutes when that note states none. A package may change the 15 minutes with `adventures.encounterMinutes`. The likely figure adds the cost times the chance. The worst figure adds the full cost, or the fight its cast makes when that is longer. In a one-session adventure, a scene with no `session` is in session 1. The table states figures only. The report says when a session runs over.

The **Needs.** line names the scenes that give what a prerequisite names. For a prerequisite whose `ref` is `"#R1"` on S4, it reads "It is rewarded in S1, S2 and S3." The line is a hint, as the prerequisite is.

A `ref` naming a note that the output publishes prints as a link with the note's name. Any other `ref` prints as the entry's words. A `#id` prints as the id and the words of the entry it names. The id is a link when the body carries the matching anchor outside a secret section: a card heading written as `### R1 · The truth {#R1}`, or a span such as `[the seal]{#seal}`. Otherwise the id prints as text, since an id in the front matter puts no anchor in the page.

Every view is for the GM, except **Player objectives**. That list shows each objective whose `visibility` holds `player`, with its `name` and `notes`. An objective without a `name` shows the note its `ref` names. A player objective that names a spoiler objective by `#id` is left out of the list, its `notes` included. The list never shows `gmnotes`. When the body has no Player objectives heading, the list opens a page of its own in the Foundry journal, which the GM can show to the players. Players read a handout block on its extracted page, or a separate handout note.

An adventure tagged `gm` is a spoiler note: the website publishes it behind a spoiler banner, its Foundry documents default to GM-only ownership, the main book omits it and the GM companion prints it. It gets every view. An adventure without the tag is published to players: on the website, in the Foundry journal and in the book. Such an adventure gets only the Player objectives list, so no GM view reaches a player by default. Tag an adventure `gm` to give it the GM views.

The SQL tables and the page's front matter treat an adventure without the tag the same way. They leave these parts of its scenes out:

- Every `gmnotes`, and every objective whose `visibility` does not hold `player`. A player objective inside a spoiler objective takes the spoiler objective's place.
- A player objective with no `name` whose `ref` is a `#id` naming a spoiler entry. The Player objectives list leaves it out too.
- Every obstacle of kind `twist`.
- The GM-facing keys: the `text` and `condition` of a reward, prerequisite or obstacle, an obstacle's `without` and `odds`, a clock step's `event` and a map's `text`.
- Every reward or prerequisite whose `ref` is a `#id` naming an entry left out.
- The anchor of every entry left out. A kept entry's anchor is named by its title or name, or else by its id.

Each entry keeps its `id`, `ref`, `name`, `kind`, `role` and `count`. The cast, places, cultures and maps are still listed, and each clock step keeps its `sign`. The `package-build adventures` report and the checks still read every entry.

## Techniques and cautions

### Clues and revelations

- **Three clues for every revelation.** Players miss the first, ignore the second and misread the third. Place the three in three different scenes or places.
- **Vary the kind.** An object, a witness and a consequence are three chances for three different characters to shine.
- **A clue is an observation.** "The mooring rope is cut at the ferry end" is a clue. "Someone on board cut it" is the players' inference. Leave the inference out of what the players are told.
- **Clues are placed, and may be moved.** A stranger can run the adventure as written. A GM whose players went elsewhere may move any clue to where they are.
- **Leads are clues that point to a scene.** Give every middle scene at least two suggested ways in, so the players have more than one way to reach it.
- **Keep the list.** During play, the revelation list is the GM's dashboard: tick clues found, and notice a revelation with none.
- **Three in three, checked.** The report counts the clue rewards whose `ref` names each objective or `T` entry, and the scenes that give them. It checks every objective that a clue reward points at. It warns when a revelation has fewer than three clues, or clues in fewer than three scenes. It reads no order of play into them.

_Cautions._ Avoid gating a clue behind a single roll. When the players look in the right place with a sensible method, let them find it. Rolls can decide how much it costs. Do not write a clue that only makes sense once the answer is known. A false lead must still yield one true thing, because a wasted hour at the table costs far more than a wasted page in a novel.

### Twists

A twist is a revelation that changes what the players want. Three tests:

1. **It changes the choice, not only the facts.** After it, the players should want something different.
2. **It is fair.** Three clues exist before it matters.
3. **Nothing rests on it.** The adventure still works if the players guess it in the first scene or never learn it.

_Cautions._ Do not place a twist in the last scene, where nothing is left for it to change. Do not repeat a twist pattern across a series. "The patron is the villain" works once.

### The clock

- **The clock is a plan and a pacing tool.** The GM may speed it up, slow it down, skip steps or reorder them. If play is too slow or too easy, tighten the clock. If the characters are struggling, loosen it. The steps and signs say what happens as pressure rises, not when. A step's `day` and `time` are the plan's defaults, not promises.
- **The clock is the antagonist's plan.** Each step is something they do.
- **Every step has a sign.** Smoke over the ford, a bell cut short, water running uphill along a cave floor. A step the players cannot perceive does nothing for the game.
- **Say what usually advances it.** In-world time, a time price paid, or a contingency. A stated rule keeps the clock fair to the players, and the GM can still tighten or loosen it.
- **The players can slow or stop it.** Interference changes the plan. Use the antagonist's **When interfered with.** line.
- **It can bring on the climax.** If the clock runs out, the climax usually happens on the antagonist's terms.

_Cautions._ A clock that moves too fast makes players feel permanently behind. Three to six steps is the range, and the first step should happen early enough to be seen and late enough to be answered. Show the sign in the world. Naming the step number pulls the players out of the story.

### Obstacles, ways through and prices

- **Describe the problem, not the solution.** List two ways through as examples. Accept any plan that would work.
- **Two ways lean on two capabilities.** If one route needs combat, the other must not.
- **Every way has a price.** There are four:

| Price     | Meaning                                                        |
| --------- | -------------------------------------------------------------- |
| time      | The clock advances a step                                      |
| resources | Injury, spent supplies, coin or favors                         |
| exposure  | The antagonist learns something about the heroes               |
| position  | They reach the climax without an advantage, or with a handicap |

- **The easy way is the worse way.** Write each bypass to cost more than beating the obstacle, so the best ending comes from overcoming things.
- **Show the danger first.** Let players see how hard something is before they commit. Success is then their judgement, not luck.
- **Failure moves play on.** A failed attempt costs something and changes the situation. Avoid "nothing happens, try again".

### Setbacks and safety valves

| What happened                          | Valve to write into the adventure                                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Stuck on a puzzle                      | Hint ladder and a priced bypass (see Puzzles and riddles)                                                                         |
| Lost a fight they were expected to win | An **If the heroes lose.** line: captured, robbed, driven off or left for dead. The opposition wants something other than corpses |
| Missing the tool, such as no rope      | Two keys for every gate. The tool can be found nearby, a longer way costs time, or going without risks injury                     |
| Failed the roll that mattered          | Failure costs a price and play goes on                                                                                            |
| Lost the trail                         | A clue that comes to them (the Stalled contingency)                                                                               |
| Chasing a tangent                      | Move a clue or a whole scene to where they went. A scene's function travels. Its location is detail                               |
| Solved it a way nobody planned         | Say yes. Judge it from what the antagonist wants and has. Skip scenes without regret                                              |
| Ignored the hook                       | A second hook, then a visible clock step. If they still pass, the failure outcome happens and becomes a later hook                |

_Caution._ A valve keeps the adventure alive. It works best when it stops short of handing over the victory.

### Puzzles and riddles

1. **Not the only door.** A puzzle guards a shortcut, an advantage or a treasure. If it sits on the main path, give it a bypass.
2. **The answer lives in the adventure.** Place three clues to the solution in other scenes. That rewards attention.
3. **Three hints, each paid for.** A nudge, a narrowing, then all but the answer. Hints are bought with a character's skill, an NPC's help or a clock step. The third hint still stops short of the answer.
4. **Character knowledge counts.** A character may know what the player does not. A skill roll usually buys a hint rather than the solution.
5. **Accept any answer that would work.** The written solution is one example.
6. **Wrong answers do something.** They cost, alert or reshape the room.
7. **Help a stuck table.** After about ten minutes with no progress, the GM can offer the next hint unasked, as an event in the world.

### Party fit

The party that sits down is rarely the party the author imagined.

- **Design for capabilities.** Say what an obstacle tests. It helps to leave open who solves it.
- **No specialist gates on the main path.** If only a healer, a scholar or a climber can pass, it helps for the adventure to supply one: a tool, a slower route, or a planted NPC who passes the outside-rescue test.
- **Proficient is the GM's call.** A character is proficient in a capability when the table would trust them to handle it. The GM decides from the character sheet and the fiction. For instance, a GM running a mastery-level system such as SoHL or HarnMaster might count a mastery level of 60 or more in a relevant skill as proficient. That is one rule of thumb, which the GM may adopt, change or ignore.
- **The design is not a minimum.** `data.party.assumes` maps each capability to the number of proficient characters the design assumed. A capability left out was assumed at 0. Any group of characters can attempt any adventure. **Requires.** lists the hard conditions that are not capabilities.
- **Short and strong.** A party is short on a capability when it has fewer proficient characters than the design assumed. It is strong in a capability when it has two or more above the design. One above the design runs as written.
- **Scale with dials, not rewrites.** Three dials cover most cases: the number of opponents, the steps on the clock, and how many advantages the climax needs. Turn the dials down for a party short of the design, and up for a party strong in it.
- **Give every character a scene.** Spread the obstacles across at least four capabilities.

| Capability | What it covers                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------- |
| combat     | Winning or surviving a fight, with weapons, bare hands or anything that does harm                 |
| healing    | Keeping people alive and on their feet: treating wounds, sickness and poison                      |
| stealth    | Going unseen and unheard: hiding, following, watching unobserved, theft and locks                 |
| social     | Changing minds: persuading, bargaining, deceiving, commanding and reading people                  |
| lore       | Knowing and finding out: law, records, custom, rites, letters, searching and noticing             |
| travel     | Getting there and back: riding, sailing, climbing, swimming, finding the way, living off the land |

One character can count in several capabilities. A ranger with a good bow and a good seat counts in combat and in travel. Magic is not a capability of its own. A spell counts toward the capability its effect delivers, so a spell that calms a crowd counts as social. When **Built for.** names a kind of travel, the GM counts only characters proficient in that kind. A troop of riders counts as travel 0 for a sea chase.

**Five-minute fit check, before play.** The GM runs this with the real character sheets in hand.

1. Count the party. For each capability, count the characters the table would trust with it.
2. Write the party's line under the design's line, as in the example below.
3. For each capability where the party is below the design by any amount, apply its **Short on X.** line and the obstacle table's "without it" routes.
4. For each capability where the party is two or more above the design, apply its **Strong in X.** line and turn the dials up.
5. Choose the hook that fits a real character, and reword it to name them.
6. Ask the **Left open.** player question in the first scene.

```
Design:  social 2 · lore 1
Party:   combat 2 · healing 1 · stealth 1 · social 2 · lore 1 · travel 1
Short:   none
Strong:  combat +2
```

### Contingencies and the outside-rescue test

A contingency is material held in reserve and brought out only under a stated condition of the table. Write three.

| When     | Trigger                                                                      | What comes out                                                                      |
| -------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Stalled  | No new lead for about ten minutes of play                                    | A clue comes to them, or someone needs something                                    |
| Too easy | The heroes near the climax with every advantage and much of the session left | The antagonist commits a reserve, moves a deadline up, or a second problem surfaces |
| Too hard | Two setbacks in a row, or a party too hurt to go on                          | An ally with a price, a retreat that holds, or an enemy mistake to exploit          |

A contingency that settles the problem from outside the heroes' own efforts is a _deus ex machina_. Write each contingency to pass all five parts of this test.

1. **Planted.** The players have already seen or heard of whoever or whatever arrives. Name the scene.
2. **Motivated.** It acts for its own reasons, which the players could have predicted.
3. **Partial.** It changes the odds or opens a route. It never settles the conflict.
4. **Priced.** Accepting it costs something, and the players may refuse.
5. **The heroes act last.** The deciding move in the scene is made by a player character.

_Cautions._ The test cuts both ways: a reserve the players had no chance to learn about is an outside rescue for the villain. Avoid turning the difficulty up to cancel a clever plan. If it was easy because the players were smart, that is the win they earned. A contingency is keyed to the state of the table, not to one player action. Do not script a reply to every possible move.

### Keeping the win earned

- Valves help progress along. Success stays in the players' hands, and the failure outcome is written and real.
- A recap is free. New information usually has a price.
- Rescue costs standing. If someone else saves the heroes, that person takes the credit, the reward or a debt.
- A solution the players invented feels more earned than one they found. Leave room for it.
- Build the ending from the ledger. Advantages won and costs carried decide how the climax starts and which outcome is in reach.

### Dramatic craft that transfers

An author of fiction controls the world, the opposition, the flow of information and the protagonist's choices. An adventure sets the first three. The fourth belongs to the table. A technique from fiction, film or theatre transfers when it works on the first three.

| Technique                | Use it as                                                                               | It becomes a railroad when                  |
| ------------------------ | --------------------------------------------------------------------------------------- | ------------------------------------------- |
| Dramatic question        | The goal and every scene are questions with two written outcomes                        | The answer is written too                   |
| Rising action            | The clock supplies it                                                                   | Act breaks depend on what the heroes decide |
| Start late, cut early    | Open mid-event. End a scene when its question is answered. Skip to the next real choice | A cut skips a decision                      |
| Plant and payoff         | Plant three. Pay off whichever the players picked up                                    | The ending needs one particular plant       |
| Reversal and recognition | A twist with three clues                                                                | It must land at a fixed moment              |
| Suspense over surprise   | Show each clock step through its sign. Players see the pressure coming and can act      | The bomb goes off whatever they do          |
| Objective and obstacle   | Every cast card says what the person wants and how far they will go                     | A character exists to deliver a speech      |
| Yes-but and no-and       | Success with a cost, failure that moves play on                                         | Failure means trying again                  |
| Theme                    | A question, plus three motifs                                                           | The ending must prove a message             |
| Tension and release      | Vary scene kinds and include one quiet scene                                            | Beats come in a fixed order                 |
| Accepting offers         | Treat an unplanned move as an offer and build on it                                     | Never                                       |
| Small cast, few sets     | Seven named people, three to five places a session                                      | Never                                       |
| Series format            | The template is the format. Shape, genre and cast change each time                      | Never                                       |

**Leave these out.** Character arcs for the heroes, which belong to the players. A staged reluctance to take up the adventure. A compulsory low point, capture or defeat. A villain who must survive to the finale: if the players end it early, that was the climax. Monologues and cutscenes: if the players cannot act during it, cut it or make it interruptible.

### Writing style

- Terse. Sentence fragments are fine in scene cards.
- Three tiers, always in the same order: at a glance, on a closer look, hidden.
- Bold the things players can interact with.
- One sensory detail per scene.
- Give each person what they want before what they look like in your own notes, but put **Looks.** first on the card, because that is what the GM needs first.
- No backstory that has no clue. If the players cannot learn it, cut it.
- Budget: about 3,000 words for a one-session adventure, plus 1,500 for each further session. That is roughly fifteen minutes of reading. The budget counts body prose only. It leaves out the front matter, the rules appendix, tables, ids and anything generated from the front matter.

### Length and time budget

**Sessions.** A session is four hours of play, or 240 minutes.

| Size     | Sessions | How common                                    |
| -------- | -------- | --------------------------------------------- |
| Short    | 1        | Many. Most adventures run one or two sessions |
| Standard | 2        | Many. Most adventures run one or two sessions |
| Large    | 3        | Some                                          |
| Major    | 4        | Very rare. Four is the limit                  |

Anything longer than four sessions is a campaign, not an adventure. Split it. Shorter and interesting beats longer: several short adventures hold a table better than one long one.

**Combat estimate.** A fight takes about ten minutes for each combatant, counting both sides. A combatant is a participant the GM resolves individually: a hero, or an opponent who acts and rolls alone. Five heroes against five opponents is about 100 minutes. This is a rough order-of-magnitude figure, used only to test whether a plan is reasonable. Plan on about four or five heroes, unless the design assumed another party.

**Crowd fights.** A GM cannot run dozens of combatants one by one. A fight against a large force runs in one of three ways. The GM runs the force as a few units. The GM runs the fight as an abstract contest. Or the GM resolves a few named leaders individually, and the crowd acts as a clock or a danger. Each unit or crowd counts as one to three combatants in the estimate. An adventure with a crowd fight states its procedure: how the GM resolves the crowd, such as units with a morale or numbers track, or a clock. The scene card states the procedure in words, and the Rules appendix holds any numbers it uses.

**What the estimate implies.** Three fights of ten combatants each come to 300 minutes, more than a whole session. One session has room for about one full fight and a climax, or for a climax and several scenes resolved by other means. Three large fights may be reasonable across a whole adventure, never in one session.

**Other scenes.** Starting values, to be replaced by your own table's experience:

| Scene                                 | Minutes                 |
| ------------------------------------- | ----------------------- |
| Opening                               | 15 to 20                |
| Negotiation, investigation or dilemma | 30 to 40                |
| Puzzle, added to its scene            | 15 to 20                |
| Exploration                           | 10 for each keyed place |
| Chase                                 | 20                      |
| Respite                               | 10                      |
| Recap at the start of a later session | 10                      |

**Budget rules.**

- Give every scene its likely `minutes` and its `session`. A scene's minutes cover its obstacles, so a scene holding a puzzle adds the puzzle's 15 to 20 minutes.
- For every scene that could become a fight, give its `combatants`: the number of participants resolved individually. That is the heroes the adventure plans on, plus each opponent resolved individually, with each unit or crowd counted as one to three. If a fight is the likely way it goes, mark it `fought: true`, and aim for `minutes` of at least ten times that number.
- A session is about 240 minutes, so aim for the likely minutes plus the planning constant to stay within 240. The planning constant is 30 minutes for recap, breaks, table talk and aftermath. It is stated here once, and the report starts every session's budget at it.
- Work out the worst case too, with every possible fight fought. If that breaks the session, say under **If it runs long.** what gives way. The report's V15 warning stays quiet once that field is filled.
- To shrink a fight, remove opponents or give them a reason to break off early. The antagonist's **Will not.** line is the natural place for that reason.
- An adventure longer than one session names a break point for each session: a decision, a revelation or a clock step to stop on. Every session should settle something.

_Cautions._ The budget tests the plan. It never rations the players. If a table spends an hour on a conversation they love, the GM can cut a later scene and keep the conversation. Scenes in the open shapes may be skipped, so the likely total is a ceiling.

## Running an adventure

### Before play

Read **At a glance**, the clock and the revelation list. Run the five-minute fit check under Party fit in [Techniques and cautions](#techniques-and-cautions). Skim the scene cards. That is the fifteen minutes.

### During play

- Present the situation and ask what the players do.
- Give observations. Let the players draw conclusions.
- When a player tries something unplanned, ask what the antagonist and the people present want and have, and answer from that. The **Wants.**, **Has.** and **Will not.** lines guide the answer.
- Give a clue as its observation. If the players ask what it means, ask what their characters think.
- End a scene when its question is answered. Skip travel and waiting unless something happens in it.
- Advance the clock when its rule suggests, or sooner or later to suit the pace. Describe the sign.
- Let the players see a countdown's public deadlines, such as the day of a feast. Show the antagonist's own steps only through their signs.
- Track the ledger: advantages earned, costs carried.
- Before bringing out a contingency, check that it still passes the outside-rescue test.

### Steering back, lightest touch first

1. **Recap.** Restate the goal and the open leads. This fixes most stalls and gives nothing away.
2. **Move a clue** into the players' path.
3. **Send a person who wants something** from them.
4. **Advance the clock,** and show its sign where they can see it.
5. **Bring the climax to them.** The antagonist arrives, or the deadline does.

The main course is the central question. The route the author imagined is only one way to answer it. Players who answer it another way have not left the adventure. Use **Essentials.** to judge what may change.

### Habits to avoid

These habits tend to railroad the players. A GM who has a reason may still bend them.

- Blocking a route with no reason in the world.
- Undoing a result, or altering a roll or a fact to protect a planned outcome.
- Forcing a capture or defeat to restart the plot.
- Sending someone to solve the problem for the heroes.
- Stating a conclusion the players have not drawn.

### If they walk away

Let them. The clock can run out and the failure outcome happen. Its consequences are a hook for another day.

### After play

Record which outcome was reached and which loose threads remain. Failures and loose threads are the cheapest source of new adventures.

## Campaigns and producing many

### Sizing a campaign

A campaign is a series of adventures with a shared goal. It is a `scenario` note of subtype `campaign`. Each of its adventures lists it in `data.parents`. Where one adventure builds on another, its opening scene has a prerequisite whose `ref` names the earlier adventure, as `{ref: scenario-hrsfrstrd, text: The party has played The Heir's First Ride}`. A campaign that builds on an adventure holds one `data.scenes` entry, its opening, with that prerequisite.

Adult players typically meet every other week, which is 26 sessions a year. Players are often absent, and interest fades after six to twelve months. Size a campaign against the calendar before writing it.

| Sessions   | Calendar time at one session a fortnight | Verdict                               |
| ---------- | ---------------------------------------- | ------------------------------------- |
| Up to 13   | Up to 6 months                           | Safe                                  |
| 14 to 19   | 6 to 9 months                            | Workable. Dropout risk is rising      |
| 20 or more | 9 months or more                         | Too long. Split it into two campaigns |

Calendar time is sessions multiplied by two weeks, before cancellations. Cancelled sessions push the real figure later, so treat the table as the best case.

**Mix.** Mostly adventures of one or two sessions, some of three, and very few four-session adventures. Shorter interesting adventures beat longer ones.

**Count.** Six to twelve adventures give players a real sense of accomplishment. Under a twenty-session cap, six to twelve adventures fit only if they average about one and a half to two sessions each. Reaching twelve requires most of them to take one session. Check the arithmetic before promising twelve.

**Each adventure stands alone.** A player who missed the last one must be able to join this one. Carry consequences forward through **Loose threads.** and **World changes.**, never through knowledge only the previous session's players have.

### Producing many

- **Rotate the shape and the climax.** No two adventures in a row share either.
- **Rotate scene kinds.** A session that uses four kinds gives every player a moment.
- **Catalogue by front matter.** Shape, subjects, planned sessions, locations, cast and party make a searchable index. `data.parents` joins adventures into campaigns. An opening prerequisite naming an earlier adventure, and a climax reward naming a later one, join them into a web.
- **Generate, do not retype.** A session budget, a revelation checklist, a clock tracker and a scene map can all be produced from front matter.
- **Build a parts library.** Antagonists with clocks, puzzle cards and contingencies can be reused.
- **One source, several outputs.** Keep each adventure as one markdown note and compile it for print, for a website or for a virtual tabletop.
- **Test cold.** Give a draft to a GM for fifteen minutes, then note every question they ask. Each question is a missing line.
- **Feed outcomes back.** Record which outcome each table reached.

## Validation rules

### Structure and advice

The format is strict about the shape of what is written, and never requires that anything be written. Two tiers check an adventure.

**The structural lint** runs on every compile, as it does for every note. It reads only what is present. A shape fault is an error:

- A present key has its declared shape, and a map holds only its declared keys.
- A scene states its `id`.
- A location, culture, prerequisite, reward or environment entry states a `ref` or a `text`. A cast entry states a `ref`, a `name` or a `text`, and an obstacle a `ref`, a `text` or a `cast`. A subject states a `kind` or a `text`.
- A map entry states a `ref`, a `name` or a `text`, and its `ref` names a map note or an `image`.
- An objective states a `ref` or a `name`. Each `visibility` word is a slug: lowercase letters and digits, joined by hyphens. Objectives nest at most eight levels deep.
- A cast entry's `count` is a whole number from 0 up. In an odds row, a `prob` is a number from 0 to 100, a `period` is a number, and a `unit` is `round`, `minute`, `hour` or `day`.
- A `ref` follows the `[address][#anchor]` grammar, and an Address in a scene list names a note of a type the list takes.
- A scene's culture entry names a culture lore note.

Two of the note's frontmatter ids that share a slug are an error, because a repeated id breaks every `#anchor` that names it. An Address that names no note is a warning, never an error: a missing reference never fails, blocks or slows a build.

No section, list, scene, clock, revelation or cast has to be written, and no list has a minimum count. The keys every note carries are the exception: a shortcode, a name and a description. A deprecated key compiles and is ignored. Where a key sits, such as a `minutes` on the adventure scene, is the report's advice, not the lint's.

**The adventures report** gives advice: what is missing, or what to address. It runs only when someone asks for it with `package-build adventures`. No compile, lint, build or CI job runs it, and an adventure that is only an idea compiles.

### Automatic rules

The report's rules are decided from front matter alone, except V15, V17 and V22. V15 also reads whether the body fills **If it runs long.**, and V17 and V22 read the body's IDs, anchors and links. `--check-body` turns on V17. **Every rule is advisory, permanently.** A finding is a warning. It never fails or blocks a lint, build, pull request, release or deploy, and nothing makes it required. The format stays uniform through writing and review, not through enforcement.

**A rule reads only what the note states.** V01 asks for the note's `shortcode`, `name.full` and `description`, which every note carries. Every other key is optional, and a missing `data` key or an empty list is never a finding. The scene rules apply once the note has scenes, the clock rule once it has clock steps, and the party rules once it has `party.assumes`. No rule reads an order of play into scenes, prerequisites or rewards. A rule that counts, orders or times scenes reads only the playable scenes. An entry on the adventure scene counts as one scene's for the clue and "gives it" rules.

| Rule |     | What it checks                                                                                                                                                                                                  |
| ---- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V01  | W   | Top-level keys are within the closed set. `shortcode`, `name.full` and `description` are present, `type` is `scenario` and `subType` is `adventure`                                                             |
| V02  | W   | The adventure scene's first objective, when it states a `name`, ends in a question mark. A stated `data.shape` is one of the eight, and a stated `data.plannedSessions` is 1 to 4                               |
| V04  | W   | Once playable scenes state roles: exactly one opening and one climax, and at least two middle scenes for each session. IDs are unique. Every stated `session` is within `data.plannedSessions`                  |
| V05  | W   | Every stated scene `kind`, every `leans` value and every `party.assumes` key is from its fixed list, and every `party.assumes` count is a positive whole number                                                 |
| V06  | W   | Every middle scene that states `leans` leans on at least two capabilities                                                                                                                                       |
| V07  | W   | Every suggested lead names a playable scene, never the adventure scene. Once scenes state leads, the opening and every middle scene suggest at least two ways on in hub, web and site shapes, and one otherwise |
| V08  | W   | Once scenes state leads, every middle scene and the climax has a suggested way in from the opening's leads                                                                                                      |
| V09  | W   | The adventure scene's stated `clock` has three to six steps. Every clock step, on any scene, has an `event` and a `sign`                                                                                        |
| V10  | W   | Every objective that a clue reward points at, and every `T` entry, has at least three clue rewards, in at least three different scenes. Every `PZ` obstacle has at least three clue rewards in other scenes     |
| V12  | W   | A stated scene `minutes` is a whole number                                                                                                                                                                      |
| V13  | W   | For each session, likely minutes plus the planning constant are 240 or less                                                                                                                                     |
| V14  | W   | A scene marked `fought: true` has `combatants`, the participants resolved individually, and `minutes` of at least ten times that number                                                                         |
| V15  | W   | With every possible fight fought, a session exceeds 240 minutes, and the body has no filled **If it runs long.** field                                                                                          |
| V16  | W   | Two middle scenes in one session share a kind, or the scenes' `leans` draw on fewer than four capabilities                                                                                                      |
| V17  | W   | With `--check-body`: every frontmatter id has its `### <id> · ` card or its `{#id}` anchor in the body. In an untagged adventure, each clue appears under **Clues.** in the card of its scene                   |
| V19  | W   | No entry's `ref` is empty. YAML reads an unquoted `#anchor` as a comment, which leaves the `ref` empty                                                                                                          |
| V20  | W   | A `#id` ref names an anchor in the note. Something in the adventure gives what a prerequisite's `#id` names. No prerequisite rests on a twist                                                                   |
| V22  | W   | Every handout the body links is a reward in some scene or a cast entry                                                                                                                                          |
| V23  | W   | Every odds row that names a `scene` names a playable scene, keyed area or puzzle id of the adventure                                                                                                            |
| V24  | W   | The note uses no deprecated scenario key. A deprecated key compiles and is ignored, and the finding names what replaces it                                                                                      |
| V25  | W   | At most one scene has `role: adventure`, and it carries none of `kind`, `session`, `minutes`, `combatants`, `fought`, `leans` and `leads`. A playable scene's `environment` holds only `when` and `conditions`  |

For each adventure, the report also prints its session budget and how many entries each list holds. It prints which keys the adventure fills so far, each scene's objectives, each scene's "from cast" figure beside its `combatants`, and each prerequisite naming `#id` with the scenes that give it. That last table is a hint for the GM, such as "S4 needs `#R1`, given in S1, S2 and S3". None of these is a grade.

Plain blockquotes in adventures receive an informational `adventure.v26` finding. The finding identifies text without an explicit player role and does not fail a build.

### Review rules

These need a reader's judgement. A reviewer checks them against the body and reports each finding by rule number, with the ID of the scene, clue or card concerned. Like the automatic rules, they are advice. Each applies to a section the adventure has, and none asks that a section be written.

| Rule | What it checks                                                                                                                                                                                                                               |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R01  | **At a glance** is complete, and is enough to start play on its own                                                                                                                                                                          |
| R02  | **Essentials.** lists exactly three                                                                                                                                                                                                          |
| R03  | **Likely course.** is five sentences at most and depends on no hero choice                                                                                                                                                                   |
| R04  | The antagonist has Who, Wants, Has, Will not and When interfered with. The clock says what advances it and what happens if it runs out                                                                                                       |
| R05  | Every clue is an observation, not a conclusion                                                                                                                                                                                               |
| R06  | Every twist has a **Changes.** line, and no scene, clue or outcome depends on a twist being found                                                                                                                                            |
| R07  | Every scene card has the fields its role suggests, and none its role does not use (see [Fields by scene role](#fields-by-scene-role))                                                                                                        |
| R08  | Every middle scene has at least two ways through, leaning on different capabilities, each with a price                                                                                                                                       |
| R09  | Going well and going badly differ, and both continue play                                                                                                                                                                                    |
| R10  | Every obstacle can be beaten and can be failed                                                                                                                                                                                               |
| R11  | The climax has Usable, Opposition, Advantages earned, Costs carried, If the heroes lose and If it comes early                                                                                                                                |
| R12  | Every puzzle has Guards, Solution, three clues elsewhere, three hints, Bypass and price, and A wrong answer                                                                                                                                  |
| R13  | Contingencies has rows for Stalled, Too easy and Too hard, and each passes the outside-rescue test                                                                                                                                           |
| R14  | The obstacle table has a row for every middle scene, puzzle and the climax, and every capability in `party.assumes` has a short and a strong line                                                                                            |
| R15  | No gate on the main path needs gear or a specialist the adventure has not supplied                                                                                                                                                           |
| R16  | Outcomes has Success, Mixed, Failure and Walked away                                                                                                                                                                                         |
| R17  | Every cast card has Looks, Manner, Wants and Knows, and its subject appears in a scene. There are at most seven for each session                                                                                                             |
| R18  | Nothing tells the heroes what to choose, feel or say                                                                                                                                                                                         |
| R19  | Rules numbers (difficulty levels, modifiers and stat values) appear only in the rules appendix. Counts of people, days and distances are fiction                                                                                             |
| R20  | Player text is in `.readaloud` or `.handout` blocks, alerts speak only to the GM, and no player block gives away a spoiler                                                                                                                   |
| R21  | An adventure longer than one session names a break point for every session but the last, and every session settles something                                                                                                                 |
| R22  | The body agrees with the front matter                                                                                                                                                                                                        |
| R23  | The note names a campaign adventure or one-shot. A one-shot can be played in any order, has few prerequisites and a visible, durable reward, and names related campaigns outside `data.parents`. A campaign lists its adventures in its body |

## Glossary

| Term         | Meaning                                                                             |
| ------------ | ----------------------------------------------------------------------------------- |
| Adventure    | A scenario of one to four sessions with one goal                                    |
| Advantage    | Something won in a middle scene that helps at the climax                            |
| Antagonist   | The person, group or force opposing the goal                                        |
| Campaign     | A series of adventures with a shared goal, under twenty sessions                    |
| Clock        | The antagonist's steps if nobody interferes, which the GM may speed up or slow down |
| Clue         | An observation that supports a revelation                                           |
| Combatant    | A participant in a fight whom the GM resolves individually                          |
| Contingency  | Reserve material brought out under a stated condition of the table                  |
| Cost         | Something lost in a middle scene that hinders at the climax                         |
| Essentials   | The three things that must stay true                                                |
| Lead         | A suggested next scene, or a clue or a hint that points to one                      |
| Obstacle     | Something the party overcomes in a scene: an encounter, a puzzle, a twist           |
| Prerequisite | What a scene is built on, given to the GM as a hint                                 |
| Ledger       | The running list of advantages and costs                                            |
| Price        | What a way through, a bypass or a hint costs: time, resources, exposure or position |
| Proficient   | Trusted by the table to handle a capability, in the GM's judgment                   |
| Revelation   | A fact the players need to learn                                                    |
| Reward       | What the party gains in a scene, a clue included                                    |
| Session      | Four hours of play                                                                  |
| Shape        | How the middle of the adventure is organized                                        |
| Sign         | What the players perceive when a clock step happens                                 |
| Twist        | A revelation that changes what the players want                                     |
| Way through  | One example of how an obstacle can be overcome                                      |

## References

This guide presents one recommended method. It draws on the following sources, all read on 30 December 2026.

**Adventure structure**

- Four, Johnn. [Roleplaying Tips Newsletter #156](https://roleplayingtips.com/rptn/rpt156-6-methods-making-dungeons-interesting/). Roleplaying Tips.
- The Angry GM. ["Angry's Impossible Adventure Checklist."](https://theangrygm.com/angrys-impossible-adventure-checklist/)
- The Angry GM. ["How to Code a Scene."](https://theangrygm.com/how-to-code-a-scene/)
- The Angry GM. ["The Shape of Adventure."](https://theangrygm.com/the-shape-of-adventure/) 11 November 2015.
- The Angry GM. ["Breaking the Jell-O Mold: Open Adventure Design."](https://theangrygm.com/breaking-the-jell-o-mold) 30 December 2015.
- The Angry GM. ["Narrative Structure for Morons."](https://theangrygm.com/narrative-structure-for-morons/) 23 May 2018.
- Laws, Robin D. ["Core Vs. Alternate Scenes."](https://pelgranepress.com/2021/05/17/core-vs-alternate-scenes/) Pelgrane Press, 17 May 2021.
- Burn After Running. ["Prep Techniques: The 5-Room Non-Dungeon."](https://burnafterrunningrpg.com/category/uncategorized/prep-techniques/)

**Situations, clues and railroading**

- Alexander, Justin. ["Don't Prep Plots."](https://thealexandrian.net/wordpress/4147/roleplaying-games/dont-prep-plots) The Alexandrian, 23 March 2009.
- Alexander, Justin. ["Node-Based Scenario Design, Part 2: Inverting the Three Clue Rule."](https://thealexandrian.net/creations/misc/node-design/node-design2.html) The Alexandrian.
- Alexander, Justin. [Post on running from a revelation list.](https://thealexandrian.net/?p=1853) The Alexandrian.
- Alexander, Justin. ["Is Node-Based Design Prepping a Plot?"](https://thealexandrian.net/?p=53341) The Alexandrian, 22 February 2026.
- Alexander, Justin. ["The Railroading Manifesto."](https://thealexandrian.net/?p=36900) The Alexandrian, 13 March 2015.
- Alexander, Justin. ["The Art of Pacing."](https://thealexandrian.net/wordpress/31509/roleplaying-games/the-art-of-pacing) The Alexandrian, 15 July 2013.

**Clocks and low-prep methods**

- Shea, Michael E. ["The Eight Steps of the Lazy DM: 2023 Review."](https://slyflourish.com/eight_steps_2023.html) Sly Flourish, 23 October 2023.
- Shea, Michael E. ["Looking Back on Dungeon World Fronts."](https://slyflourish.com/looking_back_on_fronts.html) Sly Flourish, 16 May 2016.
- ["Fronts."](https://a-dungeon-world.fandom.com/wiki/Fronts) A Dungeon World Wiki, reproducing the Dungeon World rules text.
- Evil Hat Productions. [Monster of the Week Revised Keeper Reference Sheets](https://evilhat.com/wp-content/uploads/2022/01/Monster-of-the-Week-Revised-Keeper-Reference-Sheets.pdf) (PDF).

**Page format and usability**

- Alexander, Justin. ["The Art of the Key, Part 2: The Essential Key."](https://thealexandrian.net/wordpress/35201/roleplaying-games/the-art-of-the-key-part-2-the-essential-key) The Alexandrian, 21 May 2014.
- Alexander, Justin. ["Universal NPC Roleplaying Template."](https://thealexandrian.net/?p=37916) The Alexandrian, 11 October 2015.
- Norman, Gavin. ["The Hole in the Oak: Layout Preview."](https://www.goodreads.com/author/show/16187767.Gavin_Norman/blog?page=2) Author blog, 5 July 2019.
- EN World forum. ["Best practices for easy-to-run modules."](https://www.enworld.org/threads/best-practices-for-easy-to-run-modules.716252/)
- EN World forum. ["What's the problem with five room dungeons?"](https://www.enworld.org/threads/whats-the-problem-with-five-room-dungeons.694687/)

**Not from a source page.** Plant and payoff, suspense over surprise, "yes, and", and the yes-but and no-and pattern are standard craft terms from theatre, film and fiction, used here from general knowledge. The shapes table, the four prices, the safety valves, the puzzle rules, the outside-rescue test, the party-fit method and the body format are this guide's own synthesis. The session, adventure and campaign limits, the combat estimate and the front-matter schema are house rules of this collection.
