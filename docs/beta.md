# Nightwatch – Beta plan

**Status: draft (December 2026), to be discussed.** This plan turns the game from a set of working systems
into something strangers on itch.io enjoy for hours. It sits on top of [vision.md](vision.md) (the target
game) and [lore.md](lore.md) (the world); where they disagree, this plan decides what comes first, and
vision.md is updated once a part of it is agreed (see "Changes to the vision" below).

## The goal in one sentence

> A public beta on itch.io where a new player understands the game in five minutes, wants to go "just one
> more expedition" for hours, and sees their own light spread over a dark world: every watchfire pushes the
> dark back for good, and every biome's Heart of the Night is a goal on the horizon.

There is no date. The beta is done when the checklist at the end is met, not when a feature list is.

## Why it does not feel right yet

An honest look at the game as of PR #108:

1. **No felt reason to go out.** Embers and Hearth upgrades are numbers. There are no goals you can
   picture, and an expedition rarely leaves a mark on the world or changes how the next one plays.
2. **No visible progress on the map.** Lit watchfires show a little land around them, but the world looks
   almost the same after ten hours as after one.
3. **A patchwork look.** Map tiles from one pack, LPC village and characters, our own fight ground, and
   geometric placeholders for bats, chests, gems, icons and much of the UI. Each piece is fine; together
   they do not read as one world.
4. **No sound and little impact.** No music, no sound effects. Hits, level-ups, chests and coming home
   feel flat without them.
5. **No thread through the first hour.** A new player does not know what to work towards after the first
   watchfire.

More systems will not fix this. The beta adds one idea that ties the existing systems together (pushing
back the dark) and otherwise makes what exists feel good, connected and worth chasing.

## Reference games: what we take from each

| Game              | We take                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Darkest Dungeon   | The mood: a dark, worn world, light against the dark, short heavy lines of text, places that tell a story                                              |
| Hades             | Readability and impact (clear silhouettes, strong hits, a juicy reward moment), villagers with a bit of life, a reason to go out again after every run |
| Vampire Survivors | The fight: simple to start, builds that escalate into chaos, constant small rewards                                                                    |

## The core idea: pushing back the dark

The world is dark; the village is a small island of light. Every watchfire you light pushes the dark back
**for good**, and the lights grow together into your land. The fights are always at the edge of your light.

### Rules

1. **The light.** The village lights only itself, so a new game starts with fights in ring 1. A lit watchfire lights its own hex and one ring
   around it (`radius 1`, to tune).
2. **Lights connect.** When two lit areas touch or are close (a gap of one hex, to tune), the gap fills and
   they become one patch of light. A watchfire lit far out shines alone until the gap to your land is closed.
   On the map your land grows as one warm patch.
3. **No fights in the light.** Lit hexes are yours: you walk through them freely in any direction, without a
   fight. The path rule ("only one ring further out", "the dark closes behind you") applies in the dark only.
4. **Expeditions start at the edge of your light,** at any lit hex next to the dark, not only in the village
   or at a watchfire. You step straight from the light into the first fight.
5. **The dark is where everything happens:** fights, "?" events, elites, hex rewards, unlit watchfires. The
   rule "hexes reset after an expedition" applies to dark hexes only.
6. **Small gifts of the light:** merchants and places in the light are safe to reach. Later the herbalist
   can go out into the light again: as thanks they gathers herbs there over time, more the larger your land,
   and you collect them in the village (see Parked).

### The Light's Blessing: strong enough at the edge

With the near rings lit, there is no warm-up on the way out, and level-ups only last one expedition. So:

- Setting out from the light grants a few level-ups at once, more the further out the edge is. You pick the
  cards one after another before the first fight, so the build starts at the gate.
- It is a little less than what fighting your way there would have brought, so the edge stays hard but fair.
- It fits the story: the light you won carries you.
- Open: whether it is there from the start or grows as a Hearth upgrade (for example a few ranks that add
  level-ups). Tune by playing.

### Hearts of the Night and bosses

- Every biome region near the village holds a **Heart of the Night**, guarded by a boss.
- **The Heart's grounds:** while the Heart beats, the land around it (about two rings, to tune) stays dark;
  no watchfire there can light it, and it never counts as lit. Your light can only reach the edge of the
  grounds, so the light becomes a road towards the Heart.
