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

To start an adventure, copy the note below into the package's content directory and save it as a Markdown file. Then follow the guide's [authoring procedure](adventures.md#authoring-procedure). The comments in the front matter and the body explain each part. No section or key has to be written. Like every other note, the note carries a shortcode, a name and a description, and a scene that is written carries an `id`. Delete the comments when you are done.

Name the adventure as a **campaign adventure** or a **one-shot** in its prose. A one-shot has few prerequisites and a visible, durable reward the party can take away. A campaign adventure may reward clues, standing, debts or access. A campaign adventure lists its campaign in `data.parents`, and the campaign lists its adventures in its body. A one-shot leaves `data.parents` empty and may name related campaigns in its prose.

A package that adopts the guide can keep its own copy of this note with its own tags, pack folder and prose rules. Its adventures then start from that copy.

```markdown
---
# Copy into the package's content directory, where its adventure notes live.
# Fill in the shortcode before the note can compile: lowercase letters and
# digits, with no hyphen.
shortcode: ""
name:
  full: Adventure Title
type: scenario
subType: adventure
description: One sentence that would sell this adventure to a game master.
tags: [gm] # marks the note as GM material and gives it every generated view; add the package's own tags
data:
  # No key here has to be written: an outline may hold only the adventure
  # scene's cast. A scene that is written carries an id.
  packFolder: adventures # the pack the package routes adventures to
  # the page's hero image: an image Address, cut to 1792 x 768, or none
  banner: image-shortcode
  parents: [] # the campaign a campaign adventure belongs to
  shape: hub # hub | gauntlet | web | site | countdown | siege | heist | journey
  plannedSessions: 1 # 1 to 4 sessions of four hours, as planned; play may differ
  # what sorts of things the adventure has, for search; kind is any word
  subjects:
    - { kind: intrigue }
    - { kind: violence, text: One line of detail }
  party:
    archetypes: [] # the archetypes the hooks are written for
    # proficient characters the design assumed, per capability; a capability left out is 0
    # combat | healing | stealth | social | lore | travel
    assumes: { combat: 2, social: 2, lore: 1 }
  # Scenes are hints, not a script: play them in any order, skip or replace them.
  # leads are suggested next scenes, never a required path.
  # Each list entry is {id, ref, text, condition}; an obstacle adds kind, cast, odds and without.
  # Every text is GM-facing: the GM decides what players learn. Players see objectives
  # by their visibility, and the handout blocks or notes that rewards name in ref.
  # A ref is [address][#anchor]; quote a ref that starts with #, as "#R1".
  # A cast entry is {ref, name, text, role, count}: name is what the GM calls them,
  # count how many are present (0, 1, 2 and up); a vague number goes in text.
  # An entry with only text and role is a person or group with no note.
  scenes:
    # SX stands for the whole adventure. It is never played, so it has no kind,
    # session, minutes, combatants, fought, leans or leads.
    - id: SX
      title: Adventure Title
      role: adventure
      # What the adventure is for, as a quest log lists it. The first objective names the
      # adventure's question. visibility lists who sees an objective besides the GM:
      # player is any player, other words are classes of players; empty or absent, a spoiler for the GM alone.
      # notes follow the visibility; gmnotes are for the GM alone. Achieving one is the GM's call.
      objectives:
        - { name: Will the heroes ...?, visibility: [player] }
        - id: R1
          name: What the players need to learn
          notes: What the players know they are looking for
          gmnotes: The answer, for the GM
          visibility: [player]
          rewards: [{ ref: lore-shortcode, text: The handout the answer gives }]
          objectives: # sub-objectives, in the same shape
            - { name: A step toward it, visibility: [player] }
      # every person, group or force that matters across the adventure;
      # a bare shortcode names a being, any other type is typed
      # role: protagonist | patron | ally | antagonist | rival | neutral | split | victim | witness | informant | bystander
      cast:
        - { ref: being-shortcode, role: antagonist, text: One line on their part }
        - { ref: affiliation-shortcode, role: split, text: Which part takes which side }
        - { name: A group with no note, role: ally, count: 4 }
        - { text: A role label with no being note, role: rival }
      # role: start | scene | destination | route | refuge | lair | area | background
      locations:
        - { ref: place-shortcode, role: start }
        - { id: P1, text: Place title, role: area } # a keyed place with no note of its own
      cultures: [] # - {ref: lore-shortcode, role: host}
      prerequisites: [] # what the whole adventure needs, earlier adventures included
      # what the party can gain in any scene; a handout reward names its
      # block anchor, or a separate lore note (subType handout, tagged printable)
      rewards:
        - { ref: lore-handout-shortcode, text: The letter the party may find }
      # the map of the whole adventure: a map note, or an image for a plain picture
      maps:
        - { id: M1, ref: map-shortcode, name: The region, text: What the GM uses it for }
      # what can arise in any scene; an obstacle with odds is a random encounter:
      # prob is a percent each period of period units (round | minute | hour | day),
      # and a row with no scene applies to every playable scene
      obstacles:
        - id: wolves
          kind: encounter
          text: One line on the encounter
          cast: [{ ref: being-shortcode, name: What the GM calls them, count: 6 }]
          odds:
            - { scene: S2, prob: 10, period: 1, unit: hour, text: Only at night }
      # The antagonist's clock is a plan the GM may speed up, slow down, skip steps of or reorder.
      # day and time are the plan's defaults, not promises.
      clock:
        - event: What the antagonist does first
          sign: What the players perceive
        - event: What the antagonist does second
          sign: What the players perceive
        - event: What the antagonist does third
          sign: What the players perceive
      # where and when: region, when, travel, layouts, conditions, world, languages, economy
      environment: {}
    # kind is optional on the opening and the climax: the role says what they are
    - id: S0
      title: Opening title
      role: opening
      kind: investigation
      session: 1
      minutes: 20
      leads: [S1, S2, S3]
      prerequisites: [] # what the first scene needs
      rewards:
        - { id: C1, ref: "#R1", text: Observation }
        - { id: C4, ref: "#T1", text: Observation }
        - { ref: "#PZ1", text: A clue to the puzzle's solution }
    - id: S1
      title: Scene title
      role: middle
      kind: confrontation
      session: 1
      minutes: 45 # the scene's minutes cover its obstacles
      combatants: 4 # participants resolved individually; a unit or crowd counts as 1 to 3
      leans: [combat, social]
      leads: [S2, S3]
      obstacles:
        - {
            id: PZ1,
            kind: puzzle,
            ref: "#P1",
            text: Puzzle title,
            without: The bypass and its price,
          }
      rewards:
        - { id: C2, ref: "#R1", text: Observation }
        - { id: C5, ref: "#T1", text: Observation }
    - id: S2
      title: Scene title
      role: middle
      kind: negotiation
      session: 1
      minutes: 30
      leans: [social, lore]
      leads: [S3, S1]
      rewards:
        - { id: C6, ref: "#T1", text: Observation }
        - { ref: "#PZ1", text: A clue to the puzzle's solution }
    - id: S3
      title: Scene title
      role: middle
      kind: dilemma
      session: 1
      minutes: 30
      leans: [stealth, travel]
      leads: [SC, S1]
      obstacles:
        - { id: T1, kind: twist, text: "What would change their minds, and what it changes" }
      rewards:
        - { id: C3, ref: "#R1", text: Observation }
        - { ref: "#PZ1", text: A clue to the puzzle's solution }
      # a scene's own countdown, and its own when and conditions
      clock:
        - { event: What happens if the party waits, sign: What the players perceive }
      environment: { conditions: { weather: One line } }
    - id: SC
      title: Climax title
      role: climax
      kind: confrontation
      session: 1
      minutes: 80
      combatants: 8 # the report's "from cast" figure: the obstacle cast counts plus four heroes
      fought: true
      leans: [combat, social]
      prerequisites:
        - { ref: "#R1", text: The climax needs the revelation }
      obstacles:
        # a planned encounter: its cast, one entry per part of the group
        - id: raid
          kind: encounter
          text: One line on the encounter
          without: What happens if the party cannot overcome it
          cast:
            - { ref: being-shortcode, name: The leader, role: leader, count: 1 }
            - { ref: being-shortcode, name: The archers, role: archer, count: 1 }
            - { ref: being-shortcode, name: The fighters, role: fighter, count: 2 }
      rewards:
        - { text: What the heroes gain, condition: The heroes succeed }
---

<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

<!--
How to use this template
- The adventure is a structure to help the GM. Any scene, obstacle, prerequisite or reward may be moved, swapped, skipped or replaced.
- Fill in the front matter first. It holds the structure. The body holds the words.
- Keep the draft tag while the adventure has holes. Track a problem in the issue tracker, or write it in the prose where the GM must know of it.
- For each section you use, the second-level heading, the ID formats and the field labels shown here are recommended. The report and the GM find each part by them, and nothing breaks when one differs. Any field may be deleted.
- Everything is a spoiler for players, except `.readaloud` and `.handout` blocks, which are player-facing. Plain blockquotes remain supported as player text; use explicit player blocks for new text. An alert (> [!TIP], > [!WARNING], > [!IMPORTANT], > [!NOTE]) speaks to the GM.
- The page title comes from name.full, so the body opens at At a glance.
- Follow the package's own rules for names, links and prose.
- Each scene card has the fields its role suggests, as the guide's Fields by scene role table sets out. Delete a field you do not use.
- Delete these comments when you are done.
- Budget: about 3,000 words for one session, plus 1,500 for each further session. The budget counts body prose only: not the front matter, the rules appendix, tables, ids or anything generated from the front matter.
- An adventure may invent its situation: the plan, the clues, unnamed people and counts. It never changes or adds a fact about an existing named note.
-->

## At a glance

<!-- The build adds Where and when, Objectives and Requires here, from the adventure scene SX. Write Where and when yourself only when SX has no environment and no start location. -->

**Kind.** Campaign adventure, with its campaign; or one-shot, with any related campaigns.

**Goal.** The question the adventure scene's first objective names.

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

<!-- Write the pair for every capability in data.party.assumes. Add a Strong in line for a capability assumed at 0 only where a strong party would break a scene. For a capability whose line is not written here, the build adds a Short on or Strong in line with the thresholds and the scenes that lean on it, and leaves the advice to you. -->

**Short on social.** What help to supply when the party has fewer proficient characters than the design.

**Strong in social.** What to add when the party has two or more above the design: opposition, clock steps, or advantages the climax needs.

<!-- The build adds the obstacle table here, from each scene's obstacles, leans and without. -->

## Time budget

<!-- The minutes are in the front matter. The build adds a table here with each session's likely and worst-case minutes, once a scene states its minutes. Say here what numbers cannot. The planning constant covers recap, breaks, table talk and aftermath. A filled If it runs long line quiets the report's worst-case warning. -->

**If it runs long.** What to cut or shorten first.

<!-- For two or more sessions, one line per session but the last:
**Break after session 1.** The turn to stop on.
-->

## Hooks

<!-- Pulls on names the person or offer that delivers the hook, such as a reeve's summons or a merchant's purse. -->

| Hook     | Pulls on | Tells them | Hides |
| -------- | -------- | ---------- | ----- |
| Duty     |          |            |       |
| Gain     |          |            |       |
| Personal |          |            |       |

## Antagonist

**Who.** A person, a group or a force: each cast entry with role `antagonist`, on the adventure scene SX.

**Wants.** One aim.

**Has.** People, places, tools and leverage. Anything used later must be listed here.

**Will not.** The line they will not cross, or what makes them stop.

**When interfered with.** The default reaction.

### Clock

<!-- The build adds the clock table here, from the SX scene's clock. Three to six steps. The clock is a plan the GM may speed up, slow down, skip steps of or reorder. Its steps say what happens as pressure rises, not when. Players see a countdown's public deadlines, and the antagonist's steps only through their signs. -->

**Advances.** What moves the clock: in-world time, a time price, or both.

**If it runs out.** What happens, on the antagonist's terms.

## Revelations

<!--
R entries are what the players need to learn. T entries are twists.
Each clue is an observation, never a conclusion. Three clues or more for each entry, in three different scenes.
In the front matter, R1 is an objective, and a prerequisite whose ref is "#R1" marks the scene that needs it.
T1 is an obstacle of kind twist, and each clue is a reward whose ref names its entry.
The build adds the revelation map and the clue index here, from those rewards.
-->

### R1 · What the players need to learn

What the GM needs to know about it, beyond its clues.

### T1 · What would change their minds

**Changes.** What this changes about the players' choice.

## Opening

<!-- The build adds Objectives, Needs, Obstacles, Gives, Maps, Clock and Random encounters lines under each card heading, from the scene's front matter. Objectives with visibility player make up the Player objectives list. -->

### S0 · Opening title

**Question.** What this scene decides.

**Starts with.** Something already happening.

> **At a glance.** What they see, hear and smell first. Key things in **bold**. Two sentences.

**On a closer look.** What an ordinary search or a sensible question turns up.

**Hidden.** Optional. What takes effort, skill or the right idea.

**Who is here.** Cast IDs, what each wants, and what each is doing as the heroes arrive.

**Pressure.** Optional. What makes waiting costly.

**Clues.** C1, C4

**Leads.** Suggested next scenes. S1: why. S2: why. S3: why.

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

<!-- Optional. Delete this section if there are none. Give a puzzle on the main path a bypass. -->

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

**A wrong answer.** What it does: a cost, an alert or a change to the room.

## Contingencies

<!--
Write each row to pass the outside-rescue test: planted, motivated, partial, priced, and the heroes act last.
Avoid using "Too easy" to cancel a clever plan.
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

<!-- The build adds Rewards and Loose threads here, from the climax's rewards, and At any point from the SX scene's. -->

## Cast

<!-- The build adds the cast roster here. Seven cards at most for each session. Only people who appear. A card may name a role with no being note, as ### N2 · The senior grain factor. -->

### N1 · [[being-shortcode|Name]], role

**Looks.** One detail.

**Manner.** One habit of speech or movement.

**Wants.** What they are after, and how far they will go.

**Knows.** Clue IDs and anything else they can tell.

**Secret.** Optional.

**Found.** Scene or place IDs.

## Places

<!-- Recommended for the site shape. Otherwise optional. Delete if unused. The build adds the SX scene's maps here, and each keyed area's random encounters under its card. -->

### P1 · Place title

> **At a glance.** What they see, hear and smell first.

**On a closer look.** What an ordinary search turns up.

**Hidden.** What takes effort, skill or the right idea.

**Exits.** Where it connects.

**Clues.** None.

## Rules appendix

Stat blocks, difficulty numbers, treasure values and the numbers of any crowd-fight procedure go here, and nowhere else. A rules number is a difficulty level, a modifier or a stat value. Counts of people, days and distances are fiction, and the body may mention them. Name each opponent and link its being note, whose compiled Actor carries its stat block.

<!-- Add Playtest after the adventure is first run at a table.
## Playtest

The date, the table's size, the party's makeup, the scenes covered, the difficulty as played, and what the party did that the adventure did not foresee.
-->

## See Also

[[place-shortcode|Place Name]]
: what it is
```
