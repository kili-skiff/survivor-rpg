# Nightwatch – Game Vision

This document describes where the game is heading. It is a living document: decisions get
moved from "Open questions" into the sections above once they are made.

## Pitch

A survivors-like with roguelite progression and RPG depth, in the spirit of Hades and Diablo 2.
You leave your village to explore a large hex-based world made of short survivor battles, find
points of interest, gather herbs and ores, and come back stronger: with better weapons, a brighter
lantern, a growing herb garden and potions for the next expedition.

The world and story are in [lore.md](lore.md). The game must be fun even if the story is ignored;
the story is sprinkled in lightly and never forced.

## Decided, not built yet

Decisions from the lore and design session (October 2026) that the current code does not follow yet.
The sections below already describe the target; this list is the to-do for the code.

- **Death:** you always wake up in the village (the Nest). Kept: embers, permanent upgrades, weapons,
  lanterns, worn equipment, potions in the belt, a boss's reward. Lost: level-ups, the bag (finds not
  worn), ores, herbs, seeds and weapon fragments of the current expedition.
- **One character, no class and no skill tree.** Build identity comes from the **main weapon**,
  chosen before an expedition, each with its own special skill (see Weapons), and from equipment.
  Permanent bonuses at the Hearth become either-or choices.
- **Event hexes** marked with "?" (see The world).

**From the beta plan (December 2026, [beta.md](beta.md)):** the plan towards a public beta on itch.io
changed the goal and the lasting progress. In short:

- **Pushing back the dark** (see The world): lit land grows from the village and every watchfire and
  connects into one patch; no fights in the light; expeditions start at the edge of the light with the
  **Light's Blessing** (a few level-ups at once).
- **Hearts of the Night** guarded by bosses replace the old tower as the goal: one per biome region near
  the village, each in dark grounds you fight through; every boss brings a new main weapon and lights its
  land for good.
- **No rescue system for villagers:** the elder, the trader and the herbalist are there from the start;
  the blacksmith comes with the first boss.
- **Equipment** (armour, amulet, two rings, the lantern) in three rarities, worn pieces safe, the bag lost
  on a fall (see Progression).

## Core loop

1. **Prepare in the village:** pick your main weapon and equipment, upgrade weapons and lantern, plant
   and harvest herbs, brew potions.
