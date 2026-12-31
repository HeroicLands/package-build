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

An adventure is a `scenario` note of subtype `adventure`. The neutral template is on the [Adventure note template](adventure-template.md) page, as a note to copy. A content package that adopts this guide gives its own specifics in its own documentation: where adventure notes live, their tags and pack folder, its prose rules, and any older outline its adventures move from. The package's `adventures` configuration section turns on the advisory `package-build adventures` report described in [Validation rules](#validation-rules).

**IDs.** Every part that is referred to elsewhere has a short ID. IDs are unique within one adventure.

| ID             | Names                                         | Example                             |
| -------------- | --------------------------------------------- | ----------------------------------- |
| `S0`           | The opening scene                             | `S0 · The cut rope`                 |
| `S1`, `S2` ... | Middle scenes                                 | `S2 · The camp`                     |
| `SC`           | The climax                                    | `SC · The drowned chapel`           |
| `R1` ...       | A revelation the players must reach           | `R2 · Odo is at the chapel`         |
| `T1` ...       | A twist: a revelation that changes the choice | `T1 · The reeve wants him silenced` |
| `C1` ...       | A clue                                        | `C5`                                |
| `PZ1` ...      | A puzzle or riddle                            | `PZ1 · The mud map`                 |
| `N1` ...       | A named person or group in the cast           | `N3 · Maud, eel-fisher`             |
| `P1` ...       | A keyed place                                 | `P4 · The Throat`                   |

**Visibility.** Everything in an adventure file is for the GM only, with one exception. Text in a plain blockquote (a line starting with `>`) is player-facing. The GM may read or paraphrase it when the moment arrives. An alert, a blockquote that opens with a marker such as `> [!TIP]`, is a note to the GM and is not player-facing. The `gm` tag on the note is what marks it as GM material on the site and in the book, so an adventure holds no secret blocks.

**Structure and words.** Front matter holds the structure: IDs, kinds, links, counts and minutes. The body holds the words. Tools read the structure from front matter only, so anything that must be searched, checked or turned into structured data has a front-matter field. Where a fact appears in both, front matter is authoritative.

**Gaps.** A gap is a fact the adventure still lacks, or two places in the note that disagree. Each gap is an entry in `data.gaps` with an `id`, a `kind` and a one-line `text`. The `kind` is `missing` or `conflict`. The `id` is a short lower-case slug. No other gap, scene, puzzle, area, revelation, clue or heading in the note uses it. An anchor with that id marks the place in the body where the problem shows. It wraps the words concerned, or stands empty where there are none:

```markdown
---
data:
  gaps:
    - { id: badgnm, kind: missing, text: The villain has no name }
---

The evil villain is [the badguy]{#badgnm}. The camp is empty[]{#campct}.
```

The anchor prints nothing of its own, so a reader sees only the sentence. A conflict has two places, so it is two gaps, one anchored at each place. Each `text` names the other gap's id. To fill a gap, write the fact into the sentence, delete the entry and unwrap the anchor. A filled gap's id is not used again. Gaps found while writing a new adventure, or while moving an older one into this format, are all recorded this way. The `adventures` report counts gaps by kind and by section, and never fails on them.

**Field labels.** Body fields are written as a bold label ending in a full stop, then the text: `**Question.** Who learns what the hut holds?` Labels are fixed. Do not rename the label of any field you keep.

**Fixed vocabularies.**

| List       | Values                                                                                  |
| ---------- | --------------------------------------------------------------------------------------- |
| Shape      | hub, gauntlet, web, site, countdown, siege, heist, journey                              |
| Scene kind | confrontation, negotiation, investigation, exploration, puzzle, chase, dilemma, respite |
| Capability | combat, healing, stealth, social, lore, travel                                          |
| Price      | time, resources, exposure, position                                                     |
| Clue kind  | object, witness, document, behavior, absence, consequence                               |

## Principles

Every rule later in this guide follows from these ten.