- **The way to the Heart is a run of its own:** from the edge of your light you fight through the grounds,
  about three to four dark hexes, to the Heart. They are rolled anew for every attempt (goals, rewards,
  events, a chest or an elite), so every attempt builds a different run. The Light's Blessing gives the
  start; the grounds give the build.
- **A last rest at the gate:** before the boss a quiet hex (a dying fire) heals you and lets you look over
  your build, like the fountain before a boss in Hades.
- **Better chances on every attempt:** a lost attempt still brings embers and maybe a piece of gear worn
  at once; the Hearth and gear make the next one stronger. The boss shows its attacks clearly (warning
  circles, a pause before a strike), so players also win by learning it.
- Beating the boss **always brings a new main weapon** and **lights the land around the Heart for good**, so
  the whole biome region can become yours. The boss's reward is secured at once: a fall later on the same
  expedition does not take it away.
- The first boss frees the **blacksmith** (see Villagers), who forges the weapons from what the bosses leave.
- Open: whether weapon fragments stay as a find of their own (for example to upgrade weapons or equipment at
  the blacksmith) and whether they are lost on a fall.
- The beta's goal: put out the Hearts of the beta's biomes. Further out the regions repeat with more Hearts
  later; the endless map and the deep dark stay open for records.

### An expedition, as it plays

> I leave the village. My light already reaches ring 4 in the forest. I walk to the edge without a fight,
> see my lit land behind me and the dark ahead. Setting out, the Light's Blessing gives me four cards. I
> fight three hexes into the dark and light a watchfire; its light joins mine and the patch on the map grows
> into the forest. In the middle of the forest the Heart of the Night pulses; next time my light reaches it.

## Villagers

No rescue system. The village has its people from the start, and one story moment adds the blacksmith:

- **From the start:** the elder (quests, the lantern), the trader (Phoenix Feathers) and the herbalist
  (herbs and potions).
- **The blacksmith comes with the first boss:** held captive at the first Heart of the Night. Back in the
  village the blacksmith forges a new main weapon as thanks and says: bring me what the other Hearts' guards
  leave behind and I will make more from it. Bosses, the blacksmith and main weapons become one chain.
- Further villagers only if a later boss or place calls for one, as a story moment, not as a system.

## Equipment: lasting progress with choices

Today lasting progress is the lantern tiers and the Hearth, ten plain stat bonuses that end up all bought
the same way. The beta adds equipment like in an RPG, and turns the Hearth into choices.

### Equipment

- **Slots:** armour, amulet, two rings and the lantern. Few slots, so every choice matters.
- **Three rarities,** in the colours the level-up cards already use:
  - _Common:_ plain stats, the filler (a ring with more health, armour with less damage taken). Their values
    roll a little within a range, the touch of random loot.
  - _Magic:_ stats plus a small effect.
  - _Legendary:_ one strong effect that changes how you play, for example:
    - _Ember Ring:_ kills leave burning ground for a moment.
    - _Warden's Amulet:_ less damage taken inside your lantern's light.
    - _Mail of the Fallen:_ once per fight, survive a deadly hit.
    - _Greedy Ring:_ twice the embers, less health.
- **Upgrading at the blacksmith:** two copies of the same piece become one of a higher rank with a stronger
  effect. Finding a piece again does nothing else on its own.
- **The lantern slot:** for the beta the lantern stays what it is, brighter tier by tier. Lanterns with
  their own effects come later (see Parked).
- **Found in the dark only:** elites, chests, the hut, events; bosses bring a sure legendary piece. This makes
  the front worth even more.

### Carrying and losing

- **What you wear is safe; the bag is not.** Finds go into a bag on the expedition. Everything in the bag is
  lost on a fall and goes to the stash when you come home.
- **Put it on at once:** a find for an empty slot can be worn straight away, and then it is safe.
- **Swapping:** with the slot taken, putting on the new piece moves the old one into the bag, where it is at
  risk until you are home. So the question is: wear the new ring now and risk the old one, or carry it home?