2. **Set out on an expedition** across the hex map, from the village or a lit watchfire (with the beta
   plan: from the edge of your light, with the Light's Blessing).
3. **Fight through hexes:** each hex is a short survivor segment (about 3–5 minutes).
4. **Rest at lit watchfires** between hexes, or decide whether to push further or turn back.
5. **Return or die:** bring your finds home, or lose them and wake up in the village. Embers and
   everything permanent stay.
6. **Grow stronger** and reach further next time; every watchfire pushes your land of light out for good.

## The world

- **Hex map** with the home village in the center.
- **Distance means danger:** rings further out are harder and hold rarer rewards.
- **Biomes** (e.g. forest, swamp, mountains) decide which enemies and herbs appear in a hex.
- Biomes form **large regions** of many hexes. Every biome has a region right next to the village,
  so every common herb can be found early. Further out the regions repeat, but neighbouring regions always
  differ, so a walk outwards leads from one biome into the next; and the further out, the larger (and
  stranger) the regions get. Biomes are data (`BIOMES` in `config/world.ts`), so new ones slot in.
- Later: **special biomes** that only appear far out (only as outer regions, from a minimum ring),
  with their own enemies and herbs, as a reason to travel further.
- **Fog of war:** unexplored hexes are hidden.
- **Points of interest** are rare and spread out (never next to each other) and sit on some hexes: watchfires, merchants with special goods, dungeon
  entrances, a Heart of the Night per biome region near the village, and occasionally an outpost or a second village.
- **Pushing back the dark** (decided, beta plan, not built): the village and every lit watchfire light the
  land around them (a watchfire its hex and one ring) for good. Lit areas that touch or nearly touch
  connect into one patch, so your land grows on the map. Lit hexes have no fights: you walk through them
  freely, and the path rule applies in the dark only. Expeditions start at any lit hex at the edge of the
  dark, and setting out grants the **Light's Blessing**: a few level-ups at once, more the further out, a
  little less than fighting there would bring (there from the start or a Hearth upgrade, open). Fights,
  events, elites and hex rewards are in the dark only.
- **Hearts of the Night** (decided, beta plan, not built): every biome region near the village holds one,
  guarded by a boss. Its grounds (about two rings) stay dark and cannot be lit while it beats, so your light
  reaches only their edge; from there three to four dark hexes, rolled anew for every attempt, lead to a quiet
  rest hex (heal, look over the build) and the boss. Beating it brings a new main weapon, secured at once,
  and lights its land for good. The beta ends when the beta's Hearts are out.
- **Hexes reset after an expedition** (dark hexes only once the light is built): a hex cleared on an expedition is used up (it stays lit on the
  map while the rest is dimmed) and can be walked through without a fight; when you return home everything fills again.
- **Waypoints are lit watchfires.** You rest and heal there, travel between lit watchfires and the
  village, and can start expeditions from them (built: camps are gone; one watchfire on the road to
  the tower, then about one per 25 hexes, spread evenly over the land). A watchfire reveals the land around it
  on the map, but hexes stay dark in a fight: watchfires give orientation, not protection (changes with
  pushing back the dark: lit land has no fights).
- **An endless map** (built in three steps). The map is made lazily, every hex (biome, herbs, point of
  interest) is computed on demand from the seed and its coordinates (hash noise, not a sequential RNG): biome
  regions around jittered grid sites that grow with the distance, watchfires one per 5×5 block, dungeons and
  merchants by chance with spacing, the old tower in a fixed ring (`WORLD.towerRing`). The map only draws the
  hexes on screen, the fog follows the camera, and the camera roams a few rings beyond the land you have seen.
  There is no edge: past the ring table the difficulty goes on as a formula (`RINGS.beyond`: health and damage
  keep rising, the crowd stops growing at a cap; hunts and the search for a fire are capped too).
- **The deep dark:** the land beyond the old tower (`DEEP_DARK`, from the ring after the tower's). Darker and
  colder on the map, ever harder, but richer: twice the chance of rare herbs and more embers per drop; deeds
  for stepping into it and for rings 16 and 24. A place for "how far can I get". Space is kept for "?" event
  hexes, bosses and special places out there. Keep code free of "the outermost ring" and of loops over every
  hex of the world; ask for the hex at (q, r) (`world.hexes.get`, `hexesNear`).
- **A large map:** one map per season (from a seed), about 8–10 rings (217–331 hexes). Lit watchfires
  stay lit for the whole season, so a season feels like a campaign over weeks. To keep a big map from
  feeling empty or like a chore:
  - not every hex is a fight (travel hexes, events, special places),
  - a watchfire every two to three rings, so short phone sessions can reach the front quickly,
  - biomes as regions in every direction, so every direction pays off,
  - fixed anchors (village, Hearts of the Night, bosses) with the rest generated around them.

**Hex rewards** (built, `config/rewards.ts`, `logic/rewards.ts`): like the doors in Hades, every hex with
a fight shows what clearing it brings, next to its goal (on the hexes next to you), rolled anew for every
expedition: _embers_ (more ember drops, a bonus at the end), a _treasure chest_ at the end, a _rare card_
(a choice of magic or legendary cards, from ring 2), _full health_, or a _herb harvest_ (twice the blooms,
where herbs grow). You pick your way by what you need. Later: embers, unlocks, equipment, ores, and
richer rewards further out.

**Event hexes ("?"):** some hexes show a question mark. What happens there is only revealed when you
enter, also on hexes revealed by a watchfire. Most events should be worth it, so players do not learn
to avoid them; further out they get riskier and richer. An event takes no longer than a normal fight.
Ideas, grouped by kind:

- _Luck:_ a forgotten lantern holding embers or something rare; a Star Lily that only blooms briefly.
- _Choice:_ a feather shrine (pay embers or health for a blessing that lasts the expedition); a curse
  of the dark (stronger enemies for better loot until you return); a stranger selling rare goods.
- _Challenge:_ an ambush by an elite; an ore vein to mine while waves come; a sleeping monster to
  sneak past or wake for a big find.
- _Encounter:_ an "echo", a short inscription or memory that hints at the world (the light way to tell
  the story, see lore.md), with a small reward for those who skip it.

Events are walkable: entering a "?" hex starts a quiet fight area with no waves. A few seconds in,
something shows up a way off in the dark, ahead of where you walk (so any way leads to it), lit only
by its own light if it has one (a lantern's flame, a lit window), with an
edge arrow showing where; coming close to it opens a short choice card while the game pauses. A fight only starts when the choice calls for one. Which hexes hold
an event is rolled again for every expedition (about one hex in eight from ring 2 out, never on a
place and never two side by side), so the map stays fresh without changing the world.

Built so far:

- _Forgotten lantern_ (luck): a handful of embers.
- _Abandoned hut_ (luck or challenge): a small stone house with a lit window. There is no card: you walk
  in through its door and stand in a small room with walls you cannot pass, a chest by a candle in a
  back corner. Mostly the chest simply opens; sometimes the door slams shut as you reach it and
  enemies rise from the dark corners (one elite among them), and beating them gives the chest.
- _Sleeping beast_ (choice, ring 3 and out): a colossus slumped in the dark, breathing slowly; the
  card opens from a few steps away. Sneak past for a few embers, or wake it: it gets up and fights as
  a much tougher elite, for a chest and many embers. Later: wild beasts or mini bosses of its own.

Next: the feather shrine (a blessing for the expedition), the dark altar (a curse for better loot) and
echo stones (lore).

## Expeditions

- An expedition is a chain of hex segments, from setting out until you return or die.
- **Footsteps:** the way walked on the current expedition is drawn on the map as footprints, from where
  you set out to where you stand (`Expedition.path`, `logic/footsteps.ts`, look in `config/footsteps.ts`).
  The newest steps are the strongest, a way walked again is shifted sideways, and the trail is gone once
  the expedition ends.
- **Three layers of progress:**
  - _Permanent (village):_ embers, main weapons and their upgrades, lanterns, equipment, ember upgrades,
    garden, brewed potions, deeds, your lit land.
  - _Per expedition:_ level, weapons and upgrades from level-ups, the bag of finds, collected herbs, ores,
    seeds and weapon fragments.
  - _Per segment:_ enemies, timer, segment goal.
- Your in-run build keeps growing across segments, like one long Vampire Survivors run with breaks.
- **The dark closes behind you** (built, `logic/pathRule.ts`, `PATH` in `config/world.ts`): from where you stand you can only step to a hex one
  ring further out, so the choice of path has weight, like the paths in Slay the Spire. Sideways steps in
  the same ring are limited by `PATH.sidewaysStepsPerRing` (start 0 = pure outward; try 1-3 in play); the
  way back inward is shut. Every hex can still be reached from the village by an outward path, and a
  watchfire is the goal to plan for: its light shows through the fog, and it is a checkpoint (heal, free
  way home, start of the next expedition). Walking back through cleared hexes was a loophole around the
  Phoenix Feather and goes away. Hexes cleared on this expedition are shut too. If there is no allowed step
  (the map's edge, the sealed tower), going home is free, with the usual "Return to village" button. Only the
  hexes you can step to are lit on the map; the dev switch "sideways 0-3" (map header) tries other values.
- **Risk vs. reward:** after every cleared hex you choose to continue or go home. From a lit watchfire
  or next to the village going home is free; from anywhere else it takes a **Phoenix Feather** (built:
  30 embers at the merchant, carry up to 3)
  (bought with embers), which brings you home with everything you carry. In a fight the feather
  is a way out too (built): tap it and stand still for 2 seconds (`FEATHER_FLIGHT.channelMs`) while
  the fight goes on; each hit taken throws it back by 0.5 s
  (`hitSetbackMs`); moving or dashing breaks it off and keeps the feather. If it burns you wake in
  the village with everything you carry, this fight's herbs too; the hex stays unclear and the
  expedition is over. Not in the dev arena.
- **Finds only count once you are home:** weapon fragments and seeds are the things worth bringing
  back, so turning back in time matters.
- **Health carries over** between hexes; lit watchfires heal you fully.
- **Death or giving up:** the expedition ends and you wake up in the village (the Nest). You keep
  embers and everything permanent, and potions in the belt. You lose level-ups, ores, herbs, seeds and
  weapon fragments of this expedition. Like Vampire Survivors, death is a setback, never a loss of
  progress.

## Combat

- Automatic weapons as in Vampire Survivors, plus **a few active skills** (currently Shadow Dash
  and Frost Nova).
- Level-ups during a run offer a choice of weapons, items and skill upgrades.
- Bosses guard the Hearts of the Night, later also dungeons and important places. Their attacks are
  clearly announced (warning circles, a pause before a strike), so they can be learned.

## Weapons

One character for everyone; weapons are the build, in the spirit of Hades (decided, not built yet).

- **Main weapon:** chosen in the village (the armory) before an expedition. It decides the play style,
  replaces classes and is the heart of the build. First two: **Arcane Bolt** (ranged, aims itself) and
  the **boomerang** (flies a wide loop out and back and hits both ways, also behind you; built). Later e.g. sword (swings
  in an arc in front of you) and spear (pierces a line). Free to choose for now; every boss of a Heart
  of the Night brings a further main weapon, forged by the blacksmith.
- **Modifiers** for the main weapon (built: three to choose from at level 5, 10, 15 …), like the Daedalus hammer in Hades: cards
  that change how the weapon behaves, not just its numbers. Bolt: split, ricochet, homing, heavy bolt or
  volley. Boomerang: two at once, spinning at the turn or pulling enemies in, a longer loop. Most of them
  stack (wild builds); a few true opposites exclude each other, so there are real choices.
- **Extra weapons from cards** (blades, aura, Chain Lightning; later e.g. a mortar or a fire trail) are
  where the wildness of a build comes from: the main weapon is the backbone and its upgrades are clearly
  felt, the extras turn a run into something wild. In a grown build the main weapon deals about 35–50% of
  the damage, the extras the rest.
- **Special skill per weapon:** each main weapon brings its own active skill (e.g. Frost Nova on the
  staff). The dash stays universal.
- **During a run:** level-up cards offer modifiers and levels for the main weapon, extra weapons and items.
- **Permanent:** ores upgrade your main weapons at the blacksmith.
- **New weapons:** every boss brings one for sure (beta plan). Whether weapon fragments stay as a find of
  their own (for example for upgrades or variants at the blacksmith) is open; weapon aspects like in Hades
  are parked.
- **Lanterns carry no skills.** A lantern only gives light and sight; a better lantern must always be
  the better choice.
- **Tools against a crowd that piles up** (built, `logic/hitEffects.ts`, as level steps of the weapons):
  enemies get tougher over time while the player's damage is capped, so a horde stacks up late in a
  fight. These tools help; they come as level steps of the weapons, in a random order:
  - _Knockback:_ a hit pushes the enemy away; the push slows down by itself. It spreads a blob and buys
    time. Big enemies (the colossus) and elites resist it. (aura, bolt, blades)
  - _Bursts:_ a bolt explodes on impact and hurts the enemies around it for a share of the damage. (bolt)
  - _Focus fire:_ the bolt locks on to the nearest enemy and stays on it until it dies, gets out of
    reach or another enemy comes very close (`BOLT_FOCUS.dangerRadius`); all bolts of a volley go to it until the damage on its way will kill it, then to the next one
    (`logic/focus.ts`). Enemies fall one after another instead of all of them
    taking a little. (bolt)
  - _Damage as a share of health:_ a hit also takes a few percent of the target's maximum health, so it
    keeps up with the health that grows over time. Elites take only a quarter of it. (aura, blades)
  - _Pierce:_ bolts already pierce; its steps come earlier now.

  How tough enemies are comes from the ring of the hex (`RINGS.hpPerRing`); within a fight they only get
  a little tougher (+50% over 100 s, `enemyHpMultiplier`), and pressure comes from more enemies through
  the spawn director instead. The ring's difficulty offset only decides which enemies come and how many,
  not their health. (Before, ring, time and offset all raised health, so from ring 3 on enemies were
  nearly twice as tough as intended.)

  These are the first answer to "I cannot kill them fast enough". Still open: a weapon that is built
  around them (e.g. a mortar) and scaling XP with enemy health (Wisdom helps for now).

- **Wild builds** (built as a test batch, to be tuned by playing): level-up cards are meant to let a run
  grow absurdly strong, and the game may scale a lot. Items stack and combine, but a run carries at most
  six different ones (`MAX_ITEMS`, like the passive slots in Vampire Survivors): once the slots are full,
  cards only raise what you carry, and when that is maxed too, one-time cards and chest embers take over.
  (Before, there was no limit, and a long expedition ended with nearly every item maxed.)
  - _Items_ (`config/passives.ts`): area (Far Reach), push, damage as a share of health, XP, health per
    kill, chest luck, extra projectiles, crits and crit damage, executing weak enemies, damage against
    elites, faster skills, damage while moving or at low health, thorns, dodge, extra pierce, bursts on
    every hit, and a Blood Pact that trades tougher enemies for damage. The item bonuses are folded into the
    weapons' numbers in `logic/stats.ts`; the situational ones in `logic/hitEffects.ts`.
  - _One-time cards_ (`config/boons.ts`): act at once and are not part of the build (embers, all gems fly
    to you, full health, a shockwave, wiping the screen, a revive, a short damage surge). They are
    offered next to the other cards but never come out of chests.
  - _Chain Lightning_ is a new weapon: a strike that jumps from enemy to enemy; later levels add strikes,
    jumps and a search for the biggest crowd.
  - _Rarity:_ every card is common (grey), magic (blue) or legendary (orange); the frame and badge show
    it. Rarer cards are offered less often (`RARITIES` in `config/rarity.ts`; set a weight to 1 to
    turn that off).
  - _Random weapon steps:_ a weapon card brings one of the weapon's missing level steps at random, not the
    next one in a fixed order, so no two runs grow the same way (`weaponSteps` in the loadout). At the
    highest level a weapon has every step, whatever the order.
  - The dev panel has "level up" and "wild build" to try combinations quickly.

## Swarms, enemy behaviour and elites

Problem seen in later rings: enemies scale hard and all run straight at the player, so they pile into
one big blob that follows you. Single targets, elites included, become nearly impossible to hit.
Ideas collected so far (nothing decided beyond the "wanted" list):

**Wanted:**

- **Spread the swarm** (built, `logic/swarm.ts`, values in `SWARM`): enemies keep a little distance
  from each other, drift sideways on their own rhythm, react to the player with a delay and differ in
  speed, so they stay a loose crowd instead of stacking. Next to the player the effect fades, so a
  crowd can still close in. In a test fight in ring 6 the biggest clump of enemies (within 60 px of
  each other) was less than half of what plain chasing gives.
  **Work in progress:** a first tuning that helps clearly but still needs finetuning. In tight crowds
  enemies can look as if they shove each other (soft steering and the hard overlap push work against
  each other). Ideas: smooth the velocity, push out only part of an overlap per frame, a smaller
  personal space.
- **Different behaviours:** flankers that come in an arc or aim ahead of you, runners that pass by,
  orbiters that keep their distance, ranged enemies that stop and shoot, chargers with a warning.
  New enemy types per ring should differ in behaviour, not only in numbers.
  **Built so far** (`logic/behaviors.ts`, `logic/charge.ts`, set per type in `config/enemies.ts`): flyers
  pass over the crowd, the ghoul is a pouncer (runs up, crouches over a landing circle
  that follows you until just before the jump, leaps in an arc and lands stunned; all ghouls share a
  cooldown, so pounces come one after another with breathers, `CHARGE_COOLDOWN_MS`),
  bats come in flocks that sweep through the player in formation and loop back for the next pass, then fly off
  after a few passes, while some only cross the screen once (`logic/flock.ts`; at most 3 flocks at once;
  a "bats" surge brings one big flock from a side; the last bat of a flock zigzags on its own),
  the zombie and the colossus still chase straight. A type can be limited to rings (`minRing`). The
  flank behaviour (arc, aiming ahead) exists in the code but no type uses it yet. Still to do: a charger
  for the colossus, ranged, orbiters, runners.
- **Elites need a rethink,** but not necessarily "alone": give them a mechanic to react to
  (telegraphed charge, shield to break, summoned helpers), let them move on their own instead of
  hiding in the blob, let one weapon prefer them as a target, and set their health from a target
  fight length (e.g. 10-15 seconds with a normal build) instead of from a flat multiplier.

**Still to think through:** light as a combat rule (enemies slowed or hurt inside the lantern's
light, faster in the dark; watchfires as safer zones). It would give lanterns a role against swarms
and fits the identity of the game. Not decided.

**Spawn director** (built, `logic/director.ts`, values in `config/director.ts`; separate from the swarm
steering): one place that decides when and how enemies come, instead of a constant stream. A fight runs
in cycles: a **build-up** where the stream rises, an **announced surge** (a hint in red a few seconds
before it hits) and a **breather** with almost no spawns. The first build-up is longer and gentler.
The strength of the stream is a smooth curve (`spawnRate` in `logic/spawning.ts`, values in `SPAWN`):
1.1 enemies per second (times the ring's factor in `RINGS.table`), growing by its own amount again every 110 seconds of the fight, without the
jumps the first curve had. It counts only the time of this fight, so a long fight (finding the light)
does not run away, and ring 4 is no longer a wall. The director multiplies it per phase, so a cycle
brings about as many enemies as the stream, only in a shape. Surge kinds:

- _swarm:_ a wave of higher pressure that comes from one side ("from the north-east"); always the first
- _ring:_ from 1 minute on, a ring of enemies closes in from all sides at once
- _wall:_ from 1:30 on, a line of enemies crosses one side at once

**Softer endings** (built): a fight should not end in an all-in that only luck decides.

- _Survive:_ 22 s before the end the director announces a last surge ("The night throws everything at
  you!"); after it nothing new comes, so the end is a peak you can make it through (`finale`).
- _Find the light:_ when the fire is found, an 8 s breather (`calm`), and while you light it, its glow
  slows enemies near the fire to half speed (`GOALS.light.holdBack*`).

The ghouls' pounces keep running through their own global cooldown (`ChargeGate`,
`CHARGE_COOLDOWN_MS`): the director does not touch it, so even a wave full of ghouls pounces one after
another with breathers. A "bats" surge sends one big flock
from a side (`logic/flock.ts`). Still open for the director: an arrow
on the screen edge for the side a surge comes from, and a "recommended strength" per ring.

**Other ideas on the table:** obstacles (trees, ruins) that break up the crowd, tools
against blobs (first set built, see Weapons; more weapons for it later), fewer but more varied
enemies, and showing a "recommended strength" per ring on the map so hard rings are a choice.

Reference: Vampire Survivors mixes straight lines, sine-wave flyers, walls and rings; Brotato uses
waves with rests and ranged enemies.

## Varied fight goals

Not every hex fight should be "survive N minutes". Built so far (`logic/goals.ts`, `config/goals.ts`):
each hex has a goal, shown on the map before you go in and at the start of the fight; the counter at the
top of the screen follows it. Goals are rolled from the hex and the number of finished expeditions
(`WorldProgress.expeditions`), so a hex keeps its goal for one expedition and may have another on the
next; the map itself does not change.

- **Survive** a time (built).
- **Hunt:** kill a number of enemies, more further out; no time limit, the spawn director keeps the
  pressure up (built). Later also a special target, e.g. a marked elite.
- **Find the light** (built for watchfires): first you search the dark. Only while you move, the search
  time runs (25 s in ring 1, +8 s per ring, give or take 20%); then the cold watchfire shows up just
  outside the view in the direction you walk, with "A faint glow in the dark!" and an arrow at the screen
  edge. By then the horde has grown. Standing next to it lights it in 6 s; away from it, the progress drains
  (all of it in 8 s); hits do not interrupt it. Once it burns the hex is cleared, and on later expeditions
  the hex rolls an ordinary goal.
  While you light it, its glow keeps enemies at bay (see softer endings below).
  Lanterns or beacons could work the same way later.
- **Find the dungeon** entrance (or another place) in the area.
- Perhaps: protect something, gather herbs, defeat an elite or a boss.

**Points of interest get their own goals.** Watchfires have one now (find the light, above). The same
idea fits dungeon entrances, camps and merchants.

Ideas to keep in mind: goals are chosen per hex by the world generator (seeded, so the map stays
deterministic), shown on the map before you go in, and have different rewards. A goal is a small
rule set in `config/` plus its check in `logic/`; the fight only reports progress. The first quest
(light a watchfire) already points in this direction.

## Herbs

- Herbs **grow in some hexes** (about a third), the map shows which; the others are empty, so
  finding herbs stays rewarding. Monsters do not drop them. Each biome has its own herb, and a rare
  Star Lily can grow anywhere from ring 3 outwards. Further rings grow more herbs.
- Fresh herbs every time a hex is entered. They **bloom one by one at random moments** spread over
  the fight, just off screen around the player, with a short hint. Nothing grows back during a fight.
- **Gathering:** stand next to a herb for about a second. Moving away resets it, a hit halves it.
- Arrows at the screen edge point to herbs just off screen. A fresh bloom keeps its arrow for
  10 seconds wherever you are; after that only nearby herbs have one.
- Gathered herbs are expedition loot: brought home safely, or lost on death (today they are halved;
  the decided target is to lose them, to be checked in play).
- Herbs are used for **potions with buffs**. Rare **seeds** found far out bring new plants to the
  herb garden.
- Later: **professions** (e.g. herbalist) with skills such as faster or uninterruptible gathering.
  The edge arrows could become a herbalist skill too; for now they are on for everyone.

## Endgame: the old tower

**No longer the goal (beta plan):** the Hearts of the Night took its place. The tower is still in the code
(`WORLD.towerRing`, the first quest, a deed, the deep dark starts after it); what becomes of it is parked.
As built:

- After your first return home, the village elder asks you to find an **old tower** at the edge of
  the map. Accepting reveals and marks it. A watchfire two steps out on the road to it is the first stop;
  the watchfires further out you find yourself.
- The way there is the incentive to travel far. Standing next to the tower completes the quest;
  its gate is **sealed for now**.
- What happens inside is still open: for example ever harder floors as an endless endgame, with
  bosses, rare rewards, and the highest floor as a measure of progress (fits seasons later).

## Village

- **Quests are handed in:** a quest with a reward pays it where it was given. Reaching its goal makes it
  ready, the villager shows a "!", and talking to them hands the reward over on a card (built: the first
  watchfire quest, 30 embers from the elder). The elder's first gifts, the lantern and a Phoenix Feather,
  show as icons in the dialogue, with a word about the trader who sells more feathers. A new game
  starts in the village: you walk to the elder, and his gifts lead you out to the map. A "!" marks a
  quest to take, a "?" a reward to collect.
- **Herb garden:** plant herbs found on expeditions to grow more of them.
- **Brewing:** turn herbs into potions at the cauldron. A potion uses up a few herbs.
- **Potions are drunk with a button during a fight**, not passive buffs: healing, haste and warding
  for now. You pack them into a small belt (3 slots) in the village; what you do not drink stays in
  the belt, also when you fall. Refilling is only possible at home.
- Passive buffs for a whole expedition are left for later ideas, e.g. a cooking profession with buff
  food, or items with passive effects.
- **Herbs in the garden grow in real time**, also while the game is closed.
- **No class and no skill tree** (decided): permanent progression is weapons, lanterns and a flat list
  of ember upgrades (see Weapons and Progression).
- **The Nest:** the undying fire in the middle of the village, where you wake up after a death. The
  village is a safe place: nothing bad happens while you are away.
- **Villagers** (decided in the beta plan; replaces rescuing villagers as a system):
  - from the start: the elder (quests, the lantern), the trader (Phoenix Feathers, recipes, buys
    herbs and spare equipment) and the herbalist (today the cauldron: potions, later the herb garden)
  - the blacksmith comes with the first boss: held captive at the first Heart of the Night, the
    blacksmith forges a new main weapon as thanks and from then on forges weapons from what the bosses
    leave, and merges two copies of a piece of equipment into a stronger one. (Today the blacksmith
    already stands in the walkable village without a job.)
  - further villagers only as story moments where a boss or place calls for one, not as a system.
  - parked: the herbalist gathers herbs in your lit land over time, to collect in the village.
- Farming must feel like a reward, never like a chore you have to do before playing.
- **Today** the village is a small place to walk around in (a first sketch of the art): the Nest with the
  Hearth, the cauldron, the trader, the armory, the deeds board and the elder's house; a menu of places walks
  you to each. Your house still opens the old menu screen with the stash and the belt.
- **Later** it becomes a place you walk around in with your character: your house (stash),
  the herb garden, the brewing cauldron, a merchant, a blacksmith and so on. Walking up to a
  building opens its panel.
- To make that switch cheap, every village feature is built as its own panel on top of pure
  logic in `logic/`. The menu opens a panel with a button; the walkable village opens the same
  panel at a door. Only the way to get there changes.
- On phones walking is slower than tapping, so the walkable village probably needs shortcuts
  (e.g. a button that takes you straight to a building).

## Long-term motivation

Why players go out into the world again and again (brainstorm, November 2026). Getting further and
stronger is the core, but on its own it wears off; it works when there is often something new to find.
Three layers:

1. **One run:** the build and choices along the way (hex rewards, cards, modifiers).
2. **The next runs: "what new thing do I get?"** Main weapons with modifiers, embers with permanent
   upgrades and unlocks, equipment, your land growing on the map.
3. **The big goal:** the Hearts of the Night with their bosses; later challenge levels and the deep dark.

Picked for the beta (see [beta.md](beta.md) and the roadmap in `CLAUDE.md`): pushing back the dark, Hearts
of the Night with bosses that bring main weapons, equipment, the Hearth as either-or choices.

**Parked ideas** (no plan yet, picked up when the above is played):

- _Weapon evolutions_ like in Vampire Survivors (a maxed weapon and a matching item become a new
  weapon, e.g. Chain Lightning + Volatile Hits = Thunderstorm). Modifiers do much the same for now.
- _Unlocks by playing:_ "kill 500 ghouls" unlocks an item, "win a fight with blades only" a variant.
- _Errands and rumours_ from villagers ("bring 5 moonblooms from the mire", "a light was seen in the east").
- _Places with a story in each direction_ (the herb witch's hut, the mine, the crypt; see below).
- _Bestiary, herbarium and card codex,_ each entry with a bit of lore and a small bonus.
- _Bounties_ on special elites.
- _Challenge levels_ after the tower, like Heat in Hades or Ascension in Slay the Spire.
- _The night strikes back:_ now and then the dark attacks a lit watchfire, an optional defence fight with
  a reward; ignoring it costs only that fire. Parked in the beta plan, not part of the core loop.
- _An endless map_ for "how far can I get", e.g. "the deep dark" beyond the tower, with records.
- _More extra weapons:_ mortar, fire trail, will-o'-wisps, a ward circle.

## Progression: guiding goal and ideas

**Guiding goal:** exploring must pay off in every direction, not only in one.
Every part of the map should hold a reason to go there.

The ideas below are **not decided**; they are collected here so nothing gets lost, and are picked
up one by one.

- **Watchfires** (built): one on the road to the tower and two in each direction. Their glow shows
  through the fog; lighting one (the "find the light" fight) reveals the land around it, heals you and
  makes it a waypoint (rest, fast travel, going home for free). Camps are gone.
- **Places with a story in each direction**, each unlocking something in the village (ideas from before
  the beta plan; the Hearts of the Night now carry this role first):
  - an abandoned mine in the hills: a lost master smith, ores, weapon variants
  - a herb witch's hut in the mire: rare potion recipes
  - a crypt of fallen guardians in the graveyard: a boss and the first equipment
  - a trading post or second village far out: a better merchant, selling loot, a far waypoint
- **Embers** (built, replaced gold): the currency. Monsters release the light they ate and you
  catch it in your lantern; traders accept embers because only they keep forges, lamps and potions
  going. Rare from normal enemies, more from elites, chests and hex rewards; herbs can be sold for them.
  They count at once: whatever you catch in a fight goes straight into the stash, also when you fall.
  Spent on lanterns, ember upgrades, recipes and Phoenix Feathers.
- **Merchant** (built, village): four lantern tiers (light +30%, +70%, +130%, for good; the
  Sunstone Lantern lights up the whole screen and could later come from a special place instead), potion recipes
  (start with the healing potion, buy the others), buys herbs. Later maybe seeds or maps; merchant
  points of interest on the map could sell rarer goods.
- **Treasure chest** (built): any enemy may leave a chest by chance, elites far more often. Chests stay rare on purpose: about one in 550 kills, at most one every 25 seconds from ordinary enemies, and the Fortune card can at most double the chance. Tapping
  it pops the lid, then its reels spin like a slot machine before stopping on the rewards: embers and usually one upgrade, sometimes
  three, rarely five. Later also equipment you keep (e.g. armour).
- **Lantern and light radius:** a better lantern means a bigger light radius in fights. For now
  light is only visual (see Look and feel); later it could matter for gameplay.
- **Mining and blacksmith:** ore veins in some hexes by biome, gathered like herbs. Decided: ores
  upgrade main weapons and buy the better lanterns at the blacksmith. Herbs and ores could share one
  "resource" system and fit professions later.
- **Equipment** (decided in the beta plan, not built; called equipment or gear, never "items", which are
  level-up cards): slots for armour, amulet, two rings and the lantern (for now still brighter tier by
  tier). Three rarities in the card colours: common pieces with plain stats that roll a little, magic ones
  with a small effect, legendary ones with one strong effect that changes how you play (more a trade-off
  than raw power). Two copies merge into a stronger one at the blacksmith. Found in the dark only (elites,
  chests, the hut, events; bosses a sure legendary). Finds go into a bag (about 8 places) that is lost on a
  fall; a find for an empty slot can be worn at once and is safe; swapping moves the old piece into the bag.
  Swapping between fights only. Stash and equipping in the village; spare pieces sold to the trader. The
  first piece drops after the first watchfire. About 15 pieces for the beta.
- **Deeds** (built): milestones of exploring, each earned once: reaching rings 2, 4, 6 and 8, the
  one, two, five and all watchfires, and the old tower. Each pays embers into the stash, and six
  of them unlock an upgrade at the Hearth, so exploring opens up the shop (they no longer give stats).
  Saved the moment they are earned, so they stay when you fall, and kept when the map is reset.
  The village shows which are earned and which are still open. They give the watchfires a real
  purpose and make even a failed expedition count. Open: whether a new season lets you earn them
  again; more deeds later (e.g. first elite, a dungeon cleared), maybe a recipe as a reward.
- **The Hearth as either-or** (decided in the beta plan, not built): the upgrades become pairs, one side
  of each chosen, switchable in the village, e.g. more health or faster regeneration.
- **Ember upgrades at the Hearth** (built, grew out of the trainer idea): a flat list of permanent
  bonuses bought with embers, like the power-ups in Vampire Survivors: health, damage, pickup radius,
  experience, speed, recovery, more embers, armor, cooldowns and a fourth belt slot. Each has a few
  ranks; rank n costs n times the first. Some are locked until a deed opens them. No refunds, so the
  choices count. Prices to be tuned by playing.
- **Layers of progression:** character (deeds, ember upgrades, equipment), weapons (main weapons,
  upgrades, variants), lantern, village (the blacksmith, garden), knowledge (recipes), world (your lit land,
  the Hearts put out, how far you get).

## Seasons

- Every season everyone plays **the same map**, generated from a shared seed.
- Goal: get as far as possible. Progress is how far your waypoint network reaches.
- **Model: Diablo or Path of Exile seasons, not Tarkov wipes.** A season should feel fresh without
  taking away what players care about; in a single-player phone game a full wipe mostly drives
  players away.
  - _New:_ a map from a new seed and new content (e.g. a biome, a weapon or a villager).
  - _Reset:_ the map, lit watchfires and your lit land (so the near rings are played again with fights),
    maybe embers (open).
  - _Kept:_ the village, its villagers, weapons and their upgrades, lanterns, equipment, recipes.
  - _Season goals_ with rewards that stay (e.g. a weapon variant or a lantern look).
- In the fiction each season is a new **Long Night** (see lore.md).
- Seasons are a live-service promise (new content every few months). The game must be complete
  without them; they come as an extension.
- Leaderboards are **not planned** for now. Players are driven more by their own goals (further
  rings, new weapons). A season ranking can still be added later; it needs a server and a fair answer
  to veterans starting stronger.

## Look and feel

- **Mood:** dark fantasy in the spirit of Diablo 2. Night is the central theme.
- **Fog over the map:** slow night fog drifts over the whole world map. Explored hexes stay readable
  through it, unexplored hexes stay black, and the village and every lit watchfire add warm light
  around them without clearing the fog away (`ui/mapFog.ts`, values in `config/mapFog.ts`).
- **Light matters:** the player carries a light, torches and watchfires are islands of light in the dark.
  Light radius could become a stat (potions, lanterns, ember upgrades), and enemies could be more dangerous in darkness.
- **Story in the background:** short lines, item texts and places instead of cutscenes (see lore.md).
- **Fight ground** (built, `config/decor.ts`): each biome's ground tile is broken up by large soft patches and by details scattered over it (plants, stones, bones, puddles, stumps, graves ...), placed from the hex's seed so a hex always looks the same. Muted and dark on purpose: nothing may be mistaken for pickups, herbs or enemies. Later: taller things with depth sorting, per-biome ground variants (paths, water edges).
- **Perspective: 3/4 top-down** (decided). Readable on phones, the usual view for survivors-likes, and
  far more art is available for it than for isometric (which needs every character in 8 directions).
- **Art in steps:** free art first (LPC characters, darkened to fit the night), replaced later by
  better, possibly paid art in the Diablo 2 / Darkest Dungeon mood. Art is set up in config, so a swap
  means new sheets, not new code. Licences must allow a public repo and website (see CREDITS.md).

## Platforms

- Web first (playable via GitHub Pages), then installable PWA, then native apps
  (Capacitor for Android/iOS, Tauri for desktop).
- Mobile first: short sessions, one-thumb movement, big buttons.

## Open questions

- How long should a full expedition take?
- Final title: "Nightwatch" is a working title. The theme (night, light, the Nest, watchfires) is
  decided, see lore.md.
- Which main weapons at the start, and which special skill each one brings?
- Which herbs and ores exactly, and what they are used for in detail?
- Do embers reset with a new season?
- Prices: Phoenix Feather, ember upgrades, lanterns.
- Walkable village: when to build it (ideally with real art), and how shortcuts work on phones.
- Art source: asset packs, 3D models rendered to sprites, or commissioned pixel art.
- Online features (season rankings, maybe co-op) and whether they are needed at all.

## Full game in steps

What a complete game could look like:

| Area        | Scope                                                                                                       |
| ----------- | ----------------------------------------------------------------------------------------------------------- |
| World       | Endless hex map, your land of light growing over it, a Heart of the Night per biome region near the village |
| Village     | The Nest, the elder, herbalist and trader from the start, the blacksmith from the first boss                |
| Weapons     | Six to eight main weapons, each with its own special skill and two to three variants                        |
| Progression | Lantern tiers, weapon upgrades, equipment, ember upgrades as either-or choices, herb garden                 |
| In a run    | Level-up cards, potions in the belt, elites, one boss per biome, event hexes                                |
| Endgame     | The deep dark for records; what becomes of the Old Tower is open                                            |
| Later       | Seasons, maybe a season ranking                                                                             |

The order towards the public beta is in [beta.md](beta.md) (milestones B1–B6). Seasons come after it.