1. **The adventure is not the story.** The adventure sets the stage (places and people), the timeline (what happens if nobody acts) and the conditions (the truth, the stakes, what the opposition wants). The story is made at the table by the players and the GM together. Nobody owns it.
2. **Script the opposition, never the heroes.** Decide what the antagonist wants, has and will do. Never decide what the heroes choose, feel or say.
3. **Write questions, not answers.** The goal and every scene are questions with at least two written outcomes.
4. **Situations before sequences.** Describe what is true and who wants what. A forecast of how play will probably go is allowed, labelled as a forecast.
5. **Nothing essential hangs on one thing.** No single roll, item, clue, answer, route or specialist stands between the opening and the climax.
6. **Every obstacle can be beaten, and can be failed.** An obstacle that cannot be beaten is a wall. An obstacle that cannot be failed is scenery.
7. **Progress is guaranteed. Victory is not.** The climax always arrives. Winning it depends on what the players did.
8. **Help comes from inside the world.** It is planted beforehand, partial and priced, and the heroes make the deciding move.
9. **Nothing forces the table out of the fiction.** Hints, rescues and course corrections arrive as events in the world, never as announcements from the GM.
10. **Information is ordered for use.** What is needed first comes first. What is never used at the table is cut.

**Railroading** means cancelling a player's choice to force a planned result. It is the one thing this method exists to avoid. Consequences that follow from a choice are not railroading. They are what makes the choice matter.

## The spine

Every adventure has the same spine, whatever its shape.

```
Opening ───► Middle: scenes joined by clues and leads ───► Climax ───► Outcomes
                  ▲                                           ▲
                  └────── Clock: the antagonist's plan ───────┘
                          moves when the heroes stall;
                          forces the climax if it runs out
```

| Part        | What it is                                                            | Fixed or open                                       |
| ----------- | --------------------------------------------------------------------- | --------------------------------------------------- |
| Goal        | The question the adventure asks                                       | Fixed                                               |
| The truth   | What is really going on                                               | Fixed                                               |
| Antagonist  | Who or what opposes the goal: wants, has, will not                    | Fixed                                               |
| Clock       | The antagonist's steps if nobody interferes, each with a visible sign | Fixed until the heroes interfere                    |
| Revelations | What the players must learn, and what would change their minds        | Fixed facts, open timing                            |
| Opening     | A first scene with something already happening                        | Fixed                                               |
| Middle      | Scenes in the adventure's shape                                       | Open: order, route and method belong to the players |
| Climax      | The central conflict comes to a head                                  | Fixed that it happens, open how it goes             |
| Outcomes    | What changes in the world for each result                             | Written for success, mixed, failure and walked away |

**The ledger.** Each middle scene hands the players an _advantage_ if it goes well and a _cost_ if it goes badly. Both are carried to the climax. The ledger is how earlier play decides the ending without any scene being compulsory.

## Shapes

The middle of an adventure takes one of eight shapes. Name the shape in the front matter, so the GM knows how the middle behaves before reading it.

| Shape     | The middle is                                                         | Suits                                    | Watch for                                             |
| --------- | --------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------- |
| hub       | Three or four situations, visited in any order                        | Trouble in a town, light investigation   | Flat tension. The clock supplies the rise             |
| gauntlet  | Scenes in a fixed order                                               | Chases, escorts, small delves            | Order is fixed, so choice must live inside each scene |
| web       | Scenes joined only by clues, three pointing at each                   | Whodunits, conspiracies                  | Clue bookkeeping. Stop at five or six scenes          |
| site      | A keyed map explored freely, with loops and more than one way in      | Ruins, manors, caves                     | Needs a reason to enter and a reason to stop          |
| countdown | The antagonist's steps run to a timetable. Players choose where to be | Feasts, rituals, raids, thrillers        | The players must be able to see the timetable         |
| siege     | The heroes hold a place and events come to them                       | Defences, trials, one night in a bad inn | Passive players. Give them preparations to choose     |
| heist     | Scout, plan, act, get away                                            | Thefts, rescues, infiltration            | Endless planning. Cap the planning scene              |
| journey   | Stops along a route, each a small situation                           | Voyages, pilgrimages, pursuit            | Unrelated encounters. Tie each stop to the goal       |

