// The screenshot scenes behind ?shot=start|day|night|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by a simple autopilot (walk to the nearest thing worth gathering, chop it,
// build a fire when it can be afforded, stand in the firelight and fight the
// wolves when they come), so the frame is what real play looks like and the
// same seed always gives the same frame.
import { CRAFT, STEP } from './config.js';
import { EVENT_OVER, EVENT_WIN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const SAMPLE = STEP;

/** Where the pilot wants to go and what it wants to do, from the live state. */
export function pilotInput(state, mode) {
  const p = state.player;
  const input = {
    moveX: 0,
    moveY: 0,
    aimX: 1,
    aimY: 0,
    attack: false,
    craftFire: false,
    craftWall: false,
    cook: false,
    eatBerry: false,
    eatMeal: false,
    eatMeat: false,
  };
  if (mode === 'idle') return input;

  // Walk back to the campfire and hold there (fights any wolf that closes in).
  if (mode === 'toFire') {
    if (state.fires.length > 0) {
      const fire = state.fires[0];
      const dFire = Math.hypot(fire.x - p.x, fire.y - p.y);
      if (dFire > 100) {
        input.moveX = fire.x - p.x;
        input.moveY = fire.y - p.y;
      }
      input.aimX = fire.x - p.x;
      input.aimY = fire.y - p.y;
      for (const wolf of state.wolves) {
        const d = Math.hypot(wolf.x - p.x, wolf.y - p.y);
        if (d < 120) {
          input.aimX = wolf.x - p.x;
          input.aimY = wolf.y - p.y;
          input.attack = true;
        }
      }
      return input;
    }
  }

  const wolves = state.wolves;
  if (mode === 'night' && wolves.length > 0) {
    // Fight the nearest wolf, but hold the firelight: never chase far from the fire.
    let best = null;
    let bestD = Infinity;
    for (const wolf of wolves) {
      const d = Math.hypot(wolf.x - p.x, wolf.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = wolf;
      }
    }
    let fireD = Infinity;
    let fire = null;
    for (const f of state.fires) {
      const d = Math.hypot(f.x - p.x, f.y - p.y);
      if (d < fireD) {
        fireD = d;
        fire = f;
      }
    }
    if (fire && fireD > 170) {
      input.moveX = fire.x - p.x;
      input.moveY = fire.y - p.y;
      input.aimX = fire.x - p.x;
      input.aimY = fire.y - p.y;
      if (best && bestD < 110) {
        input.aimX = best.x - p.x;
        input.aimY = best.y - p.y;
        input.attack = true;
      }
      return input;
    }
    if (best && bestD < 260) {
      input.aimX = best.x - p.x;
      input.aimY = best.y - p.y;
      if (bestD > 78) {
        input.moveX = best.x - p.x;
        input.moveY = best.y - p.y;
      } else {
        input.attack = true;
      }
      if (p.hunger < 55 && state.inv.meal > 0) input.eatMeal = true;
      return input;
    }
  }

  // Gather: the nearest node of whatever the stock is shortest on.
  const want = (node) => {
    if (node.kind === 'tree') return state.inv.wood < 10 ? 0 : 2;
    if (node.kind === 'rock') return state.inv.stone < 6 ? 0 : 2;
    return state.inv.berry < 8 ? 1 : 2;
  };
  let target = null;
  let targetRank = Infinity;
  let targetD = Infinity;
  for (const node of state.nodes) {
    if (node.hp <= 0) continue;
    const d = Math.hypot(node.x - p.x, node.y - p.y);
    const rank = want(node) * 10000 + d;
    if (rank < targetRank) {
      targetRank = rank;
      targetD = d;
      target = node;
    }
  }
  if (state.fires.length === 0 && state.inv.wood >= CRAFT.fireWood && state.inv.stone >= CRAFT.fireStone) {
    input.craftFire = true;
    input.aimX = 1;
    input.aimY = 0.3;
    return input;
  }
  if (target) {
    input.aimX = target.x - p.x;
    input.aimY = target.y - p.y;
    if (targetD > 80) {
      input.moveX = target.x - p.x;
      input.moveY = target.y - p.y;
    } else {
      input.attack = true;
    }
  }
  if (state.inv.berry >= 4 && state.inv.meal < 2) input.cook = true;
  if (p.hunger < 50 && state.inv.berry > 0) input.eatBerry = true;
  return input;
}

function runSteps(world, seconds, mode) {
  const steps = Math.round(seconds / SAMPLE);
  let events = 0;
  for (let i = 0; i < steps; i += 1) {
    events |= world.step(SAMPLE, pilotInput(world.state, mode));
    if (events & (EVENT_OVER | EVENT_WIN)) break;
  }
  return events;
}

/**
 * Set `world` to the named scene (start, day, night or end; any other name
 * is start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'day' && name !== 'night' && name !== 'end') {
    runSteps(world, 5, 'idle');
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'day') {
    runSteps(world, 52, 'gather');
    runSteps(world, 10, 'toFire');
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'night') {
    // Gather through the first day, return to the fire, then catch the first
    // night's wave mid-fight — the wolves must still be on screen.
    runSteps(world, 78, 'gather');
    runSteps(world, 8, 'toFire');
    runSteps(world, 7, 'night');
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  // end: gather through day one, then stand still while the wolves close in.
  runSteps(world, 78, 'gather');
  let events = 0;
  for (let i = 0; i < 600 / SAMPLE && !(events & EVENT_OVER); i += 1) {
    events |= world.step(SAMPLE, pilotInput(world.state, 'idle'));
  }
  const over = world.state.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
