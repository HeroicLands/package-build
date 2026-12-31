---
shortcode: advtemplate
name: { full: "Adventure note template" }
description: A blank adventure scenario note that follows the Adventure Authoring Guide.
type: doc
subType: reference
texinfo:
  parent: homepage-root
  after: [advauthguide]
  before: [guidespacks]
---

<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Adventure note template

This page holds a blank adventure note that follows the [Adventure Authoring Guide](adventures.md). The note is system- and package-neutral.

To start an adventure, copy the note below into the package's content directory and save it as a Markdown file. Then follow the guide's [authoring procedure](adventures.md#authoring-procedure). The comments in the front matter and the body explain each part. Delete the comments once every field is filled.

A package that adopts the guide can keep its own copy of this note with its own tags, pack folder and prose rules. Its adventures then start from that copy.

```markdown
---
# Copy into the package's content directory, where its adventure notes live.
# The empty shortcode keeps an unfilled copy from compiling: write lowercase
# letters and digits, with no hyphen.
shortcode: ""
name:
  full: Adventure Title
type: scenario
subType: adventure
description: One sentence that would sell this adventure to a game master.
tags: [gm] # marks the note as GM material; add the package's own tags
data:
  packFolder: adventures # the pack the package routes adventures to
  parents: [] # the campaign this adventure sits within
  locations: []
  cultures: []
  cast: []
  factions: []
  lore: [] # handouts and lore notes
  items: []
  follows: [] # scenarios that should be played first
  party:
    archetypes: [] # the archetypes the hooks are written for
    # proficient characters the design assumed, per capability; a capability left out is 0
    # combat | healing | stealth | social | lore | travel
    assumes: { combat: 2, social: 2, lore: 1 }
  leads: [] # scenarios this one's loose threads point to
  antagonists: [] # Addresses of the beings or affiliations opposing the goal
  goal: Will the heroes ...?
  shape: hub # hub | gauntlet | web | site | countdown | siege | heist | journey
  genres: []
  sessions: 1 # 1 to 4 sessions of four hours
  overhead: 30 # minutes per session for recap, breaks and aftermath
  tone: []
  themes: []
  content: []
  scenes:
    - {
        id: S0,
        title: Opening title,
        role: opening,
        kind: investigation,
        session: 1,
        minutes: 20,
        leads: [S1, S2, S3],
      }
    - {
        id: S1,
        title: Scene title,
        role: middle,
        kind: confrontation,
        session: 1,
        minutes: 30,
        combatants: 6, # participants resolved individually; a unit or crowd counts as 1 to 3
        leans: [combat, social],
        leads: [S2, S3],
      }
    - {
        id: S2,
        title: Scene title,
        role: middle,
        kind: negotiation,
        session: 1,
        minutes: 30,
        leans: [social, lore],
        leads: [S3, S1],
      }
    - {
        id: S3,
        title: Scene title,
        role: middle,
        kind: dilemma,
        session: 1,
        minutes: 30,
        leans: [stealth, travel],
        leads: [SC, S1],
      }
    - {
        id: SC,
        title: Climax title,
        role: climax,
        kind: confrontation,
        session: 1,
        minutes: 80,
        combatants: 8,
        fought: true,
        leans: [combat, social],
      }
  puzzles: [] # - {id: PZ1, title: Puzzle title, at: S1, session: 1, minutes: 15}
  areas: [] # - {id: P1, title: Place title}   keyed places with no note of their own
  clock:
    - event: What the antagonist does first
      sign: What the players perceive
    - event: What the antagonist does second
      sign: What the players perceive
    - event: What the antagonist does third
      sign: What the players perceive
  # clue kind: object | witness | document | behavior | absence | consequence
  revelations:
    - id: R1
      kind: must
      clues:
        - { id: C1, at: S0, kind: object }
        - { id: C2, at: S1, kind: witness }
        - { id: C3, at: S3, kind: consequence }
    - id: T1
      kind: twist
      clues:
        - { id: C4, at: S0, kind: behavior }
        - { id: C5, at: S1, kind: document }
        - { id: C6, at: S2, kind: witness }
  # facts still missing and places that disagree; the body marks each with []{#id}
  # kind: missing | conflict
  gaps: [] # - {id: rivalnm, kind: missing, text: The rival has no name}
---

<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

<!--
How to use this template
- Fill in the front matter first. It holds the structure. The body holds the words.
- Record a missing fact or a conflict as an entry in data.gaps, not as a marker in the prose. Put its anchor, such as []{#rivalnm}, where the problem shows in the body.
- For each section you use, keep its second-level heading and its ID formats exactly as written. Keep the label of every field you retain. An optional field may be deleted.
- Everything is for the GM only, except plain blockquotes, which are player-facing. An alert (> [!TIP], > [!WARNING], > [!IMPORTANT], > [!NOTE]) speaks to the GM.
- The page title comes from name.full, so the body opens at At a glance.
- Follow the package's own rules for names, links and prose.
- Each scene card has the fields its role requires, as the guide's Fields by scene role table sets out. Delete an optional field you do not use.
- Delete these comments when you are done.
- Budget: about 3,000 words for one session, plus 1,500 for each further session.
-->

## At a glance

**Goal.** The question in `data.goal`.

**Where and when.** Place and season, in a phrase.

**The truth.** What is really going on. 100 words at most.

**Likely course.** Five sentences at most. A forecast, not a script. It must not depend on any one hero choice.

**Essentials.**

1. First thing that must stay true.
2. Second thing that must stay true.
3. Third thing that must stay true.

**Theme.** A question the players answer through play.

**Motifs.** Three images, sounds or objects to reuse.

**Stakes.** If they succeed: ... If they fail: ... Why now: ...

**Left open.**

- A question play will answer.
- Ask one player: a question that ties a real character to the situation.

## Party fit

**Built for.** One sentence in capability words. Name the kind of travel if it matters.

**Requires.** Hard conditions that are not capabilities, and what breaks without them. Or "None."

<!-- Repeat the pair for every capability in data.party.assumes. Add a Strong in line for a capability assumed at 0 only where a strong party would break a scene. -->

**Short on social.** What help to supply when the party has fewer proficient characters than the design.

**Strong in social.** What to add when the party has two or more above the design: opposition, clock steps, or advantages the climax needs.

<!-- One row for every middle scene, puzzle and the climax. -->

| Obstacle        | Leans on                 | Without it                  |
| --------------- | ------------------------ | --------------------------- |
| S1 Scene title  | capability or capability | What happens, and its price |
| SC Climax title | capability or capability | What happens, and its price |

## Time budget

<!-- The minutes are in the front matter. Say here what numbers cannot. -->

**If it runs long.** What to cut or shorten first.

<!-- For two or more sessions, one line per session but the last:
**Break after session 1.** The turn to stop on.
-->

## Hooks

| Hook     | Pulls on | Tells them | Hides |
| -------- | -------- | ---------- | ----- |
| Duty     |          |            |       |
| Gain     |          |            |       |
| Personal |          |            |       |

## Antagonist

**Who.** A person, a group or a force.

**Wants.** One aim.

**Has.** People, places, tools and leverage. Anything used later must be listed here.

**Will not.** The line they will not cross, or what makes them stop.

**When interfered with.** The default reaction.

### Clock

<!-- The same steps as data.clock. Three to six. -->

| Step | What happens | Sign the players see |
| ---- | ------------ | -------------------- |
| 1    |              |                      |
| 2    |              |                      |
| 3    |              |                      |

**Advances.** What moves the clock: in-world time, a time price, or both.

**If it runs out.** What happens, on the antagonist's terms.

## Revelations

<!--
R entries are what the players must learn. T entries are twists.
Each clue is an observation, never a conclusion: "- **C1** (S0) What is seen, heard or found."
Three clues or more for each entry, in three different places.
-->

### R1 · What the players must learn

- **C1** (S0) Observation.
- **C2** (S1) Observation.
- **C3** (S3) Observation.

### T1 · What would change their minds

- **C4** (S0) Observation.
- **C5** (S1) Observation.
- **C6** (S2) Observation.

**Changes.** What this changes about the players' choice.

## Opening

### S0 · Opening title

**Question.** What this scene decides.

**Starts with.** Something already happening.

> **At a glance.** What they see, hear and smell first. Key things in **bold**. Two sentences.

**On a closer look.** What an ordinary search or a sensible question turns up.

**Hidden.** Optional. What takes effort, skill or the right idea.

**Who is here.** Cast IDs, what each wants, and what each is doing as the heroes arrive.

**Pressure.** Optional. What makes waiting costly.

**Clues.** C1, C4

**Leads.** S1: why. S2: why. S3: why.

## Scenes

<!-- One card for each middle scene. Give each a different kind. A fight against a large force states how the GM resolves the crowd, such as units with a morale or numbers track, or a clock. -->

### S1 · Scene title

**Question.** What this scene decides. When it is answered, the scene is over.

> **At a glance.** What they see, hear and smell first.

**On a closer look.** What an ordinary search or a sensible question turns up.

**Hidden.** What takes effort, skill or the right idea.

**Who is here.** Cast IDs, what each wants, and what each is doing as the heroes arrive.

**Pressure.** What makes waiting costly.

**Clues.** C2, C5

**Ways through.**

<!-- At least two, leaning on different capabilities: combat, healing, stealth, social, lore or travel. Each has a price: time, resources, exposure or position. They are examples. Any plan that would work, works. -->

1. One way (capability; price).
2. Another way (capability; price).

**If it goes well.** The advantage carried to the climax.

**If it goes badly.** The cost carried to the climax, and how play continues.

**Leads.** S2: why. S3: why.

**If skipped.** Where this scene's clues and function move to.

## Puzzles

<!-- Optional. Delete this section if there are none. A puzzle is never the only way on. -->

### PZ1 · Puzzle title

**Guards.** What it protects: a shortcut, an advantage or a treasure.

**Solution.** The intended answer, and the other answers to accept.

**Clues elsewhere.**

1. A clue to the solution, and where it is.
2. A second.
3. A third.

**Hints.**

1. A nudge, and what buys it.
2. A narrowing, and what buys it.
3. All but the answer, and what buys it.

**Bypass and price.** The way round, and what it costs.

**A wrong answer.** What it does. Never "nothing".

## Contingencies

<!--
Each row must pass the outside-rescue test: planted, motivated, partial, priced, and the heroes act last.
Never use "Too easy" to cancel a clever plan.
-->

| When     | Trigger                             | What comes out                                   | Planted in | Price or limit |
| -------- | ----------------------------------- | ------------------------------------------------ | ---------- | -------------- |
| Stalled  | No new lead for ten minutes of play | A clue comes to them, or someone needs something | Scene ID   |                |
| Too easy |                                     | A reserve already listed under Has               | Scene ID   |                |
| Too hard |                                     | Help from someone already in the world           | Scene ID   |                |

## Climax

### SC · Climax title

**Question.** What the adventure decides.

> **At a glance.** What they see, hear and smell first.

**On a closer look.** Optional. What an ordinary search or a sensible question turns up.

**Hidden.** Optional. What takes effort, skill or the right idea.

**Usable.** Three things in the place the heroes can turn to their purpose.

**Who is here.** Cast IDs, what each wants, and what each is doing as the heroes arrive.

**Opposition.** What they want, short of killing, and what makes them break off.

**Advantages earned.** One for each middle scene that can go well.

**Costs carried.** One for each middle scene that can go badly.

**If the heroes lose.** Captured, robbed, driven off or left for dead, and how play continues.

**If it comes early.** How it differs if the heroes arrive before the clock runs down.

## Outcomes

**Success.** What happens.

**Mixed.** What happens.

**Failure.** What happens.

**Walked away.** What happens if the heroes leave it alone.

**World changes.** What is different afterwards.

**Rewards.** What the heroes gain.

**Loose threads.** Hooks for later adventures.

## Cast

<!-- Seven cards at most for each session. Only people who appear. -->

### N1 · [[being-shortcode|Name]], role

**Looks.** One detail.

**Manner.** One habit of speech or movement.

**Wants.** What they are after, and how far they will go.

**Knows.** Clue IDs and anything else they can tell.

**Secret.** Optional.

**Found.** Scene or place IDs.

## Places

<!-- Required for the site shape. Otherwise optional. Delete if unused. -->

### P1 · Place title

> **At a glance.** What they see, hear and smell first.

**On a closer look.** What an ordinary search turns up.

**Hidden.** What takes effort, skill or the right idea.

**Exits.** Where it connects.

**Clues.** None.

## Rules appendix

Stat blocks, difficulty numbers, treasure values and the numbers of any crowd-fight procedure go here, and nowhere else. Name each opponent and link its being note, whose compiled Actor carries its stat block.

<!-- Add Playtest after the adventure is first run at a table.
## Playtest

The date, the table's size, the party's makeup, the scenes covered, the difficulty as played, and what the party did that the adventure did not foresee.
-->

## See Also

[[place-shortcode|Place Name]]
: what it is
```