One session of play usually holds an opening, three or four middle scenes and a climax, and never fewer than two middle scenes. [Length and time budget](#length-and-time-budget) gives the limits on length and the time budget that keeps a session honest.

## Authoring procedure

Work from the conflict outward and write the hook late. Writing in reading order tends to give a strong first scene and a vague ending.

1. **Goal.** One question the players could say aloud.
2. **Central conflict.** Who or what makes that hard? When it is settled, the adventure is over.
3. **The truth.** What is really going on, in 100 words at most.
4. **Antagonist and clock.** What they want, what they have, what they will not do, and three to six steps they take if nobody stops them. Give every step a sign the players would see.
5. **Shape.** Pick one from [Shapes](#shapes). Change it from your previous adventure.
6. **Revelations.** List what the players must learn to reach the climax. Then list what would change how they see it. The second list holds the twist.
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
19. **Check.** Run the rules in [Validation rules](#validation-rules).

## The template, section by section

Sections appear in this order, under these exact headings. Limits are upper bounds.

### At a glance

One page that lets a GM start. It must be enough to begin play if nothing else has been read.

- **Goal.** The question in `data.goal`, repeated for the reader. It names what is at stake, not how to win.
- **Where and when.** Place and season, in a phrase.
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
- **Requires.** Hard conditions that are not capabilities, and what breaks without them. "None" is a good answer.
- **Short on X.** One line for each capability in `data.party.assumes`. It says what help to supply when the party has fewer proficient characters than the design.
- **Strong in X.** One line for each capability in `data.party.assumes`. It says what to add when the party has two or more above the design: opposition, clock steps, or advantages the climax needs.
- **Strong in X.** for a capability the design assumed at 0, only where a strong party would break a scene.
- An obstacle table with one row per middle scene, puzzle and climax: what the obstacle leans on, and what happens without it.

### Time budget

The minutes themselves are in `data.scenes` and `data.puzzles`. The body adds what numbers cannot say.

- **If it runs long.** What to cut or shorten first.
- **Break after session N.** For adventures longer than one session: the turn each session should end on.

### Hooks

Three hooks that pull on different motives: duty, gain and something personal. For each, say what it tells the players and what it hides.

### Antagonist

- **Who.** A person, a group or a force. A flood or a curse is a valid antagonist.
- **Wants.** One aim.
- **Has.** People, places, tools and leverage. Anything the antagonist uses later must be listed here.
- **Will not.** The line they will not cross, or what makes them stop. This gives players something to exploit and keeps the GM consistent.
- **When interfered with.** A default reaction.
- **Clock.** Three to six steps. Each has a sign the players would see. State when the clock advances and what happens if it runs out.

### Revelations

- `R` entries are what the players must learn to reach the climax. Keep to two or three for each session of length.
- `T` entries are twists. Each has a **Changes.** line saying what it changes about the players' choice.
- Each entry lists its clues: the ID, where it is found, and the observation. The same IDs and places appear in `data.revelations`.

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
- **Clues.** The clue IDs found here.
- **Ways through.** At least two, as a numbered list. Each names a capability and a price. They are examples. Any plan that would work, works.
- **If it goes well.** The advantage carried to the climax.
- **If it goes badly.** The cost carried to the climax, and how play continues.
- **Advantages earned.** Climax only. One for each middle scene that can go well.
- **Costs carried.** Climax only. One for each middle scene that can go badly.
- **If the heroes lose.** Climax only. How play continues after a defeat.
- **If it comes early.** Climax only. How the climax differs if the heroes arrive before the clock runs out.
- **Leads.** Where the players can go next. At least two in hub, web and site shapes.
- **If skipped.** Where this scene's clues and function move to.

The scene's kind, session, minutes, capabilities and lead IDs are in its `data.scenes` entry.

#### Fields by scene role

Each scene role needs a different set of fields. In the table below, R means required, O means optional, and a dash means the role does not use the field. A card leaves out every field its role does not use.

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

The opening is fixed, so it is never skipped. It is not an obstacle, so it has no ways through and adds nothing to the ledger. The climax ends the adventure, so it has no leads and is never skipped. Its usable things and its opposition take the place of ways through. The clues the players need are found before the climax. The Outcomes section records how the climax ends.

### Puzzles

Optional. Each puzzle card has **Guards.**, **Solution.**, **Clues elsewhere.** (three), **Hints.** (three), **Bypass and price.** and **A wrong answer.** See [Puzzles and riddles](#puzzles-and-riddles).

### Contingencies

A table of three rows: Stalled, Too easy, Too hard. See [Contingencies and the outside-rescue test](#contingencies-and-the-outside-rescue-test).

### Outcomes

**Success.**, **Mixed.**, **Failure.**, **Walked away.**, **World changes.**, **Rewards.** and **Loose threads.** Loose threads are hooks for later adventures.

### Cast

One card per named person or group. Seven at most for each session of length. A walk-on with no card gets one clause where they appear.

- **Looks.** One detail.
- **Manner.** One habit of speech or movement.
- **Wants.** What they are after, and how far they will go.
- **Knows.** Clue IDs and anything else they can tell.
- **Secret.** Optional.
- **Found.** Scene or place IDs.

### Places

Required for the site shape, optional otherwise. Each place is keyed in the same three tiers as a scene: at a glance, on a closer look, hidden. Add **Exits.** and **Clues.**

### Rules appendix

Stat blocks, difficulty numbers, treasure values and the numbers of any crowd-fight procedure. Nothing else in the file contains a rules number. A person's or creature's stat block lives on its being note, whose compiled Actor carries the numbers for each game system. The appendix names each opponent and links its being note, and states the difficulty numbers and treasure values itself.

### Playtest

Absent until the adventure is first run at a table. It records each run: the date, the table's size, the party's makeup and the scenes covered, the difficulty as played, and what the party did that the adventure did not foresee. A hole found in play is fixed in the adventure itself.

### See Also

The last section. It links the notes the adventure draws on: its places, its people's being notes, its factions and its handouts.

## Techniques and cautions

### Clues and revelations

- **Three clues for every revelation.** Players miss the first, ignore the second and misread the third. Place the three in three different scenes or places.
- **Vary the kind.** An object, a witness and a consequence are three chances for three different characters to shine.
- **A clue is an observation.** "The mooring rope is cut at the ferry end" is a clue. "Someone on board cut it" is the players' inference. Never write the inference into what the players are told.
- **Clues are placed, and may be moved.** A stranger can run the adventure as written. A GM whose players went elsewhere may move any clue to where they are.
- **Leads are clues that point to a scene.** Every middle scene should be reachable from at least two others.
- **Keep the list.** During play, the revelation list is the GM's dashboard: tick clues found, and notice a revelation with none.

_Cautions._ Do not gate a clue behind a single roll. If the players look in the right place with a sensible method, they find it. Rolls decide how much it costs. Do not write a clue that only makes sense once the answer is known. A false lead must still yield one true thing, because a wasted hour at the table costs far more than a wasted page in a novel.

### Twists

A twist is a revelation that changes what the players want. Three tests:

1. **It changes the choice, not only the facts.** After it, the players should want something different.
2. **It is fair.** Three clues exist before it matters.
3. **Nothing rests on it.** The adventure still works if the players guess it in the first scene or never learn it.

_Cautions._ Do not place a twist in the last scene, where nothing is left for it to change. Do not repeat a twist pattern across a series. "The patron is the villain" works once.

### The clock

- **The clock is the antagonist's plan, not a timer.** Each step is something they do.
- **Every step has a sign.** Smoke over the ford, a bell cut short, water running uphill along a cave floor. A step the players cannot perceive does nothing for the game.
- **State what advances it.** In-world time, a time price paid, or a contingency. Never the GM's mood.
- **The players can slow or stop it.** Interference changes the plan. Use the antagonist's **When interfered with.** line.
- **It forces the climax.** If the clock runs out, the climax happens on the antagonist's terms.

_Cautions._ A clock that moves too fast makes players feel permanently behind. Three to six steps is the range, and the first step should happen early enough to be seen and late enough to be answered. Show the sign, never the step number.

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

- **The easy way is the worse way.** A bypass always costs more than beating the obstacle, so the best ending is reachable only by overcoming things.
- **Show the danger first.** Let players see how hard something is before they commit. Success is then their judgement, not luck.
- **Failure moves play on.** A failed attempt costs something and changes the situation. It never returns "nothing happens, try again".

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

_Caution._ A valve keeps the adventure alive. It must never hand over the victory.

### Puzzles and riddles

1. **Never the only door.** A puzzle guards a shortcut, an advantage or a treasure. If it sits on the main path, it must have a bypass.
2. **The answer lives in the adventure.** Place three clues to the solution in other scenes. That rewards attention, not trivia.
3. **Three hints, each paid for.** A nudge, a narrowing, then all but the answer. Hints are bought with a character's skill, an NPC's help or a clock step. The third hint still stops short of the answer.
4. **Character knowledge counts.** A character may know what the player does not. A skill roll buys a hint, never the solution.
5. **Accept any answer that would work.** The written solution is one example.
6. **Wrong answers do something.** They cost, alert or reshape the room.
7. **Ten minutes, then help.** If the table has made no progress, the next hint arrives unasked, as an event in the world.

### Party fit

The party that sits down is rarely the party the author imagined.

- **Design for capabilities, not occupations.** Say what an obstacle tests. Never say who solves it.
- **No specialist gates on the main path.** If only a healer, a scholar or a climber can pass, the adventure must supply one: a tool, a slower route, or a planted NPC who passes the outside-rescue test.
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

A contingency that settles the problem from outside the heroes' own efforts is a _deus ex machina_. Every contingency must pass all five parts of this test.

1. **Planted.** The players have already seen or heard of whoever or whatever arrives. Name the scene.
2. **Motivated.** It acts for its own reasons, which the players could have predicted.
3. **Partial.** It changes the odds or opens a route. It never settles the conflict.
4. **Priced.** Accepting it costs something, and the players may refuse.
5. **The heroes act last.** The deciding move in the scene is made by a player character.

_Cautions._ The test cuts both ways: a reserve the players had no chance to learn about is an outside rescue for the villain. Never turn the difficulty up to cancel a clever plan. If it was easy because the players were smart, that is the win they earned. A contingency is keyed to the state of the table, not to one player action. Do not script a reply to every possible move.

### Keeping the win earned

- Valves guarantee progress, never success. The failure outcome is written and real.
- A recap is free. New information always has a price.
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
| Suspense over surprise   | Show the clock. Players see each step coming and can act                                | The bomb goes off whatever they do          |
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
- Budget: about 3,000 words for a one-session adventure, plus 1,500 for each further session, not counting front matter or the rules appendix. That is roughly fifteen minutes of reading.

### Length and time budget

**Sessions.** A session is four hours of play, or 240 minutes.

| Size     | Sessions | How common                                    |
| -------- | -------- | --------------------------------------------- |
| One-shot | 1        | Many. Most adventures run one or two sessions |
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
| Puzzle                                | 15 to 20                |
| Exploration                           | 10 for each keyed place |
| Chase                                 | 20                      |
| Respite                               | 10                      |
| Recap at the start of a later session | 10                      |
| Outcomes and aftermath                | 15                      |

**Budget rules.**

- Give every scene and puzzle its likely `minutes` and its `session`.
- For every scene that could become a fight, give its `combatants`: the number of participants resolved individually. That is the heroes the adventure plans on, plus each opponent resolved individually, with each unit or crowd counted as one to three. If a fight is the likely way it goes, mark it `fought: true`, and its `minutes` must be at least ten times that number.
- For each session, the likely minutes plus `data.overhead` must not exceed 240. Overhead is 30 unless stated: recap, breaks, table talk and aftermath.
- Work out the worst case too, with every possible fight fought. If that breaks the session, say under **If it runs long.** what gives way.
- To shrink a fight, remove opponents or give them a reason to break off early. The antagonist's **Will not.** line is the natural place for that reason.
- An adventure longer than one session names a break point for each session: a decision, a revelation or a clock step to stop on. Every session should settle something.

_Cautions._ The budget tests the plan. It never rations the players. If a table spends an hour on a conversation they love, the GM cuts a later scene, not the conversation. Scenes in the open shapes may be skipped, so the likely total is a ceiling, not a schedule.

## Running an adventure

### Before play

Read **At a glance**, the clock and the revelation list. Run the five-minute fit check under Party fit in [Techniques and cautions](#techniques-and-cautions). Skim the scene cards. That is the fifteen minutes.

### During play

- Present the situation and ask what the players do.
- Give observations. Let the players draw conclusions.
- When a player tries something unplanned, ask what the antagonist and the people present want and have, and answer from that.
- End a scene when its question is answered. Skip travel and waiting unless something happens in it.
- Advance the clock when its rule says so. Describe the sign.
- Track the ledger: advantages earned, costs carried.

### Steering back, lightest touch first

1. **Recap.** Restate the goal and the open leads. This fixes most stalls and gives nothing away.
2. **Move a clue** into the players' path.
3. **Send a person who wants something** from them.
4. **Advance the clock** where they can see it.
5. **Bring the climax to them.** The antagonist arrives, or the deadline does.

The main course is the central question, not the route the author imagined. Players who answer it another way have not left the adventure. Use **Essentials.** to judge what may change.

### Never

- Block a route with no reason in the world.
- Undo a result, or alter a roll or a fact to protect a planned outcome.
- Force a capture or defeat to restart the plot.
- Send someone to solve the problem for the heroes.
- State a conclusion the players have not drawn.

### If they walk away

Let them. The clock runs out, the failure outcome happens, and its consequences are a hook for another day.

### After play

Record which outcome was reached and which loose threads remain. Failures and loose threads are the cheapest source of new adventures.

## Instructions for AI agents

These apply in addition to everything above.

### Writing an adventure

**Inputs you need.** A premise or seed; the setting facts it touches (places, people, customs); the intended shape and length; the party the design assumes, as counts per capability; the rules system, if a rules appendix is wanted.

**Setting facts.** Use only setting facts you were given. If a needed fact is missing, do not invent canon. Record it in `data.gaps`, with its anchor where the fact belongs in the prose, as **Gaps.** describes. A conflict between two facts you were given is recorded the same way. Write no placeholder or `TODO` marker in the prose itself. A gap entry is the one way to leave a fact open. List every gap at the top of your reply.

**Front matter.** Write only the keys the template shows and your package's specifics list. Fill in the structure there first, then write the body to match it. Put an Address in a `data` list only for a note you were shown. Choose `tags` only from a vocabulary you were given. Otherwise leave the list empty and say so.

**Procedure.** Follow the [Authoring procedure](#authoring-procedure) in order. Copy the template your package names, or the [Adventure note template](adventure-template.md) where it names none, fill every field the role or section requires, and delete the HTML comments. For each section you use, keep its fixed heading and ID formats exactly. Keep the label of every field you retain. An optional field may be deleted.

**Do not.**

- Write hero dialogue, decisions or feelings.
- Add second-level headings that are not in the template.
- Put a rules number anywhere but the rules appendix.
- Exceed the word budget or the time budget. Cut, do not compress into longer sentences.
- Write an adventure longer than four sessions. Propose a campaign of several adventures.
- Reuse the shape or the twist pattern of the previous adventure in the same series, if you were shown it.

**Before you hand it over.** Run `npx package-build adventures --check-body` on the note if you can execute code. Its findings are advisory warnings. Then check each review rule in [Validation rules](#validation-rules) yourself, and report by rule number any you could not satisfy.

### Running an adventure as GM

**Disclosure.**

- Text in plain blockquotes may be read or paraphrased to players when the moment arrives. Alerts and all other text are yours alone.
- Never reveal **The truth.**, any **Hidden.** tier before it is found, the title of any `R` or `T` entry, or which revelation a clue supports.
- Give a clue as its observation only. If players ask what it means, ask what their characters think.
- Never show the clock table. Describe the sign.

**Adjudication.**

- Accept any plan that would plausibly work, whether or not it is listed under **Ways through.**
- Charge a price for every bypass and every hint beyond a recap.
- Decide unplanned reactions from **Wants.**, **Has.** and **Will not.**
- Do not alter facts, rolls or results to steer toward an outcome.

**State.** Keep this record and update it after every scene.

```yaml
clock_step: 0
scenes_visited: []
clues_found: []
revelations_reached: []
advantages: []
costs: []
hints_given: {}
contingencies_used: []
outcome: null
```

**Triggers.**

- No new lead in about ten minutes of play: recap first, then use the Stalled contingency.
- A puzzle with no progress in about ten minutes: give the next hint as an event in the world.
- Before using any contingency, confirm it still passes the outside-rescue test in the current situation.

**Ending.** Open the climax from the ledger. Narrate the outcome that matches what happened, then state what changes in the world.

### Reviewing an adventure

Report findings by rule number from [Validation rules](#validation-rules). For each, quote the ID of the scene, clue or card concerned. Do not rewrite the adventure unless asked.

## Campaigns and producing many

### Sizing a campaign

A campaign is a series of adventures with a shared goal. It is a `scenario` note of subtype `campaign`. Each of its adventures lists it in `data.parents`, and `data.follows` gives the order of play where order matters.

Adult players typically meet every other week, which is 26 sessions a year. Players are often absent, and interest fades after six to twelve months. Size a campaign against the calendar before writing it.

| Sessions   | Calendar time at one session a fortnight | Verdict                               |
| ---------- | ---------------------------------------- | ------------------------------------- |
| Up to 13   | Up to 6 months                           | Safe                                  |
| 14 to 19   | 6 to 9 months                            | Workable. Dropout risk is rising      |
| 20 or more | 9 months or more                         | Too long. Split it into two campaigns |

Calendar time is sessions multiplied by two weeks, before cancellations. Cancelled sessions push the real figure later, so treat the table as the best case.

**Mix.** Mostly adventures of one or two sessions, some of three, and very few four-session adventures. Shorter interesting adventures beat longer ones.

**Count.** Six to twelve adventures give players a real sense of accomplishment. Under a twenty-session cap, six to twelve adventures fit only if they average about one and a half to two sessions each. Reaching twelve requires most of them to be one-shots. Check the arithmetic before promising twelve.

**Each adventure stands alone.** A player who missed the last one must be able to join this one. Carry consequences forward through **Loose threads.** and **World changes.**, never through knowledge only the previous session's players have.

### Producing many

- **Rotate the shape and the climax.** No two adventures in a row share either.
- **Rotate scene kinds.** A session that uses four kinds gives every player a moment.
- **Catalogue by front matter.** Shape, genres, sessions, themes, locations, factions and party make a searchable index. `data.parents` and `data.follows` join adventures into campaigns, and `data.leads` joins them into a web.
- **Generate, do not retype.** A session budget, a revelation checklist, a clock tracker and a scene map can all be produced from front matter.
- **Build a parts library.** Antagonists with clocks, puzzle cards and contingencies can be reused.
- **One source, several outputs.** Keep each adventure as one markdown note and compile it for print, for a website or for a virtual tabletop.
- **Test cold.** Give a draft to a GM for fifteen minutes, then note every question they ask. Each question is a missing line.
- **Feed outcomes back.** Record which outcome each table reached.

## Validation rules

### Automatic rules

These are decided from front matter alone, except V17 and V18, which also read the body's IDs and anchors. package-build's `adventures` command reports them, with `--check-body` for V17. **Every rule is advisory, permanently.** A finding is a warning. It never fails or blocks a lint, build, pull request, release or deploy, and nothing makes it required. The format stays uniform through writing and review, not through enforcement.

| Rule |     | Requirement                                                                                                                                                      |
| ---- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V01  | W   | Top-level keys are within the closed set. `shortcode`, `name.full`, `description` and `data` are present, `type` is `scenario` and `subType` is `adventure`      |
| V02  | W   | `data.goal` ends in a question mark, `data.shape` is one of the eight, and `data.sessions` is 1 to 4                                                             |
| V04  | W   | `data.scenes` has exactly one opening and one climax, and at least two middle scenes for each session. IDs are unique. Every `session` is within `data.sessions` |
| V05  | W   | Every scene `kind`, every `leans` value and every `party.assumes` key is from its fixed list, and every `party.assumes` count is a positive whole number         |
| V06  | W   | Every middle scene leans on at least two capabilities                                                                                                            |
| V07  | W   | Every `leads` ID resolves. The opening and every middle scene have at least two leads in hub, web and site shapes, and at least one otherwise                    |
| V08  | W   | Following leads from the opening reaches every middle scene and the climax                                                                                       |
| V09  | W   | `data.clock` has three to six steps, each with an `event` and a `sign`                                                                                           |
| V10  | W   | Every revelation has at least three clues in at least three different places. Clue IDs are unique and every `at` resolves to a scene, puzzle or area             |
| V11  | W   | At least one revelation is of kind `must`                                                                                                                        |
| V12  | W   | Every puzzle's `at` resolves, and every puzzle and scene has `minutes`                                                                                           |
| V13  | W   | For each session, likely minutes plus overhead are 240 or less                                                                                                   |
| V14  | W   | A scene marked `fought: true` has `combatants`, the participants resolved individually, and `minutes` of at least ten times that number                          |
| V15  | W   | With every possible fight fought, a session exceeds 240 minutes                                                                                                  |
| V16  | W   | Two middle scenes in one session share a kind, or the adventure draws on fewer than four capabilities                                                            |
| V17  | W   | With `--check-body`: scene, puzzle, area, revelation and clue IDs in the body match front matter, and each clue appears in the card of the place it is found     |
| V18  | W   | Each `data.gaps` entry has a lower-case `id`, a `kind` of `missing` or `conflict` and a `text`. Each id is unique and has an `{#id}` anchor in the body          |

### Review rules

These need a reader's judgement. A human editor or an AI reviewer checks them against the body.

| Rule | Requirement                                                                                                                                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| R01  | **At a glance** is complete, and is enough to start play on its own                                                                               |
| R02  | **Essentials.** lists exactly three                                                                                                               |
| R03  | **Likely course.** is five sentences at most and depends on no hero choice                                                                        |
| R04  | The antagonist has Who, Wants, Has, Will not and When interfered with. The clock says what advances it and what happens if it runs out            |
| R05  | Every clue is an observation, not a conclusion                                                                                                    |
| R06  | Every twist has a **Changes.** line, and no scene, clue or outcome depends on a twist being found                                                 |
| R07  | Every scene card has the fields its role requires, and none its role does not use (see [Fields by scene role](#fields-by-scene-role))             |
| R08  | Every middle scene has at least two ways through, leaning on different capabilities, each with a price                                            |
| R09  | Going well and going badly differ, and both continue play                                                                                         |
| R10  | Every obstacle can be beaten and can be failed                                                                                                    |
| R11  | The climax has Usable, Opposition, Advantages earned, Costs carried, If the heroes lose and If it comes early                                     |
| R12  | Every puzzle has Guards, Solution, three clues elsewhere, three hints, Bypass and price, and A wrong answer                                       |
| R13  | Contingencies has rows for Stalled, Too easy and Too hard, and each passes the outside-rescue test                                                |
| R14  | The obstacle table has a row for every middle scene, puzzle and the climax, and every capability in `party.assumes` has a short and a strong line |
| R15  | No gate on the main path needs gear or a specialist the adventure has not supplied                                                                |
| R16  | Outcomes has Success, Mixed, Failure and Walked away                                                                                              |
| R17  | Every cast card has Looks, Manner, Wants and Knows, and its subject appears in a scene. There are at most seven for each session                  |
| R18  | Nothing tells the heroes what to choose, feel or say                                                                                              |
| R19  | Rules numbers appear only in the rules appendix                                                                                                   |
| R20  | Only player-facing text is in plain blockquotes, alerts speak only to the GM, and no plain blockquote gives away a secret                         |
| R21  | An adventure longer than one session names a break point for every session but the last, and every session settles something                      |
| R22  | The body agrees with the front matter                                                                                                             |

## Glossary

| Term        | Meaning                                                                             |
| ----------- | ----------------------------------------------------------------------------------- |
| Adventure   | A scenario of one to four sessions with one goal                                    |
| Advantage   | Something won in a middle scene that helps at the climax                            |
| Antagonist  | The person, group or force opposing the goal                                        |
| Campaign    | A series of adventures with a shared goal, under twenty sessions                    |
| Clock       | The antagonist's steps if nobody interferes                                         |
| Clue        | An observation that supports a revelation                                           |
| Combatant   | A participant in a fight whom the GM resolves individually                          |
| Contingency | Reserve material brought out under a stated condition of the table                  |
| Cost        | Something lost in a middle scene that hinders at the climax                         |
| Essentials  | The three things that must stay true                                                |
| Lead        | A clue or prompt that points to another scene                                       |
| Ledger      | The running list of advantages and costs                                            |
| Price       | What a way through, a bypass or a hint costs: time, resources, exposure or position |
| Proficient  | Trusted by the table to handle a capability, in the GM's judgment                   |
| Revelation  | A fact the players need to learn                                                    |
| Session     | Four hours of play                                                                  |
| Shape       | How the middle of the adventure is organized                                        |
| Sign        | What the players perceive when a clock step happens                                 |
| Twist       | A revelation that changes what the players want                                     |
| Way through | One example of how an obstacle can be overcome                                      |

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
