// Keyboard and mouse, turned into the world's input shape. Keys are read
// every frame; actions (craft, eat, pause, confirm) fire once per press.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const KEY_CRAFT_FIRE = 'Digit1';
const KEY_CRAFT_WALL = 'Digit2';
const KEY_COOK = 'Digit3';

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, down: false, inWindow: false };
  let actions = 0;

  function isDown(code) {
    return keys.has(code);
  }

  function onKeyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) pressed.add(event.code);
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'Enter') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.inWindow = true;
  }

  function onMouseDown(event) {
    if (event.button === 0) {
      mouse.down = true;
      onMouseMove(event);
      actions |= ACTION_CONFIRM;
    }
  }

  function onMouseUp(event) {
    if (event.button === 0) mouse.down = false;
  }

  function onBlur() {
    keys.clear();
    mouse.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  return {
    /** Movement and aim in screen space; main.js turns the aim into world space. */
    direction() {
      let x = 0;
      let y = 0;
      if (isDown('KeyA') || isDown('ArrowLeft')) x -= 1;
      if (isDown('KeyD') || isDown('ArrowRight')) x += 1;
      if (isDown('KeyW') || isDown('ArrowUp')) y -= 1;
      if (isDown('KeyS') || isDown('ArrowDown')) y += 1;
      return { x, y };
    },
    mouse() {
      return { x: mouse.x, y: mouse.y, down: mouse.down, inWindow: mouse.inWindow };
    },
    /** One-shot actions since the last call: confirm / pause flags plus crafts and meals. */
    takeActions() {
      const out = actions;
      actions = 0;
      const once = {
        craftFire: pressed.has(KEY_CRAFT_FIRE),
        craftWall: pressed.has(KEY_CRAFT_WALL),
        cook: pressed.has(KEY_COOK),
        eatBerry: pressed.has('KeyQ'),
        eatMeal: pressed.has('KeyF'),
        eatMeat: pressed.has('KeyE'),
      };
      pressed.clear();
      return { flags: out, ...once };
    },
    /** Held keys, for the playtest harness: press and release keys by code. */
    debugSetKey(code, down) {
      if (down) keys.add(code);
      else keys.delete(code);
    },
    debugMouse(x, y, down) {
      mouse.x = x;
      mouse.y = y;
      mouse.down = down;
      mouse.inWindow = true;
    },
  };
}