- Swapping happens between fights (on the map or at a watchfire), not in the middle of a fight.
- **The stash and equipping at home:** a panel in the village (for example in the house) for everything you
  own and what you set out with. Pieces you do not need can be sold to the trader for embers.
- The bag's size does not matter much at first; start generous (about 8) and tune by playing.

### Guard rails

- **A name of its own:** level-up cards already have "items" (`config/passives.ts`); this is **equipment**
  (gear) in code and text, so the two never mix.
- **Gear must not outshine the run:** the level-up build stays the heart of a fight. Commons are small steps,
  legendaries are trade-offs or new ways to play rather than raw power, and the ring difficulty is checked
  with gear on.
- **Effects of their own:** legendary effects do not copy what a level-up card already does.
- **A clear compare view on the phone:** new piece next to the worn one, the difference in one look.
- **Brought in step by step:** the first piece drops after the first watchfire, so a new player meets one
  system at a time.

### Scope for the beta

A complete system with a small number of pieces, so it can be tuned:

- a first set of about 15 pieces (8 common, 4 magic, 3 legendary; one legendary per beta boss),
- the bag, the stash and the equip panel,
- the blacksmith's upgrade from two copies can come last, or right after the beta if time runs short.

### The Hearth as either-or

- The upgrades become pairs, and you pick one side of each, for example more health **or** faster
  regeneration, more damage **or** more speed. You can switch at any time in the village.
- Small to build, and the Hearth becomes a place of decisions instead of a list to buy through.

## The golden path

What a new player should live through. Everything in the beta serves this path; what does not is parked.

- **Minutes 0–5: the hook.** A title screen with music. You wake by the Nest; the elder gives you the
  lantern and points out into the dark. The first fight is easy and loud: hits that feel strong, a level-up
  within the first minute, the first card choice.
- **Minutes 5–30: the loop clicks.** You light the first watchfire and see its light join the village's on
  the map. You come home, spend embers. The elder tells you of the Hearts of the Night.
- **Hour 1: a goal of your own.** You push your light towards the nearest Heart, starting from the edge with
  the Light's Blessing. You meet the first boss and probably lose.
- **Hours 2–5: the land grows.** The first Heart falls, the blacksmith arrives and forges a new weapon. The
  next biomes, more Hearts, rarer events, deeper rings, a first ring or amulet that changes how you play.
  Every expedition leaves a mark: more light, a piece of equipment, a deed, a record.
- **The end of the beta:** the Hearts of the beta's biomes are out. The map shows a large patch of light
  in a dark world. The deep dark stays open for players who want records.

## Pillar 2: one world

- **Decide the art direction first** (see the options below), then write a short style sheet: sprite size,
  outline rule, palette, perspective, how light and shadow look. Every new asset is checked against it.
- **Replace every geometric placeholder** in sight: bats and other enemies, pickups (gems, chests, embers),
  event props, goal and reward icons, the UI.
- **One UI skin:** frames, buttons, fonts and icons in one look that matches the world (worn wood, iron,
  parchment, warm light), the same in the village, on the map and in fights.
- **Map and fight belong together:** a biome's hex tile, its fight ground and its enemies share colours,
  so stepping from the map into a hex feels like walking into that place.
- **Light as the visual signature:** warm light against a cold night everywhere (the Nest, watchfires, the
  lantern, events, your land on the map), with the same rules for how it looks.

## Pillar 3: how it feels

- **Music:** a theme for the title and the village, a quiet one for the map, fight music that grows with
  the spawn director's surges, boss music. Ambient night sounds under it.
- **Sound effects** for every frequent action: hits and kills per weapon, the player getting hurt, level-up,
  picking things up, chests, lighting a watchfire, the Phoenix Feather, UI taps.
- **Impact:** hit flashes, small knockback and shake where it counts, enemy death effects, numbers that pop.
- **Moments that matter get a moment:** the first level-up, a legendary card, a chest, lighting a watchfire
  and seeing the light spread on the map, a Heart going out, coming home.
- **Transitions:** from the village to the map and into a fight, so the game feels like one place, not
  separate screens.

## Also needed for a public beta

- **First five minutes without help:** learning by doing, with a few one-time hints; nothing that needs the
  dev tools.
