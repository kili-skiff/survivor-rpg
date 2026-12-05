// Villagers and what they say. Texts per quest stage; see logic/quests.ts for the rules.

export type VillagerId = 'elder';

export interface VillagerDef {
  id: VillagerId;
  name: string;
  /** Short role shown under the name */
  role: string;
  /** Colour of the villager's badge */
  color: number;
}

export const VILLAGERS: Record<VillagerId, VillagerDef> = {
  elder: { id: 'elder', name: 'Elder Maren', role: 'Village elder', color: 0xfbbf24 },
};

/** The first quest: the elder gives you a lantern and sends you to light the watchfires. */
export const FIRE_QUEST = {
  name: 'Light the Watchfires',
  /** Embers for lighting the first watchfire, handed out by the elder (enough for the first better lantern) */
  rewardEmbers: 30,
  /** Phoenix Feathers the elder gives with the lantern */
  giftFeathers: 1,
  /** Tooltips of the gifts and the reward in the elder's dialogue */
  tips: {
    lantern: 'Lights the dark around you in a fight. The trader sells brighter ones.',
    feather:
      'Burn it to go home with everything you carry: after a fight, or in the middle of one by standing ' +
      'still in its flame for 2 seconds. You can carry 3; the trader sells more.',
    embers: 'Kept for good, even when you fall. Spend them at the Hearth and the trader.',
  },
  elder: {
    offered:
      'The darkness has broken in, wanderer. The old watchfires went cold, and with them the safe roads.\n\n' +
      'Take this lantern; it shows you what hunts you. And this Phoenix Feather: burn it when the dark ' +
      'closes in, and it carries you home, even from a fight. The trader sells more.\n\n' +
      'I marked the nearest watchfire on your map. Find it in the dark, light it, then come back to me ' +
      'for a reward.',
    active:
      'The nearest watchfire is marked on your map. Fight your way there and light it. ' +
      'Keep your lantern close.',
    ready:
      'The first fire burns again! I saw its glow from here, wanderer.\n\n' +
      'You have earned this. Take it, and spend it well.',
    done:
      'The first fire burns again! I can see its glow from here.\n\n' +
      'There are more watchfires out there, in every direction. Each one makes the night a little smaller.',
  },
} as const;

export const TOWER_QUEST = {
  name: 'The Old Tower',
  elder: {
    none: 'Rest, wanderer. The night is long, and you have only just begun to walk it.',
    offered:
      'You made it home. Not many do these days.\n\nFar out, past the swamps and the hills, an old tower rises ' +
      'from the dark. Its light went out long ago. Find it, and tell me what you see.\n\n' +
      'I will mark it on your map.',
    active:
      'The tower stands far out, where the deep dark begins; it is marked on your map. The way is long: rest at the ' +
      'watchfires you light, they will carry you home and out again.',
    done:
      'You stood before the tower, and its gate is sealed? Then the old magic still sleeps inside.\n\n' +
      'Rest now. When the time comes, we will find a way in.',
  },
  /** Shown on the map for the tower */
  towerSealed: 'The gate is sealed. Old magic sleeps inside, for now.',
  towerFar: 'Elder Maren asked you to find it. Travel to a hex next to the tower.',
} as const;
