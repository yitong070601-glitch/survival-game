// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// play, paused, game over and victory.
//
// ?seed=N fixes the world. ?shot=start|day|night|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, CYCLE, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CRAFT, EVENT_DAWN, EVENT_HIT, EVENT_NIGHT, EVENT_OVER, EVENT_WIN } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

/** Tiny synthesized sounds (WebAudio, no files): a chop, a hit, a craft chime, a night drone. */
let audio = null;
function ensureAudio() {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    audio = null;
  }
}
function beep(freq, seconds, type, gainValue) {
  if (!audio) return;
  try {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainValue, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + seconds);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + seconds);
  } catch {
    // Sound is garnish: a failure here never stops the game.
  }
}
function soundFor(events) {
  if (events & EVENT_NIGHT) beep(110, 0.7, 'sawtooth', 0.05);
  else if (events & EVENT_DAWN) {
    beep(523, 0.25, 'sine', 0.06);
    setTimeout(() => beep(659, 0.3, 'sine', 0.06), 140);
  } else if (events & EVENT_CRAFT) beep(880, 0.12, 'sine', 0.05);
  else if (events & EVENT_HIT) beep(160, 0.15, 'square', 0.05);
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, helpers());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function helpers() {
  return {
    daylight: () => world.daylight(),
    isNight: () => world.isNight(),
    phaseLabel: () => world.phaseLabel(),
    phaseLength: () => (world.state.phase === 'day' ? CYCLE.daySeconds : CYCLE.nightSeconds),
  };
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // Test hook: lets an automated playthrough read the live world (screen,
  // health, inventory, wolves) without touching how the game plays.
  window.__ember = { world, screen: () => screen };

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    ensureAudio();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Gather by day, survive the night.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WIN : SCREEN_OVER;
    if (world.state.stats.nights > best) {
      best = world.state.stats.nights;
      saveBest(best);
    }
    announce(won ? `You survived all five nights. Score ${world.state.score}.` : `Game over. Score ${world.state.score}. Best ${best} nights.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions.flags & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN)) {
      startGame();
    } else if (actions.flags & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions.flags & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    return actions;
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { moveX: 0, moveY: 0, aimX: 1, aimY: 0, attack: false, craftFire: false, craftWall: false, cook: false, eatBerry: false, eatMeal: false, eatMeat: false }, true);
      return;
    }
    const dir = input.direction();
    const mouse = input.mouse();
    // Aim in world space: from the player on screen toward the mouse.
    const camX = Math.min(Math.max(world.state.player.x - 640, 0), 2560 - 1280);
    const camY = Math.min(Math.max(world.state.player.y - 360, 0), 1600 - 720);
    const playerScreenX = world.state.player.x - camX;
    const playerScreenY = world.state.player.y - camY;
    const aimX = mouse.x - playerScreenX;
    const aimY = mouse.y - playerScreenY;
    const events = world.step(STEP, {
      moveX: dir.x,
      moveY: dir.y,
      aimX: mouse.inWindow ? aimX : world.state.player.aimX,
      aimY: mouse.inWindow ? aimY : world.state.player.aimY,
      attack: mouse.down,
      craftFire: actions.craftFire,
      craftWall: actions.craftWall,
      cook: actions.cook,
      eatBerry: actions.eatBerry,
      eatMeal: actions.eatMeal,
      eatMeat: actions.eatMeat,
    });
    soundFor(events);
    if (events & EVENT_OVER) endGame(false);
    else if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_NIGHT) announce(`Night ${world.state.day}. Wolves are coming — stay near the fire.`);
    else if (events & EVENT_DAWN) announce(`Dawn of day ${world.state.day}. You survived the night.`);
    else if (events & EVENT_HIT) announce(`Bitten! ${Math.ceil(world.state.player.hp)} health left.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, helpers());
  }

  // Leaving the tab pauses a running game rather than letting wolves bite unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Hollow. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