- **A title screen and a start menu,** settings (sound, music, the existing device settings), credits.
- **Performance on phones:** a steady frame rate with a full horde on a mid-range phone.
- **Save safety:** saves must survive updates; a way to export or back up a save.
- **Balance pass by playing:** the whole golden path, without dev jumps, several times.
- **The itch.io page:** screenshots, a short trailer or GIFs, a description, a feedback channel.
- **Release hygiene:** dev tools and the reset button off (`DEV_TOOLS`, `SHOW_RESET_BUTTON`).

## Art direction: options to decide

| Option                        | What it means                                                                                                  | Pros                                                  | Cons                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| A. Stay with LPC and unify it | Keep the LPC characters and village; recolour and darken everything into one palette; draw the gaps ourselves  | Free, starts now, matches what is already there       | LPC looks generic and friendly; few fitting monsters; hard to reach a dark, unique look  |
| B. One paid asset family      | Buy a matching set from one artist (characters, monsters, tiles, UI, effects) in a dark fantasy top-down style | Coherent at once, affordable (often 10–60 € per pack) | Others use the same packs; must cover monsters, UI and tiles in one style; licence check |
| C. Commissioned key art       | Pay an artist for what defines the game (player, enemies, bosses, UI, key places), packs for the rest          | A unique look, exactly the mood we want               | Costs real money and time; needs a clear brief and a style sheet first                   |

**Recommendation:** decide between B and C after a short look at what packs exist in the style we want; a
mix (B for tiles, effects and filler, C for the player, bosses and UI) is likely best. Whatever is chosen,
the code is ready: art is set up in config (`config/sprites.ts`, `config/ground.ts`, the village scripts),
so a swap means new files, not new code. Sound can start now, whatever the art becomes.

## Milestones

Each milestone is a handful of small PRs, each planned before it is built. A playtest closes each one.
This is a lot of work and that is fine: there is no date, and each milestone already makes the game better
on its own.
The order puts what changes the core loop, the map and the save first, and the polish after it, so sound and
art are made for things that already exist.

Items marked _(can slip)_ are wanted for the beta but may move behind it if a milestone grows too long; the
rest is the core of each milestone.

1. **B1, pushing back the dark:** lit land that grows and connects, no fights in the light, setting out from
   the edge, the Light's Blessing, the map showing your land, the path rule for the dark only and a fresh look
   at the Phoenix Feather's price. A map reset (generator version bump) and a save version bump. It answers
   the biggest gap first: a reason to go out.
2. **B2, Hearts, bosses and enemies:** a Heart of the Night with its grounds and a boss per near biome region,
   a new main weapon from every boss, the blacksmith freed by the first boss, the elder's lines that lead
   there. The sleeping beast's planned mechanics (leap and slam, rage at half health) are a first step for
   bosses. With the same tools: elites with a mechanic of their own (small heralds of the bosses), and one or
   two enemy types of its own per beta biome (ranged, runners that pass by, bat flocks sweeping across)
   _(the enemy types can slip, except one new type per biome)_.
3. **B3, sound and impact:** music and sound effects with settings for both, hit and kill feedback, the key
   moments (the light spreading, a Heart going out, a boss falling), a title screen, and the swarm's
   finetuning, so a crowd moves smoothly instead of shoving.
4. **B4, equipment and choices:** the house panel in the village (stash, belt, equipment), the slots, the bag,
   about 15 pieces in three rarities, drops in the dark and from bosses, the Hearth as either-or pairs and
   unlocks there (extra weapons and cards join the runs once unlocked), two or three new extra weapons (for
   example a mortar against crowds, a weapon that leaves traps), last the blacksmith's upgrade from two
   copies _(can slip)_. A save version bump.
5. **B5, the look:** the swap to the chosen art: enemies, bosses, pickups, equipment icons, event props, the
   map's light, the UI skin.
6. **B6, ready for strangers:** onboarding (the elder's lines and a one-time hint on the path rule and the
   light), a balance pass over the whole golden path (with a check that experience keeps up with enemy
   health), phone performance, save safety, release settings, the itch.io page.

