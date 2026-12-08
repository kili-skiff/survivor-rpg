# Nightwatch – Survivor RPG

A survivors-like game in the spirit of Vampire Survivors, with RPG progression and active skills.
Goal: web first, native apps later (Capacitor for Android/iOS, Tauri for desktop).

**Read [docs/vision.md](docs/vision.md) before planning features.** It describes the target game
(village, hex world, expeditions, weapons, herbs and potions, seasons) and its open questions; its
section "Decided, not built yet" lists where the code still differs from the target.
The world, story and in-game terms (Embers, the Nest, watchfires) are in [docs/lore.md](docs/lore.md).
**The current focus is the beta plan, [docs/beta.md](docs/beta.md):** the way to a public beta on itch.io
(pushing back the dark, Hearts of the Night, equipment, sound, art) in milestones B1–B6. New work follows
its order; what it parks waits until after the beta.

## Stack

- Phaser 4 (Arcade Physics), TypeScript (strict), Vite
- Tests: Vitest (game logic only), linting: ESLint, formatting: Prettier
- Node 22+

## Commands

- `npm run dev` – dev server, also reachable on the local network (phone: http://<PC-IP>:5173)
- `npm run check` – typecheck, lint, tests and build. **Run before every commit.**
- `npm run build:single` – everything in one HTML file (dist-single/) for quick sharing
- Dev mode: on in `npm run dev`, and in any build with `?dev` in the URL (e.g. a PR preview).
  Test helpers: "+herbs +embers" and "arena" in the village (the test arena: a fight outside the map that
  saves nothing, the whole screen lit, no goal; falling only counts and refills health; switch between a
  horde of a chosen ring and standing dummies; the readout adds damage per second, total damage, kills per
  minute and the share of each weapon and modifier effect in a box on the right (tap to fold it); "reset", "leave"; "log"
  saves a measurement with its build, "copy" copies all of them as text; dummies have a normal enemy's health
  and fill up instead of dying; `dev/arenaLogic.ts`); "reveal" (fog off on screen only), "light fires" (lights every watchfire, or puts them all out) and
  "jump here" and "sideways 0-3" (how many sideways steps per ring the path rule allows, `dev/devPath.ts`) on the map
  (all but "jump here" folded away behind one "DEV ▸" button in the header, so a stray tap changes nothing),
  and below the header the lit land prototype (`dev/devLight.ts`, `logic/lightLand.ts`): "light" (cycles off, on with the village
  lighting only itself "village r0", on with ring 1 lit too "village r1"), "fire r1-3"
  (a lit watchfire's light radius), "edge -0 to -4" (how many rings easier the first dark hex plays; each
  later step one ring less; never easier than the steps taken), "bridge 0-3" (gaps between two lights that close) and "pockets on/off" (dark pockets
  in your land stay lit once cleared) and "reset to defaults" (the `LIGHT` values with the light on, and the
  config's sideways steps), kept per device; in a fight a foldable "DEV" panel (its header shows the frame rate and enemies and names the active
  modes; tapped, it shows the details and the buttons in short groups; it hides while a menu is open) with
  "clear" (wins the fight), "god" (no damage, much stronger, whole screen lit), "elite" (spawns one) and
  "level up" (opens a level-up menu), "wild" (every weapon and item at its highest level), "🎲 build L10"
  with − and + (a random build as a real run could bring at that level: three cards per level-up, one taken
  the way a typical player leans, a random modifier at modifier levels), "pick upgrade"
  (a paused list of every upgrade that could come now, each weapon level step on its own, and a "mods" tab
  with the modifiers of the main weapon; tap to take it),
  "weapon" (swaps the main weapon for the next one at level 1) and
  "invincible" (no damage taken or dealt, whole screen lit; for watching a horde in peace; replaces god mode),
  "autopilot" (moves like a player who kites: away from close enemies, circling where it started;
  `autopilotDirection`; for measuring how hard a ring is),
  a damage meter on the right in every fight (damage per second, kills per minute, total, a bar per weapon and
  modifier effect; tap to fold it; `dev/DevDamageBox.ts`),
  `?dev&nodecor` in the URL (plain fight ground without details and patches, to compare the frame rate),
  and a readout that is always visible: FPS (average, worst frame of the last half second; lights up below 50 FPS),
  living enemies, kills per minute (last 30 s) and the spawn director's phase with its pressure; "copy stats" (village, fight panel, result screen: the last expedition as text to paste into a chat, with date, balance numbers and per fight the time, level-ups, enemies, health lost, close calls, chests, damage shares and build; `dev/expeditionStats.ts`, kept under its own device key, not in the save); "reset save" in the
  village (second tap confirms; device settings stay; shown to everyone while `SHOW_RESET_BUTTON` in
  `src/config/build.ts` is true, so switch that off for a release); "all deeds" in the deeds panel. All dev code lives in `src/dev/`; every call into it is marked
  `// DEV:`. For a release set `DEV_TOOLS = false` in `src/dev/devMode.ts`, or delete `src/dev/` and
  the marked lines.

## Deployment

- `main` is published to https://kili-skiff.github.io/survivor-rpg/ (workflow `deploy.yml`, branch `gh-pages`).
- Every pull request gets a preview at `https://kili-skiff.github.io/survivor-rpg/pr-preview/pr-<number>/`;
  the link is posted on the PR (workflow `preview.yml`). Never touch `gh-pages` by hand.

## Architecture

```
src/
  config/    Game data: weapons, items, skills, enemies, herbs, potions, merchant, villagers and quests,
             deeds, segments, world, map tiles, map fog, footsteps, character sprites, ground tiles, balancing (NO Phaser)
  logic/     Pure game logic (NO Phaser, tested): stats, XP, upgrades, spawning, segments, save data,
             hex math, seeded RNG, world generation, world progress, expeditions and journeys, footsteps,
             potions (brewing, belt, buffs), lantern pendulum physics, the death and rebirth timelines (`deathSequence`, `rebirth`) and the greeting when you wake up, merchant (embers, lanterns, recipes), the Hearth (ember upgrades), ring difficulty, horde steering and enemy behaviours (swarm, behaviors), the spawn director (waves, breathers, rings and walls), chests,
             quests, deeds, device settings, fog noise, the scatter of ground details (`decor`), the stat list and the icon summary of a build (`statLines`, `buildSummary`), the walkable village (station zones, finding a way
             around houses), the touch stick
  entities/  Pooled Phaser objects (Enemy, Projectile, Pickup)
  input/     InputState: one input layer for touch, keyboard, later gamepads
  systems/   Gameplay behaviour, one job per file:
    weapons/   one class per weapon + factory in index.ts
    skills/    active skills (e.g. Frost Nova)
    PlayerController, PlayerHealthBar (small bar under the player's feet), EventSystem (what waits on an event hex) and HutInterior (the room inside the hut), LanternSystem (the carried lantern, also its going out and lighting again), RebirthFx (the burst of fire in the Nest when the watchman wakes up), GroundDecor (plants, stones and bones scattered over the fight ground, placed by `logic/decor.ts`), EnemySystem, PickupSystem, HerbSystem, PotionSystem, LightingSystem,
    DamageNumbers, VillageAmbience (sparks, smoke, bats and fog in the walkable village)
  panels/    Village panels (CauldronPanel, MerchantPanel, DeedsPanel, ArmoryPanel, HearthPanel, DialoguePanel, RewardCard) and the build page (BuildPanel: weapons, skills, items and stats; used by the fight's pause menu and the map's menu) and MenuPanel (a pause-style list of buttons): drawn on top of any scene,
             logic lives in logic/
  scenes/    Boot (placeholder graphics), WorldMap (hex map, travel), Village (the walkable village: map,
             walking, night light) with VillageHud on top (menu of places, station button, touch stick, panels),
             VillageMenu (the village as a menu: stash, belt, panels; opened in the house, and the whole village
             where its art is missing, e.g. in the single-file build),
             Game (one fight, owns run state, wires systems), UI (HUD, touch, menus during a fight)
  ui/        Display helpers (pixel density, safe area), colors, the drifting night fog on the world map (mapFog), chips with tooltips for the fall screen and the pause menu's build page (`ChipBoard`)
  dev/       Dev-only test helpers behind one switch (DEV_TOOLS); calls are marked `// DEV:`
public/assets/  Art files served as they are (tiles/ for the world map, sprites/ for fight characters,
                ground/ for the fight ground, one seamless tile per biome, village/ for the walkable village)
scripts/lpc/    Builds the character sheets (fighters and villagers) from LPC layers (Python + Pillow; see the script's header)
scripts/ground/ Generates the ground tiles, the scattered details (`decor.png` atlas), the soft patches over the ground and the hut's floor and walls (`build_hut.py`) (Python + Pillow + numpy; our own art, replaceable)
scripts/village/ Builds the walkable village from LPC packs: map (Tiled JSON), ground tiles, props atlas
                (Python + Pillow; see the script's header); the art is a first sketch, to be replaced
```

## Rules

1. **Data-driven:** Add new weapons, items, skills and enemies in `src/config/` first.
   Behaviour goes into `src/systems/`: a new weapon is a new class in `systems/weapons/`,
   registered in `systems/weapons/index.ts`. Systems talk to the game through `CombatContext`.
   The GameScene only owns the run state and connects systems; keep gameplay logic out of it.
2. **logic/ and config/ never import Phaser.** ESLint enforces this. New logic there gets tests.
3. **Object pooling:** Reuse enemies, projectiles and pickups via Phaser groups with `maxSize`;
   never create and destroy them inside the game loop.
4. **Input only through `InputState`.** The GameScene knows nothing about keys or touch events.
5. **Scene restarts:** Scene instances are reused. Reset all state in `create()` and remove
   event listeners in the `shutdown` event.
6. **Save data:** Format changes bump `SAVE_VERSION` and extend `migrate()`.
7. **Mobile first:** Check every UI change in portrait and landscape. Scale UI sizes with `this.u`.
8. **Phaser 4:** `setTintFill()` no longer exists; use `setTint(c).setTintMode(Phaser.TintModes.FILL)`.
   Phaser ships its own guides in `node_modules/phaser/skills/`.
9. **Language:** Everything is in English: code, comments, docs, commit messages, PRs and in-game text.
10. **World determinism:** The map is generated from a seed and never saved; only player
    progress (`WorldProgress`) is saved. World generation must use `logic/rng.ts`, never `Math.random`.
    Every change to world generation bumps `SEASON.generatorVersion` in `config/world.ts`, which resets
    map progress. Seasons (a new shared map now and then) come later; don't call map resets seasons.
11. **Git:** Small commits, one feature per branch. Claude may be listed as co-author
    (`Co-Authored-By`), but commit messages and PR descriptions never contain session links.
12. **Village features are panels:** garden, brewing, merchant and so on each get their own panel
    on top of logic in `logic/`, so the menu village can later become a walkable one (see vision).
13. **Assets by others:** Only use art, sounds or fonts whose licence allows a public repo and website.
    Record each one in `CREDITS.md` (author, source, licence) when it is added.
14. **Art is swappable:** the game is 3/4 top-down. Character art is set up in `config/sprites.ts`
    (sheet, scale, hitbox height, animation speed); keep it there so better art can replace it later.
    Enemies without a sprite, or with a sheet that fails to load, show their placeholder texture.

## Workflow

- Reply in the language the user writes in; everything in the repo stays English (rule 9).
- **Plan before building.** For every feature, first lay out the plan (what, how, which files, open
  questions) and wait for the user's go before writing code. Small fixes and number tweaks the user asks
  for directly are the exception.
- Work on a feature branch and open a pull request. The user tests the PR preview and merges.
- The platform may append a session link to PR descriptions; remove it (rule 11).
- Before UI changes go into a PR, check them in a real browser in portrait and landscape
  (Playwright and Chromium are usually available; `window.__game` exposes the game in dev builds).

## Roadmap

### The beta (current focus)

The milestones of [docs/beta.md](docs/beta.md), in this order. Each is a handful of small PRs, each planned
before it is built, and a playtest closes it. The milestones below them are the history and the backlog.

- [ ] B1, pushing back the dark: lit land that grows and connects, no fights in the light, setting out from
      the edge, the Light's Blessing, the map showing your land, the path rule for the dark only, the
      Phoenix Feather's price (map reset, save version bump). First a prototype to try how it plays, behind
      a dev switch (built): the village and lit watchfires light the land around them (`LIGHT` in
      `config/world.ts`), lit land is walked through without a fight and tinted warm, any dark hex at its edge
      sets out, walking back into the light ends the expedition, going home is free in the light, and fights
      right past the edge play easier (`edgeRing`, `playsAsRing`), growing to the real ring with every step into
      the dark; gaps of up to `LIGHT.bridge` hexes between two lights close along the straight way
      across (lights that already touch gain nothing); a watchfire lights one ring around it (`LIGHT.fireRadius`); the hexes you can enter show the
      ring they play as in Roman numerals at the bottom, with goal and reward symbols on the ones
      next to you (with none next to you, the `LIGHT.edgeIconCount` nearest), dark land cold and dim beside the warm lit land, and the village has a warm ring on the map; from anywhere in the light you jump to any
      lit hex or straight into any dark hex at its edge (`launchHexFor`), and lit land with its edge is always
      shown on the map (`litLandAndEdge`); a dark pocket cut off from the outer dark (at most `LIGHT.pocketMax`
      hexes, walled in by light) stays lit for good once you have cleared it (`inDarkPocket`, `inYourLand`); the village lights only
      itself (`LIGHT.villageRadius` 0), so a new game starts with fights in ring 1, and a fight is never easier
      than the steps taken into the dark
- [ ] B2, Hearts, bosses and enemies: a Heart of the Night with its grounds and a boss per near biome region,
      a new main weapon from every boss, the blacksmith freed by the first boss, elites with a mechanic,
      one or two new enemy types per beta biome
- [ ] B3, sound and impact: music, sound effects, hit and kill feedback, the key moments, a title screen,
      the swarm's finetuning
- [ ] B4, equipment and choices: the house panel, slots, bag and stash, about 15 pieces in three rarities,
      the Hearth as either-or pairs with unlocks, two or three new extra weapons, the blacksmith's merge of
      two copies
- [ ] B5, the look: the swap to the chosen art (the art direction is settled in parallel, without code)
- [ ] B6, ready for strangers: onboarding (the elder's lines, hints on the path rule and the light),
      balance over the golden path (experience against enemy health), phone performance, save safety,
      release settings, the itch.io page

### Milestone 1: vertical slice

A small but complete piece of the game from `docs/vision.md`. Each step is its own PR. Done items
describe the game as built; some of it changed in Milestone 2 (gold became embers, camps became watchfires).

- [x] Segments with a goal (e.g. survive N minutes) and a result screen
- [x] Hex world map from a seed: rings, biomes, fog of war; tap a neighbour hex to play it
- [x] Expeditions: build carries over between segments, camps as waypoints, loot lost on death
- [x] Village as the starting point (simple screen: stash and "set out")
- [x] Herbs that grow in hexes by biome, gathered by standing next to them
- [x] Brewing of three potions in the village, packed into a belt and drunk with a button in a fight
- [x] First quest: the elder sends you to an old tower at the edge of the map (the way there;
      the tower stays sealed for now); the scout and the camps were dropped later for watchfires
- [x] Gold and the village merchant: lantern tiers (+light for good, the best lights up the whole screen), potion recipes, selling herbs
- [x] Ring difficulty and elite enemies (golden ring, often leave a chest)
- [x] Treasure chests (rare from anyone, likely from elites) with a slot-machine roll (gold, upgrades; equipment later)
- [x] Intro quest: at the first start the elder hands over the lantern and points to the nearest watchfire; lighting it pays gold (since Milestone 2: a Phoenix Feather with the lantern, and the embers are handed in at the elder)
- [x] Deeds: exploration milestones (new rings, watchfires, the tower); since the Hearth they pay embers and unlock upgrades instead of giving stats
- [x] Spread the swarm: soft separation, sideways drift, reaction delay and varied speed, so enemies do not pile into one blob (`logic/swarm.ts`)
- [ ] Finetune the swarm (work in progress): in tight crowds enemies seem to shove each other, so smooth their movement, soften the hard overlap push and maybe shrink the personal space; values in `SWARM`. This is about how enemies move, not when they come. Done so far: flyers (bats) keep their distance among themselves instead of stacking into one point, and each enemy sways and steps at its own pace (`rhythmJitter`). A loose blob around the player is fine, it belongs to the genre.
- [x] Spawn director: pacing instead of a constant stream: build-up, announced surge (a swarm from one side, later a ring or a wall) and a breather; the strength of the stream is a smooth curve per ring and fight time (`SPAWN`, `logic/spawning.ts`) (`logic/director.ts`, values in `config/director.ts`); survival fights end with an announced last surge and then calm down, a found watchfire brings a breather and slows enemies near it while you light it
- [x] Behaviour per enemy type, as data in `config/enemies.ts`: the bat flies nearly straight over the crowd (`flies`), the ghoul is a pouncer (runs up, crouches over a landing circle, leaps in an arc, lands stunned; `logic/charge.ts`), the zombie and the colossus chase; types can be limited to rings (`minRing`) (`logic/behaviors.ts`). The `flank` behaviour (arc, aiming ahead) stays in the code for later types
- [ ] More behaviours and new enemy types: ranged, orbiters, runners that pass by; bat flocks that sweep from side to side (a surge kind of the spawn director)
- [ ] Elites with a mechanic, their own movement and fair health (target fight length)
- [ ] Varied fight goals (see `docs/vision.md`): each hex has a goal, shown on the map and rolled anew per expedition (`logic/goals.ts`, `config/goals.ts`). Built: survive, hunt (kill N), find the light (a cold watchfire hex: find the fire in the dark and light it by standing next to it, `systems/WatchfireSystem.ts`). Maybe later: hunt an elite
- [x] Tools against a crowd that piles up, as level steps of the weapons (`logic/hitEffects.ts`): knockback with a push that slows down, bolt bursts, damage as a share of health (aura, blades), earlier pierce
- [x] Wild builds, a first test batch: 19 new items without a limit (`config/passives.ts`), one-time cards (`config/boons.ts`) and the weapon Chain Lightning; values to be tuned by playing (see "Wild builds" in `docs/vision.md`)
- [x] Card rarity (common, magic, legendary: frame colour and how often offered, `config/rarity.ts`) and weapon level steps in a random order (`weaponSteps`)
- [x] Fight scaling: enemy health from the ring, only a gentle rise within a fight; Arcane Bolt focus fire with a target lock that lets a very close enemy take over (`logic/focus.ts`)
- [x] Hex rewards like the doors in Hades: each hex shows what clearing it brings (gold, chest, rare card, full health, herb harvest), rolled per expedition (`config/rewards.ts`, `logic/rewards.ts`)
- [ ] Follow-ups: a weapon built around crowd control (e.g. a mortar), XP that keeps up with enemy health (check in play first), tune or drop what does not feel good from the wild-build batch, more weapons

### Milestone 2: weapons and lasting progress

Why players go out again and again: a main weapon as the backbone of the build, progress that lasts beyond a
death, and reasons to go in every direction (see "Long-term motivation" in `docs/vision.md`). Each step is
its own PR, in this order.

Phase 1, main weapons (the main weapon is the backbone of the build and its upgrades are clearly felt; the wildness of a build comes from the extras from cards):

- [x] Main weapons: the armory in the village to choose one before an expedition (free for now, saved as `mainWeapon`), Arcane Bolt and a second one, the boomerang (flies a wide loop out and back, hits both ways; `systems/weapons/BoomerangWeapon.ts`). Main weapons come only from the armory; cards bring their level steps. Dev: "pick upgrade" and "main weapon" to try steps and compare weapons
- [x] Modifiers for main weapons, like the Daedalus hammer in Hades: at level 5, 10, 15 … a choice of three modifiers of the main weapon replaces the cards (`config/modifiers.ts`, `logic/modifiers.ts`). Bolt: Heavy Bolt or Volley, Ricochet, Spark Chain, Blast Tip, Frost Bolt. Boomerang: Whirl or Undertow, Wide Blade, Orbit, Keen Edge, Ember Trail. Most stack, the opposites exclude each other; values in `MOD`, to be tuned by playing
- [x] A dev test arena that compares weapons: damage per second, kills per minute and the share of each weapon and modifier effect, against a horde of a chosen ring or standing dummies
- [x] Balance pass measured in the arena: the main weapon's card is drawn 6 times as often and is sure to come after two level-ups without it, so it comes in about every second level-up (`MAIN_WEAPON_OFFER`; chests draw from the plain pool); Chain Lightning about 20% less damage, aura and blades as they were; weak modifiers stronger, Ember Trail and Orbit weaker. Target for a grown build: the main weapon deals about 35–50%, the extras the rest. Fine-tuning by playing
- [ ] More extra weapons for wild builds (e.g. a mortar against crowds, a weapon that leaves traps)

Phase 2, lasting progress:

- [x] Gold becomes Embers, kept on death: embers caught in a fight go straight into the stash, whatever the outcome (`bankEmbers`); enemies, elites, chests, quests, hex rewards and the merchant pay embers; old gold became embers (save version 17)
- [x] The Hearth (ember shop) in the village: 10 permanent upgrades with ranks bought with embers (`config/emberUpgrades.ts`, `logic/hearth.ts`, `panels/HearthPanel.ts`); deeds pay embers and six of them unlock an upgrade; save version 18. Prices to be tuned by playing
- [x] Watchfires as waypoints, camps gone, the Phoenix Feather: one watchfire on the road and two in every direction (`WORLD.watchfireBands`); lit ones heal you, are waypoints and let you go home for free; anywhere else (but next to the village) going home burns a Phoenix Feather (merchant, 30 embers, carry 3; `goHome`, `homeWay` in `logic/journey.ts`); the scout is gone; save version 19, map reset (generator version 7)
- [ ] Unlocks of extra weapons and cards at the Hearth (later: what you can find on runs grows with what you unlock)
- [x] Scaling pass: a table per ring for enemy health, damage and numbers (`RINGS.table`), rings 1–2 easy, from ring 3 on clearly harder; measured with the dev autopilot and random builds at the level you have there (ring 3 ≈ level 7, ring 5 ≈ level 13); softer endings from #71 (a last surge, a breather at the fire, light holds enemies back); a second, harder pass (and rarer chests: a lower chance, Fortune capped at twice, one every 25 s at most): about a fifth more enemies with a shorter opening, a lower cap on how many can pile up, level-ups about 15% slower, enemies a bit faster and harder hitting from ring 2, about 65% more enemy health and 20% more damage taken in every ring, enemies at 0.74 of their speed, level-ups a little slower again, and a steeper rise within a fight. Fine-tuning by playing

Phase 3, reasons for every direction:

- [x] One way out: the dark closes behind you (`logic/pathRule.ts`, `docs/vision.md`, Expeditions). A step goes only to a hex one ring further out; sideways steps per ring are `PATH.sidewaysStepsPerRing` (start 0; dev switch "sideways 0-3" on the map to try more); no walking back through cleared hexes, home is the village, a lit watchfire, a Phoenix Feather or a fall; with no allowed step left going home is free (`isDeadEnd`); only the hexes you can step to are lit; `sidewaysSteps` in the expedition (save version 20). Stops farming easy rings and gives the choice of path weight. To tune by playing; still open: lines from the elder and a one-time hint that explain it, and a Phoenix Feather price check, since the way back is no longer free
- [x] Phoenix Feather mid-fight: a feather button in the fight HUD (top of the potion column, F key; only on an expedition with a feather); tap it and stand still 2 s in its flame (`FEATHER_FLIGHT`, `systems/FeatherFx.ts`) while the fight goes on; a hit throws it back 0.5 s (`featherAfterHit`); moving or dashing breaks it off and keeps the feather; if it burns the fight ends as `fled` (`finishFight` in `logic/journey.ts`): one feather used, everything carried kept, the hex not cleared; you wake in the Nest's fire like after a fall (arrival reason `feather`, also for the feather on the map). No save change
- [x] Quest rewards handed in at the village: the elder gives a Phoenix Feather with the lantern (`acceptFireGifts`, gifts shown as icons in the dialogue, `rewards` in `DialoguePanel`); lighting the first watchfire makes the quest `ready` (save version 22), the elder shows a "!" and "Claim reward" pays its embers (`claimFireReward`) on a reward card that pops up and counts up (`panels/RewardCard.ts`); the result screen says to go back to the elder; a new game starts in the village, where the elder waits with a "!" and the gate stays shut until you have spoken with him (his gifts then lead straight to the map); a villager shows "!" for a quest and "?" for a reward (`newsOf`); places and villagers are used from all around them, villagers where they stand (`reachZones`, `VILLAGE.stationReach`)

- [ ] ~~Rescuing villagers~~: dropped in the beta plan; the blacksmith comes with the first boss (B2)
- [ ] Bosses: now the Hearts of the Night in B2, each boss bringing a new main weapon

The goal at the end was the old tower (Milestone 4); the beta plan replaced it with the Hearts of the Night. Also part of the new loop, after the phases above: the
new death rules (keep embers and everything permanent, lose level-ups and finds), a special skill per main
weapon, ores and the blacksmith.

### Milestone 3: depth

- [ ] Herb garden: plant herbs and harvest more of them, growing in real time, new plants from seeds
- [ ] Event hexes marked "?" (luck, choice, challenge, encounter). Done: walkable events rolled per
      expedition (lantern, hut you walk into with a small room inside, sleeping beast). Open: feather shrine, dark altar, echo stones
- [ ] More bosses, guarding dungeons or important places; seeds as finds that only count once you are home

### Milestone 4: world and endgame

- [x] Endless procedural map, in three steps: every hex made on demand from the seed and its coordinates (`logic/worldgen.ts`, `world.hexes.get`, `hexesNear`; `allHexes` only with a radius, for dev tools and tests), biome regions that repeat, never border their own biome and grow further out, watchfires one per 5×5 block, the tower in `WORLD.towerRing`, the watchfire deeds as stages (1, 2, 5, 10, 20); map reset (generator version 8). The map only draws the hexes on screen (`WorldMapScene` views, `hexesInRectFlat`), the fog follows the camera, the camera roams a few rings beyond the land you have seen. No edge: past the ring table the difficulty goes on as a formula (`RINGS.beyond`, crowd capped; hunts and fire searches capped). Beyond the tower the deep dark (`DEEP_DARK`, `logic/deepDark.ts`): darker on the map, more rare herbs and embers, deeds for rings 9, 16 and 24. No new code that assumes an outermost ring or loops over all hexes

- [ ] Bigger map (8–10 rings) with exciting places in every direction, not only on the way to the tower
- [ ] More biomes, enemies and main weapons
- [ ] Inside the tower: parked in the beta plan, what the tower becomes is open

### Later

- [x] Fight ground details: 30 plants, stones, bones and more in 3 variants each per biome (`scripts/ground/build_decor.py`, atlas `decor.png`), scattered by seed per chunk of ground so a hex looks the same every time (`logic/decor.ts`, `config/decor.ts`, `systems/GroundDecor.ts`, pooled), and soft dark and light patches over the tiles that hide the repeat. Flat details only, no collision; tall things (bushes, trees) with depth sorting may follow
- [x] Richer expedition panel on the map: a menu button (☰, top right) opens a menu with Resume, "Build & stats" (the expedition's weapons, skills, items, modifiers and stats, `panels/BuildPanel.ts`; before setting out, what you would set out with) and the device settings (skill side, night light, health bars: yours, also the enemies', or none); Esc toggles it
- [ ] Walkable village: house, garden, cauldron, merchant, blacksmith as places to walk to. Built so far: a first
      village from LPC art (prototype houses, to be replaced; `scripts/village/`), walking with keys or the touch
      stick, houses and fences in the way, night light, a menu of places (top right) that walks you to one and opens its
      panel there, the gate to the map; the menu village opens in your house; signs above the places (their name
      shows up close), the menu with a line on what each place is for, an arrow at the screen edge to the elder
      when he has news, a one-time hint on the menu; the elder, the trader and the smith standing at their places
      (LPC sheets from `scripts/lpc`, `VILLAGER_SPRITES`), turning to you as you come close and breathing; a sign and two
      torches at the gate; small signs of life (`systems/VillageAmbience.ts`, `VILLAGE_LIFE`): sparks over the Nest and the
      forge, smoke from its chimney, now and then a bat, fog along the palisade. Next: a house panel for stash and belt.
      What the game reads from the village map is listed in the header of `scripts/village/build_village.py`;
      other village art works if it keeps to that
- [ ] Sound effects and music (beta B3)
- [ ] Real art (sprite atlas) instead of placeholders (beta B5)
- [ ] Seasons with a shared seed (Diablo-style: map resets, village and weapons stay); a season ranking only maybe, later (needs a server)
- [ ] PWA (installable), then Capacitor (Android/iOS) and Tauri (desktop)
