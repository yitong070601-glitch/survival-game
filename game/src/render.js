// The painter: a camera follows the player across the clearing, the light
// fades with the day, campfires pool warm light into the night, and the HUD
// keeps health, hunger, inventory and the night count in view. Every screen
// — title, play, paused, game over, victory — is drawn here from the same state.

import { CRAFT, CYCLE, FONT, PALETTE, PLAYER, VIEW, WOLF, WORLD } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

const TAU = Math.PI * 2;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;

  // Grass patches and pebbles, fixed for the life of the page so the ground
  // never shimmers between frames.
  const groundRandom = createRandom(1337);
  const patches = [];
  for (let i = 0; i < 320; i += 1) {
    patches.push({
      x: groundRandom.range(0, WORLD.width),
      y: groundRandom.range(0, WORLD.height),
      r: groundRandom.range(8, 30),
      shade: groundRandom.next(),
    });
  }
  const flowers = [];
  for (let i = 0; i < 60; i += 1) {
    flowers.push({
      x: groundRandom.range(20, WORLD.width - 20),
      y: groundRandom.range(20, WORLD.height - 20),
      color: groundRandom.pick(['#e8e36a', '#e89ac0', '#f2f2f2']),
    });
  }

  let time = 0;

  function camera(state) {
    return {
      x: clamp(state.player.x - VIEW.width / 2, 0, WORLD.width - VIEW.width),
      y: clamp(state.player.y - VIEW.height / 2, 0, WORLD.height - VIEW.height),
    };
  }

  function drawGround(cam, daylight) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    g.addColorStop(0, daylight > 0.5 ? PALETTE.grassDay : PALETTE.grassNight);
    g.addColorStop(1, daylight > 0.5 ? '#547f43' : '#182a1e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    for (const patch of patches) {
      const sx = patch.x - cam.x;
      const sy = patch.y - cam.y;
      if (sx < -40 || sx > VIEW.width + 40 || sy < -40 || sy > VIEW.height + 40) continue;
      ctx.fillStyle = patch.shade < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, patch.r, patch.r * 0.6, 0, 0, TAU);
      ctx.fill();
    }
    if (daylight > 0.5) {
      for (const flower of flowers) {
        const sx = flower.x - cam.x;
        const sy = flower.y - cam.y;
        if (sx < 0 || sx > VIEW.width || sy < 0 || sy > VIEW.height) continue;
        ctx.fillStyle = flower.color;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5, 0, TAU);
        ctx.fill();
      }
    }
    // The clearing's edge: a dark tree line hems the world in.
    ctx.strokeStyle = 'rgba(20, 40, 24, 0.9)';
    ctx.lineWidth = 26;
    ctx.strokeRect(-cam.x - 13, -cam.y - 13, WORLD.width + 26, WORLD.height + 26);
  }

  function drawTree(node, cam) {
    const shake = node.shake > 0 ? Math.sin(time * 40) * node.shake * 14 : 0;
    const x = node.x - cam.x + shake;
    const y = node.y - cam.y;
    ctx.fillStyle = PALETTE.treeTrunk;
    ctx.fillRect(x - 5, y - 6, 10, 22);
    ctx.fillStyle = PALETTE.treeLeafDark;
    triangle(x, y - 58, 34, 44);
    ctx.fillStyle = PALETTE.treeLeaf;
    triangle(x, y - 78, 28, 40);
    triangle(x, y - 96, 20, 32);
  }

  function triangle(cx, topY, halfWidth, height) {
    ctx.beginPath();
    ctx.moveTo(cx, topY - height / 2);
    ctx.lineTo(cx - halfWidth, topY + height / 2);
    ctx.lineTo(cx + halfWidth, topY + height / 2);
    ctx.closePath();
    ctx.fill();
  }

  function drawRock(node, cam) {
    const shake = node.shake > 0 ? Math.sin(time * 40) * node.shake * 10 : 0;
    const x = node.x - cam.x + shake;
    const y = node.y - cam.y;
    ctx.fillStyle = PALETTE.rockDark;
    ctx.beginPath();
    ctx.moveTo(x - 26, y + 10);
    ctx.lineTo(x - 14, y - 16);
    ctx.lineTo(x + 12, y - 20);
    ctx.lineTo(x + 26, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.rock;
    ctx.beginPath();
    ctx.moveTo(x - 20, y + 8);
    ctx.lineTo(x - 10, y - 12);
    ctx.lineTo(x + 10, y - 14);
    ctx.lineTo(x + 20, y + 6);
    ctx.closePath();
    ctx.fill();
  }

  function drawBush(node, cam) {
    const x = node.x - cam.x;
    const y = node.y - cam.y;
    ctx.fillStyle = PALETTE.bush;
    ctx.beginPath();
    ctx.arc(x - 10, y, 14, 0, TAU);
    ctx.arc(x + 10, y, 14, 0, TAU);
    ctx.arc(x, y - 10, 15, 0, TAU);
    ctx.fill();
    if (node.hp > 0) {
      ctx.fillStyle = PALETTE.berry;
      for (let i = 0; i < 5; i += 1) {
        const a = node.seed * TAU + i * 1.3;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * 11, y - 4 + Math.sin(a) * 8, 3.2, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawFire(fire, cam) {
    const x = fire.x - cam.x;
    const y = fire.y - cam.y;
    const flicker = Math.sin(time * 9 + fire.seed * 20) * 3 + Math.sin(time * 23 + fire.seed * 40) * 2;
    ctx.fillStyle = '#5d5d60';
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 20, y + Math.sin(a) * 14, 6, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.dirt;
    ctx.beginPath();
    ctx.ellipse(x, y, 18, 12, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALETTE.fireOuter;
    ctx.beginPath();
    ctx.moveTo(x - 12, y);
    ctx.quadraticCurveTo(x - 8, y - 30 - flicker, x, y - 38 - flicker);
    ctx.quadraticCurveTo(x + 8, y - 30 - flicker, x + 12, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.fireCore;
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.quadraticCurveTo(x - 4, y - 18 - flicker, x, y - 24 - flicker);
    ctx.quadraticCurveTo(x + 4, y - 18 - flicker, x + 6, y);
    ctx.closePath();
    ctx.fill();
  }

  function drawWall(wall, cam) {
    const x = wall.x - cam.x;
    const y = wall.y - cam.y;
    ctx.fillStyle = PALETTE.wallDark;
    ctx.fillRect(x - 30, y - 14, 60, 28);
    ctx.fillStyle = PALETTE.wall;
    ctx.fillRect(x - 28, y - 12, 56, 9);
    ctx.fillRect(x - 28, y - 1, 56, 9);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x - 28, y - 2, 56, 3);
    const hpFrac = wall.hp / wall.maxHp;
    if (hpFrac < 1) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x - 24, y - 22, 48, 5);
      ctx.fillStyle = PALETTE.hpGood;
      ctx.fillRect(x - 24, y - 22, 48 * hpFrac, 5);
    }
  }

  function drawWolf(wolf, cam, player) {
    const x = wolf.x - cam.x;
    const y = wolf.y - cam.y;
    const run = Math.sin(time * 14 + wolf.seed * 30) * 3;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + 12, 18, 6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = wolf.flash > 0 ? '#f2f2f2' : PALETTE.wolf;
    ctx.beginPath();
    ctx.ellipse(x, y + run * 0.3, 20, 12, 0, 0, TAU);
    ctx.fill();
    const face = Math.atan2(player.y - wolf.y, player.x - wolf.x);
    const hx = x + Math.cos(face) * 20;
    const hy = y + Math.sin(face) * 10;
    ctx.beginPath();
    ctx.arc(hx, hy, 10, 0, TAU);
    ctx.fill();
    ctx.fillStyle = wolf.flash > 0 ? '#f2f2f2' : PALETTE.wolfDark;
    triangle(hx - 6, hy - 10, 5, 8);
    triangle(hx + 6, hy - 10, 5, 8);
    ctx.fillStyle = PALETTE.wolfEye;
    ctx.beginPath();
    ctx.arc(hx + Math.cos(face - 0.5) * 6, hy + Math.sin(face - 0.5) * 6 - 2, 1.8, 0, TAU);
    ctx.arc(hx + Math.cos(face + 0.5) * 6, hy + Math.sin(face + 0.5) * 6 - 2, 1.8, 0, TAU);
    ctx.fill();
    if (wolf.hp < wolf.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x - 18, y - 26, 36, 5);
      ctx.fillStyle = PALETTE.hpLow;
      ctx.fillRect(x - 18, y - 26, 36 * (wolf.hp / wolf.maxHp), 5);
    }
  }

  function drawPlayer(state, cam) {
    const p = state.player;
    const x = p.x - cam.x;
    const y = p.y - cam.y;
    const bob = p.moving ? Math.sin(time * 12) * 2 : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y + 14, 15, 5, 0, 0, TAU);
    ctx.fill();
    // Axe swing: the axe sweeps through the aim direction while swinging.
    if (p.swing > 0) {
      const sweep = (1 - p.swing / 0.28) * 1.6 - 0.8;
      const ang = Math.atan2(p.aimY, p.aimX) + sweep;
      const hx = x + Math.cos(ang) * 30;
      const hy = y + bob + Math.sin(ang) * 30;
      ctx.strokeStyle = '#8a6a42';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, y + bob);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = '#c9c9d1';
      ctx.beginPath();
      ctx.arc(hx, hy, 7, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.playerCoat;
    ctx.beginPath();
    ctx.arc(x, y + bob, PLAYER.radius, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALETTE.player;
    ctx.beginPath();
    ctx.arc(x, y - 6 + bob, 9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#5d3a1a';
    ctx.beginPath();
    ctx.arc(x, y - 8 + bob, 9, Math.PI, 0);
    ctx.fill();
    // Aim tick: a short line toward the mouse so attacks never feel blind.
    ctx.strokeStyle = 'rgba(242, 234, 216, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + p.aimX * 22, y + bob + p.aimY * 22);
    ctx.lineTo(x + p.aimX * 30, y + bob + p.aimY * 30);
    ctx.stroke();
    if (p.hurtCd > 0.45) {
      ctx.strokeStyle = 'rgba(229, 83, 75, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y + bob, PLAYER.radius + 5, 0, TAU);
      ctx.stroke();
    }
  }

  function drawFloaters(state, cam) {
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'center';
    for (const floater of state.floaters) {
      ctx.globalAlpha = clamp(floater.life, 0, 1);
      ctx.fillStyle = floater.color;
      ctx.fillText(floater.text, floater.x - cam.x, floater.y - cam.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawNightLight(state, cam, daylight) {
    if (daylight > 0.85) return;
    const darkness = 1 - daylight;
    ctx.fillStyle = `rgba(8, 16, 44, ${0.55 * darkness})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Warm pools of light: the player carries a lantern glow, fires glow wider.
    const lights = [{ x: state.player.x, y: state.player.y, r: 190, warm: 0.5 }];
    for (const fire of state.fires) lights.push({ x: fire.x, y: fire.y, r: CRAFT.fireLight, warm: 1 });
    ctx.globalCompositeOperation = 'lighter';
    for (const light of lights) {
      const lx = light.x - cam.x;
      const ly = light.y - cam.y;
      const g = ctx.createRadialGradient(lx, ly, 10, lx, ly, light.r);
      g.addColorStop(0, `rgba(255, 190, 90, ${0.34 * light.warm * darkness + 0.06})`);
      g.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, light.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function bar(x, y, w, h, frac, color, label) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 1, (w - 2) * clamp(frac, 0, 1), h - 2);
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(label, x + 6, y + h - 4);
  }

  function drawHud(state, helpers) {
    const p = state.player;
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.fillRect(14, 12, 430, 64);
    bar(24, 22, 220, 16, p.hp / PLAYER.maxHp, p.hp > 30 ? PALETTE.hpGood : PALETTE.hpLow, `HP ${Math.ceil(p.hp)}`);
    bar(24, 46, 220, 16, p.hunger / PLAYER.maxHunger, PALETTE.hunger, `Hunger ${Math.ceil(p.hunger)}`);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.fillText('Q berry  ·  F meal  ·  E meat', 252, 34);
    ctx.fillText('1 fire  ·  2 wall  ·  3 cook', 252, 54);

    // Day / night clock, top centre, with the five nights as pips.
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.fillRect(VIEW.width / 2 - 170, 12, 340, 52);
    ctx.font = `bold 17px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(helpers.phaseLabel(), VIEW.width / 2, 34);
    const phaseLength = helpers.phaseLength();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(VIEW.width / 2 - 140, 44, 280, 7);
    ctx.fillStyle = helpers.isNight() ? '#7d8fd4' : '#f2c94c';
    ctx.fillRect(VIEW.width / 2 - 140, 44, 280 * clamp(state.time / phaseLength, 0, 1), 7);
    for (let i = 0; i < CYCLE.nightsToWin; i += 1) {
      ctx.fillStyle = i < state.stats.nights ? '#f2c94c' : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(VIEW.width / 2 - 40 + i * 20, 60, 5, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = PALETTE.hudPanel;
    ctx.fillRect(VIEW.width - 164, 12, 150, 52);
    ctx.font = `bold 20px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(`Score ${state.score}`, VIEW.width - 26, 36);
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.fillText(`${state.stats.kills} wolves  ·  ${state.stats.gathered} gathered`, VIEW.width - 26, 54);

    // Inventory, bottom left.
    const items = [
      ['Wood', state.inv.wood, '#e8b64c'],
      ['Stone', state.inv.stone, '#c9c9d1'],
      ['Berry', state.inv.berry, '#ff7d8a'],
      ['Meal', state.inv.meal, '#f2c94c'],
      ['Meat', state.inv.meat, '#e8a06a'],
      ['Pelt', state.inv.pelt, '#b9ac8f'],
    ];
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.fillRect(14, VIEW.height - 66, 46 * items.length + 14, 52);
    ctx.textAlign = 'center';
    items.forEach(([name, count, color], i) => {
      const x = 14 + 26 + i * 46;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, VIEW.height - 48, 7, 0, TAU);
      ctx.fill();
      ctx.font = `bold 14px ${FONT}`;
      ctx.fillStyle = PALETTE.hudText;
      ctx.fillText(String(count), x, VIEW.height - 30);
      ctx.font = `10px ${FONT}`;
      ctx.fillStyle = PALETTE.hudMuted;
      ctx.fillText(name, x, VIEW.height - 18);
    });

    // Context hint, bottom centre.
    ctx.font = `13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(242, 234, 216, 0.85)';
    let hint = 'Chop trees and rocks, pick berries — build a fire before dark.';
    if (helpers.isNight()) hint = 'Night! Wolves hunt — stay in the firelight and fight back.';
    else if (state.inv.wood >= CRAFT.fireWood && state.inv.stone >= CRAFT.fireStone && state.fires.length === 0) {
      hint = 'You have enough for a campfire — press 1 to build it.';
    }
    ctx.fillText(hint, VIEW.width / 2, VIEW.height - 20);
  }

  function panel(title, lines, accent) {
    ctx.fillStyle = 'rgba(8, 12, 10, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = `bold 52px ${FONT}`;
    ctx.fillText(title, VIEW.width / 2, 240);
    ctx.font = `19px ${FONT}`;
    ctx.fillStyle = PALETTE.hudText;
    lines.forEach((line, i) => {
      ctx.fillText(line, VIEW.width / 2, 300 + i * 32);
    });
  }

  function drawTitle(state, best) {
    panel('EMBER HOLLOW', [
      'A survival game: gather by day, hold the fire by night.',
      'Survive all five nights and see the dawn.',
      '',
      'WASD / arrows — move      Mouse — aim      Click — chop / fight',
      '1 campfire (4 wood + 2 stone)    2 wall (3 wood)    3 cook meal (2 berries)',
      'Q eat berry    F eat meal    E eat meat    P pause',
      '',
      best > 0 ? `Best so far: survived ${best} night${best === 1 ? '' : 's'} — score ${state.score}` : 'No one has survived the hollow yet.',
      '',
      'Click or press Space to begin',
    ], '#ffb347');
  }

  function drawOver(state) {
    panel('THE HOLLOW KEEPS YOU', [
      `You fell on ${state.phase === 'day' ? `day ${state.day}` : `night ${state.day}`}.`,
      `${state.stats.nights} night${state.stats.nights === 1 ? '' : 's'} survived  ·  ${state.stats.kills} wolves slain  ·  ${state.stats.gathered} resources gathered`,
      `Score ${state.score}`,
      '',
      'Click or press Space to try again',
    ], '#e5534b');
  }

  function drawWin(state) {
    panel('DAWN BREAKS — YOU SURVIVED', [
      'Five nights in the hollow, and the sun still rises for you.',
      `${state.stats.kills} wolves slain  ·  ${state.stats.gathered} resources gathered  ·  ${state.stats.crafted} things built`,
      `Score ${state.score}`,
      '',
      'Click or press Space to play again',
    ], '#ffe9a8');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(8, 12, 10, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `bold 40px ${FONT}`;
    ctx.fillText('Paused', VIEW.width / 2, VIEW.height / 2 - 10);
    ctx.font = `17px ${FONT}`;
    ctx.fillText('P or Esc to keep playing', VIEW.width / 2, VIEW.height / 2 + 28);
  }

  function draw(state, screen, best, helpers) {
    time += 1 / 60;
    const cam = camera(state);
    const daylight = helpers.daylight();
    drawGround(cam, daylight);
    const drawables = [];
    for (const node of state.nodes) {
      if (node.hp > 0) drawables.push({ y: node.y, draw: () => (node.kind === 'tree' ? drawTree(node, cam) : node.kind === 'rock' ? drawRock(node, cam) : drawBush(node, cam)) });
    }
    for (const wall of state.walls) drawables.push({ y: wall.y, draw: () => drawWall(wall, cam) });
    for (const fire of state.fires) drawables.push({ y: fire.y, draw: () => drawFire(fire, cam) });
    for (const wolf of state.wolves) drawables.push({ y: wolf.y, draw: () => drawWolf(wolf, cam, state.player) });
    drawables.push({ y: state.player.y, draw: () => drawPlayer(state, cam) });
    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) item.draw();
    drawFloaters(state, cam);
    drawNightLight(state, cam, daylight);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(state, helpers);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_OVER) drawOver(state);
    else if (screen === SCREEN_WIN) drawWin(state);
    else if (screen === SCREEN_PAUSED) drawPaused();
  }

  return { draw };
}