**In parallel, from now on, without code:** settle the art direction (look at packs, set a budget, maybe
find an artist) and write the style sheet, so the decision stands when B5 begins. A few plain hit and kill
sounds may come early as a small PR in between, if playing without sound gets in the way; music and the full
feedback stay in B3.

## Changes to the vision

Once this plan is agreed, vision.md and the roadmap in CLAUDE.md change in these places:

- **The old tower is no longer the goal.** It is already in the code (`WORLD.towerRing`, the deep dark starts
  after it, a deed); what becomes of it is decided later (see Parked).
- **Rescuing villagers is dropped** as a system; the blacksmith comes with the first boss instead of being in
  the village from the start (the blacksmith stands there today but has nothing to do yet).
- **Watchfires give protection after all:** lit land has no fights. "Watchfires give orientation, not
  protection" and "hexes reset after an expedition" change for lit land.
- **Expeditions start at the edge of the light,** with the Light's Blessing.
- **Bosses guard Hearts of the Night** and give both a new main weapon and light.
- **Equipment** (armour, amulet, two rings, the lantern) with unique pieces joins the lasting progress, and
  the Hearth becomes either-or pairs. Chests get equipment as the vision already planned.

## Parked until after the beta

Kept as ideas, not worked on now unless a milestone needs them:

- **The night strikes back:** now and then the dark attacks a lit watchfire, an optional defence fight with a
  reward; ignoring it costs only that one fire. Not part of the core loop.
- **The herbalist gathers in the light:** passive herbs from your lit land, collected from the herbalist in the village;
  a reward for the land you won. Needs a cap or a slow rate so it does not replace gathering in fights.
- **The old tower:** what it becomes (a place in the deep dark, an endgame, or nothing).
- **Starting over in the near rings:** playing the early land again with fights, with a new season's map or
  after deleting the save. No separate mode for the beta.
- More "?" events (feather shrine, dark altar, echo stones). Tuning the hut's ambush by real play.
- Seasons, rankings, online features.
- The herb garden, ores and the blacksmith's upgrades (open: see the questions below).
- **Lanterns with their own effects** (one that slows enemies in its light, a small one that brings more
  embers, one that flares up on a hit) instead of brighter tiers.
- **Weapon aspects at the blacksmith** (like Hades: two or three ways to play each main weapon).
- More extra weapons and items, weapon evolutions, a bestiary and codex.
- PWA and native apps (a PWA may come with B6 if it is cheap).

## Open questions

- **Light:** how big the gap may be for two lights to connect.
- **The Light's Blessing:** how many level-ups per ring; there from the start or a Hearth upgrade.
- **Hearts:** how many for the beta (one per biome region next to the village: five today, or fewer biomes
  but more distinct); where exactly a Heart sits in its region; how many hexes its grounds are deep.
- **Scope of the core loop:** are the herb garden and ores part of the beta, or is the loop of embers,
  Hearth, potions and main weapons enough?
- **Main weapons in the beta:** bolt and boomerang plus one per beta boss?
- **Weapon fragments:** keep them as a find of their own (for upgrades at the blacksmith), and are they lost
  on a fall?
- **Art and sound:** which option, and what budget for packs, an artist or a composer?

## Playtest loop

Every one or two weeks, and at the end of every milestone: play 30–60 minutes the normal way, without dev
jumps, ideally also watch one other person play without helping. Note down briefly:

- where it was boring,
- where you were confused or did not know what to do,
- where it was fun or exciting,
- what you wanted to do but could not.

The next PRs come from these notes. A milestone is done when its part of the golden path feels right in a
playtest, not when its list is ticked off.

## Beta checklist

- [ ] A new player plays the first 30 minutes without help and knows what to do next
- [ ] Every frequent action has a sound; music in the village, on the map and in fights
- [ ] Lit land grows and connects on the map; no fights in the light; setting out from the edge works
- [ ] A Heart of the Night with a boss per beta biome; the blacksmith and a new weapon from every boss
- [ ] Equipment with unique pieces found in the dark; the Hearth offers real choices
- [ ] No geometric placeholder left in normal play; one UI skin everywhere
- [ ] Steady frame rate on a mid-range phone with a full horde
- [ ] Saves survive updates; release settings on
- [ ] The itch.io page is ready
