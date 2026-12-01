// The world: one clearing that must be lived in. By day the player chops
// trees, breaks rocks and picks berries; by night wolves come in waves and
// the campfire is the only safe light. Survive all five nights and dawn
// breaks on a win; hit zero health and the hollow keeps the player.
//
// The simulation is pure data in, events out: step(dt, input) advances the
// world one fixed step and reports what happened as a bitmask, so the
// renderer, the autopilot and the tests all drive the same rules.

import {
  AXE,
  COUNTS,
  CRAFT,
  CYCLE,
  FOOD,
  PLAYER,
  RESOURCE,
  WOLF,
  WORLD,
} from './config.js';

export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_WIN = 4;
export const EVENT_NIGHT = 8;
export const EVENT_DAWN = 16;
export const EVENT_CRAFT = 32;
export const EVENT_GATHER = 64;

const TAU = Math.PI * 2;

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function makeNode(kind, x, y, hp, amount) {
  return { kind, x, y, hp, maxHp: hp, amount, regrow: 0, shake: 0, seed: 0 };
}

export function createWorld(random) {
  const state = freshState();

  function freshState() {
    return {
      time: 0,
      phase: 'day',
      day: 1,
      player: {
        x: WORLD.width / 2,
        y: WORLD.height / 2,
        hp: PLAYER.maxHp,
        hunger: PLAYER.maxHunger,
        aimX: 1,
        aimY: 0,
        attackCd: 0,
        hurtCd: 0,
        swing: 0,
        moving: false,
      },
      inv: { wood: 0, stone: 0, berry: 0, meal: 0, meat: 0, pelt: 0 },
      nodes: [],
      fires: [],
      walls: [],
      wolves: [],
      floaters: [],
      spawnQueue: 0,
      spawnTimer: 0,
      stats: { gathered: 0, crafted: 0, kills: 0, nights: 0 },
      score: 0,
      over: false,
      won: false,
    };
  }

  function scatter(kind, count, hp, amount, minGap) {
    const placed = [];
    let guard = 0;
    while (placed.length < count && guard < count * 60) {
      guard += 1;
      const x = random.range(70, WORLD.width - 70);
      const y = random.range(70, WORLD.height - 70);
      if (dist(x, y, WORLD.width / 2, WORLD.height / 2) < 190) continue;
      let ok = true;
      for (const other of state.nodes) {
        if (dist(x, y, other.x, other.y) < minGap) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const node = makeNode(kind, x, y, hp, amount);
      node.seed = random.next();
      placed.push(node);
      state.nodes.push(node);
    }
    return placed;
  }

  function reset() {
    const keep = freshState();
    for (const key of Object.keys(keep)) state[key] = keep[key];
    scatter('tree', COUNTS.trees, AXE.treeHits * PLAYER.attackDamage, RESOURCE.treeWood, 95);
    scatter('rock', COUNTS.rocks, AXE.rockHits * PLAYER.attackDamage, RESOURCE.rockStone, 95);
    scatter('bush', COUNTS.bushes, AXE.bushHits * PLAYER.attackDamage, RESOURCE.bushBerries, 90);
  }

  function addFloater(x, y, text, color) {
    state.floaters.push({ x, y, text, color, life: 1.1 });
    if (state.floaters.length > 24) state.floaters.shift();
  }

  function nearestFire(x, y) {
    let best = null;
    let bestD = Infinity;
    for (const fire of state.fires) {
      const d = dist(x, y, fire.x, fire.y);
      if (d < bestD) {
        bestD = d;
        best = fire;
      }
    }
    return { fire: best, d: bestD };
  }

  function pushOutOfSolids(entity, radius) {
    for (const node of state.nodes) {
      if (node.kind === 'bush' || node.hp <= 0) continue;
      const solid = node.kind === 'tree' ? 22 : 26;
      const d = dist(entity.x, entity.y, node.x, node.y);
      if (d < solid + radius && d > 0.01) {
        const push = (solid + radius - d) / d;
        entity.x += (entity.x - node.x) * push;
        entity.y += (entity.y - node.y) * push;
      }
    }
    for (const wall of state.walls) {
      const d = dist(entity.x, entity.y, wall.x, wall.y);
      if (d < 30 + radius && d > 0.01) {
        const push = (30 + radius - d) / d;
        entity.x += (entity.x - wall.x) * push;
        entity.y += (entity.y - wall.y) * push;
      }
    }
  }

  function tryAttack() {
    const p = state.player;
    if (p.attackCd > 0) return;
    p.attackCd = PLAYER.attackCooldown;
    p.swing = 0.28;
    const aimLen = Math.hypot(p.aimX, p.aimY) || 1;
    const ax = p.aimX / aimLen;
    const ay = p.aimY / aimLen;
    let best = null;
    let bestD = Infinity;
    const consider = (x, y, radius, ref) => {
      const dx = x - p.x;
      const dy = y - p.y;
      const d = Math.hypot(dx, dy) - radius;
      if (d > PLAYER.attackRange || d < -radius) return;
      const dot = (dx * ax + dy * ay) / (Math.hypot(dx, dy) || 1);
      if (dot < Math.cos(PLAYER.attackArc)) return;
      if (d < bestD) {
        bestD = d;
        best = ref;
      }
    };
    for (const node of state.nodes) {
      if (node.hp > 0) consider(node.x, node.y, node.kind === 'bush' ? 18 : 24, { type: 'node', node });
    }
    for (const wolf of state.wolves) {
      consider(wolf.x, wolf.y, WOLF.radius, { type: 'wolf', wolf });
    }
    if (!best) return;
    if (best.type === 'node') {
      const node = best.node;
      node.hp -= PLAYER.attackDamage;
      node.shake = 0.18;
      if (node.hp > 0) return;
      if (node.kind === 'tree') {
        state.inv.wood += node.amount;
        addFloater(node.x, node.y - 20, `+${node.amount} wood`, '#e8b64c');
        state.score += 6;
      } else if (node.kind === 'rock') {
        state.inv.stone += node.amount;
        addFloater(node.x, node.y - 20, `+${node.amount} stone`, '#c9c9d1');
        state.score += 6;
      } else {
        state.inv.berry += node.amount;
        node.regrow = RESOURCE.bushRegrow;
        addFloater(node.x, node.y - 20, `+${node.amount} berries`, '#ff7d8a');
        state.score += 6;
      }
      state.stats.gathered += 1;
    } else {
      const wolf = best.wolf;
      wolf.hp -= PLAYER.attackDamage;
      wolf.flash = 0.15;
      if (wolf.hp > 0) return;
      wolf.dead = true;
      state.inv.meat += 1;
      state.inv.pelt += 1;
      state.stats.kills += 1;
      state.score += 50;
      addFloater(wolf.x, wolf.y - 18, '+1 meat  +1 pelt', '#f2ead8');
    }
  }

  function tryCraftFire() {
    const p = state.player;
    if (state.inv.wood < CRAFT.fireWood || state.inv.stone < CRAFT.fireStone) return false;
    const fx = clamp(p.x + p.aimX * 78, 60, WORLD.width - 60);
    const fy = clamp(p.y + p.aimY * 78, 60, WORLD.height - 60);
    for (const fire of state.fires) if (dist(fx, fy, fire.x, fire.y) < 110) return false;
    state.inv.wood -= CRAFT.fireWood;
    state.inv.stone -= CRAFT.fireStone;
    state.fires.push({ x: fx, y: fy, seed: (fx * 0.37 + fy * 0.73) % 1 });
    state.stats.crafted += 1;
    state.score += 20;
    addFloater(fx, fy - 24, 'Campfire built!', '#ffb347');
    return true;
  }

  function tryCraftWall() {
    const p = state.player;
    if (state.inv.wood < CRAFT.wallWood) return false;
    const wx = clamp(p.x + p.aimX * 64, 50, WORLD.width - 50);
    const wy = clamp(p.y + p.aimY * 64, 50, WORLD.height - 50);
    for (const wall of state.walls) if (dist(wx, wy, wall.x, wall.y) < 56) return false;
    for (const fire of state.fires) if (dist(wx, wy, fire.x, fire.y) < 60) return false;
    state.inv.wood -= CRAFT.wallWood;
    state.walls.push({ x: wx, y: wy, hp: CRAFT.wallHp, maxHp: CRAFT.wallHp });
    state.stats.crafted += 1;
    state.score += 15;
    addFloater(wx, wy - 24, 'Wall raised', '#c9a06a');
    return true;
  }

  function tryCook() {
    if (state.inv.berry < CRAFT.cookBerries) return false;
    state.inv.berry -= CRAFT.cookBerries;
    state.inv.meal += 1;
    state.stats.crafted += 1;
    state.score += 10;
    addFloater(state.player.x, state.player.y - 28, '+1 cooked meal', '#f2c94c');
    return true;
  }

  function eat(kind) {
    const p = state.player;
    if (kind === 'berry' && state.inv.berry > 0 && p.hunger < PLAYER.maxHunger) {
      state.inv.berry -= 1;
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.berryHunger);
      addFloater(p.x, p.y - 28, `+${FOOD.berryHunger} hunger`, '#ff7d8a');
      return true;
    }
    if (kind === 'meal' && state.inv.meal > 0 && (p.hunger < PLAYER.maxHunger || p.hp < PLAYER.maxHp)) {
      state.inv.meal -= 1;
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.mealHunger);
      p.hp = Math.min(PLAYER.maxHp, p.hp + FOOD.mealHeal);
      addFloater(p.x, p.y - 28, `+${FOOD.mealHunger} hunger  +${FOOD.mealHeal} HP`, '#f2c94c');
      return true;
    }
    if (kind === 'meat' && state.inv.meat > 0 && p.hunger < PLAYER.maxHunger) {
      state.inv.meat -= 1;
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.meatHunger);
      addFloater(p.x, p.y - 28, `+${FOOD.meatHunger} hunger`, '#e8a06a');
      return true;
    }
    return false;
  }

  function spawnWolf() {
    const p = state.player;
    const night = state.day;
    const angle = random.next() * TAU;
    const edge = random.pick(['top', 'bottom', 'left', 'right']);
    let x;
    let y;
    if (edge === 'top') {
      x = random.range(80, WORLD.width - 80);
      y = 70;
    } else if (edge === 'bottom') {
      x = random.range(80, WORLD.width - 80);
      y = WORLD.height - 70;
    } else if (edge === 'left') {
      x = 70;
      y = random.range(80, WORLD.height - 80);
    } else {
      x = WORLD.width - 70;
      y = random.range(80, WORLD.height - 80);
    }
    // Never spawn on top of the player: push the spawn point away if it landed close.
    if (dist(x, y, p.x, p.y) < 420) {
      x = clamp(p.x + Math.cos(angle) * 520, 70, WORLD.width - 70);
      y = clamp(p.y + Math.sin(angle) * 520, 70, WORLD.height - 70);
    }
    state.wolves.push({
      x,
      y,
      hp: WOLF.hp + (night - 1) * 10,
      maxHp: WOLF.hp + (night - 1) * 10,
      biteCd: 0,
      flash: 0,
      dead: false,
      seed: random.next(),
    });
  }

  function stepWolves(dt) {
    const p = state.player;
    for (const wolf of state.wolves) {
      if (wolf.dead) continue;
      wolf.biteCd = Math.max(0, wolf.biteCd - dt);
      wolf.flash = Math.max(0, (wolf.flash ?? 0) - dt);
      const dPlayer = dist(wolf.x, wolf.y, p.x, p.y);
      const { fire, d: dFire } = nearestFire(wolf.x, wolf.y);
      let dirX = (p.x - wolf.x) / (dPlayer || 1);
      let dirY = (p.y - wolf.y) / (dPlayer || 1);
      // A burning campfire scares wolves off unless the player shelters right beside it.
      if (fire && dFire < CRAFT.fireScare && dPlayer > 130) {
        dirX = (wolf.x - fire.x) / (dFire || 1);
        dirY = (wolf.y - fire.y) / (dFire || 1);
      }
      const speed = WOLF.speed + (state.day - 1) * WOLF.speedPerNight;
      wolf.x += dirX * speed * dt;
      wolf.y += dirY * speed * dt;
      // Campfire burn: wolves that press into the light get scorched.
      if (fire && dFire < CRAFT.fireScare * 0.7) {
        wolf.hp -= CRAFT.fireBurnDps * dt;
        if (wolf.hp <= 0) {
          wolf.dead = true;
          state.inv.meat += 1;
          state.inv.pelt += 1;
          state.stats.kills += 1;
          state.score += 50;
          addFloater(wolf.x, wolf.y - 18, 'Wolf burned! +1 meat +1 pelt', '#ffb347');
        }
      }
      wolf.x = clamp(wolf.x, 30, WORLD.width - 30);
      wolf.y = clamp(wolf.y, 30, WORLD.height - 30);
      pushOutOfSolids(wolf, WOLF.radius);
      if (dist(wolf.x, wolf.y, p.x, p.y) < PLAYER.radius + WOLF.radius + 4 && wolf.biteCd <= 0 && p.hurtCd <= 0) {
        wolf.biteCd = WOLF.biteCooldown;
        p.hp -= WOLF.bite;
        p.hurtCd = PLAYER.hurtCooldown;
        addFloater(p.x, p.y - 26, `-${WOLF.bite} HP`, '#e5534b');
      }
    }
    // Wolves shove each other apart instead of stacking on one spot.
    for (let i = 0; i < state.wolves.length; i += 1) {
      for (let j = i + 1; j < state.wolves.length; j += 1) {
        const a = state.wolves[i];
        const b = state.wolves[j];
        if (a.dead || b.dead) continue;
        const d = dist(a.x, a.y, b.x, b.y);
        if (d < WOLF.radius * 2 && d > 0.01) {
          const push = (WOLF.radius * 2 - d) / 2 / d;
          a.x += (a.x - b.x) * push;
          a.y += (a.y - b.y) * push;
          b.x += (b.x - a.x) * push;
          b.y += (b.y - a.y) * push;
        }
      }
    }
    state.wolves = state.wolves.filter((w) => !w.dead);
  }

  /** Advance the world one fixed step. `input` carries the player's intent; `ambient` runs the title-screen backdrop. */
  function step(dt, input, ambient = false) {
    let events = 0;
    const p = state.player;
    if (state.over || state.won) return events;
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.hurtCd = Math.max(0, p.hurtCd - dt);
    p.swing = Math.max(0, p.swing - dt);
    for (const node of state.nodes) {
      node.shake = Math.max(0, node.shake - dt);
      if (node.kind === 'bush' && node.hp <= 0) {
        node.regrow -= dt;
        if (node.regrow <= 0) node.hp = node.maxHp;
      }
    }
    for (const floater of state.floaters) {
      floater.life -= dt;
      floater.y -= 22 * dt;
    }
    state.floaters = state.floaters.filter((f) => f.life > 0);

    // The clock always runs: day, then night, then dawn.
    state.time += dt;
    const phaseLength = state.phase === 'day' ? CYCLE.daySeconds : CYCLE.nightSeconds;
    if (state.time >= phaseLength) {
      state.time = 0;
      if (state.phase === 'day') {
        state.phase = 'night';
        state.spawnQueue = WOLF.countForNight(state.day);
        state.spawnTimer = 1.2;
        events |= EVENT_NIGHT;
        addFloater(p.x, p.y - 34, `Night ${state.day} — wolves come!`, '#ff8d7a');
      } else {
        state.phase = 'day';
        state.stats.nights += 1;
        state.score += 100;
        events |= EVENT_DAWN;
        if (state.day >= CYCLE.nightsToWin) {
          state.won = true;
          state.score += 500;
          return events | EVENT_WIN;
        }
        state.day += 1;
        addFloater(p.x, p.y - 34, `Dawn of day ${state.day} — you survived!`, '#ffe9a8');
      }
    }

    if (state.phase === 'night' && state.spawnQueue > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnWolf();
        state.spawnQueue -= 1;
        state.spawnTimer = WOLF.spawnGap;
      }
    }

    if (ambient) return events;

    // Movement, with the world edge and every solid in the way.
    const moveLen = Math.hypot(input.moveX, input.moveY);
    p.moving = moveLen > 0.01;
    if (p.moving) {
      const nx = input.moveX / moveLen;
      const ny = input.moveY / moveLen;
      p.x = clamp(p.x + nx * PLAYER.speed * dt, 30, WORLD.width - 30);
      p.y = clamp(p.y + ny * PLAYER.speed * dt, 30, WORLD.height - 30);
      pushOutOfSolids(p, PLAYER.radius);
    }
    const aimLen = Math.hypot(input.aimX, input.aimY);
    if (aimLen > 0.01) {
      p.aimX = input.aimX / aimLen;
      p.aimY = input.aimY / aimLen;
    }
    if (input.attack) tryAttack();
    if (input.craftFire && tryCraftFire()) events |= EVENT_CRAFT;
    if (input.craftWall && tryCraftWall()) events |= EVENT_CRAFT;
    if (input.cook && tryCook()) events |= EVENT_CRAFT;
    if (input.eatBerry) eat('berry');
    if (input.eatMeal) eat('meal');
    if (input.eatMeat) eat('meat');

    // Hunger, starvation and the campfire's warmth.
    const { d: dFire } = nearestFire(p.x, p.y);
    const byFire = dFire < CRAFT.fireLight * 0.75;
    const drain = state.phase === 'night' ? PLAYER.hungerNight : PLAYER.hungerDay;
    p.hunger = Math.max(0, p.hunger - (byFire ? PLAYER.hungerByFire : drain) * dt);
    if (p.hunger <= 0) p.hp -= PLAYER.starveDps * dt;
    else if (byFire && p.hp < PLAYER.maxHp) p.hp = Math.min(PLAYER.maxHp, p.hp + PLAYER.fireHeal * dt);

    stepWolves(dt);

    if (p.hp <= 0) {
      p.hp = 0;
      state.over = true;
      return events | EVENT_OVER;
    }
    return events;
  }

  reset();

  return {
    state,
    reset,
    step,
    /** 0 (deep night) to 1 (full day): how bright the world is right now. */
    daylight() {
      const phaseLength = state.phase === 'day' ? CYCLE.daySeconds : CYCLE.nightSeconds;
      const t = state.time / phaseLength;
      if (state.phase === 'day') {
        if (t < 0.08) return 0.35 + (t / 0.08) * 0.65;
        if (t > 0.85) return 1 - ((t - 0.85) / 0.15) * 0.7;
        return 1;
      }
      if (t < 0.1) return 0.3 - (t / 0.1) * 0.3;
      if (t > 0.85) return ((t - 0.85) / 0.15) * 0.35;
      return 0;
    },
    isNight() {
      return state.phase === 'night';
    },
    phaseLabel() {
      return state.phase === 'day' ? `Day ${state.day}` : `Night ${state.day}`;
    },
  };
}
