// Every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical view; the renderer scales it to the window, and the world
// itself is a larger 2560x1600 clearing the camera moves across, so no rule
// below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2560, height: 1600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One full day + night cycle, in seconds, and how many nights must be survived to win. */
export const CYCLE = { daySeconds: 75, nightSeconds: 45, nightsToWin: 5 };

export const PLAYER = {
  radius: 16,
  speed: 250,
  maxHp: 100,
  maxHunger: 100,
  /** Hunger lost per second: day, night, and the slower rate beside a campfire. */
  hungerDay: 0.32,
  hungerNight: 0.5,
  hungerByFire: 0.16,
  /** Health lost per second while starving, and regained per second beside a fire. */
  starveDps: 2.5,
  fireHeal: 2.0,
  attackRange: 96,
  attackArc: 1.1,
  attackDamage: 34,
  attackCooldown: 0.34,
  hurtCooldown: 0.7,
};

export const AXE = { treeHits: 3, rockHits: 3, bushHits: 2 };

export const RESOURCE = {
  treeWood: 3,
  rockStone: 3,
  bushBerries: 4,
  /** Seconds before a harvested bush grows berries again. */
  bushRegrow: 40,
};

export const CRAFT = {
  fireWood: 4,
  fireStone: 2,
  fireLight: 230,
  fireScare: 150,
  fireBurnDps: 3,
  wallWood: 3,
  wallHp: 90,
  cookBerries: 2,
};

export const FOOD = {
  berryHunger: 18,
  mealHunger: 45,
  mealHeal: 12,
  meatHunger: 30,
};

export const WOLF = {
  radius: 15,
  hp: 60,
  speed: 168,
  speedPerNight: 12,
  bite: 9,
  biteCooldown: 0.9,
  /** Wolves in the night's wave, by night number (1-based). */
  countForNight: (night) => 2 + night,
  /** Seconds between wolf spawns inside a night. */
  spawnGap: 4,
};

export const COUNTS = { trees: 46, rocks: 26, bushes: 22 };

export const PALETTE = {
  grassDay: '#5d8a4a',
  grassNight: '#1d2f22',
  grassPatch: '#527d41',
  dirt: '#7a5c38',
  treeTrunk: '#6b4a2b',
  treeLeaf: '#2f6b2f',
  treeLeafDark: '#245524',
  rock: '#8d8d94',
  rockDark: '#6f6f76',
  bush: '#3a7d3a',
  berry: '#d43d4f',
  player: '#e8b64c',
  playerCoat: '#7a4a2b',
  wolf: '#5a5f6e',
  wolfDark: '#434755',
  wolfEye: '#ffcf4d',
  fireCore: '#ffb347',
  fireOuter: '#ff6b35',
  wall: '#8a6a42',
  wallDark: '#6e5334',
  hudPanel: 'rgba(12, 18, 14, 0.72)',
  hudText: '#f2ead8',
  hudMuted: '#b9ac8f',
  hpGood: '#6fce62',
  hpLow: '#e5534b',
  hunger: '#f2c94c',
  nightTint: 'rgba(8, 16, 44, 0.55)',
  titleSky: '#0e1a2e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'ember-hollow.best';
