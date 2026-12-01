/**
 * Lightweight damped-harmonic spring physics engine for interactive UI motion.
 * Drives interruptible `requestAnimationFrame` springs with zero idle cost.
 */

const DEFAULT_SPRING = Object.freeze({
  stiffness: 380,
  damping: 26,
  mass: 1,
  precision: 0.001,
});

/**
 * Advance a 1D spring by `dt` seconds using sub-stepped semi-implicit Euler
 * integration so high-stiffness springs stay unconditionally stable across
 * variable refresh rates.
 *
 * @param {{ value: number, target: number, velocity: number }} state
 * @param {number} dt - Elapsed seconds.
 * @param {{ stiffness?: number, damping?: number, mass?: number, precision?: number }} [config]
 * @returns {boolean} True when the spring has settled at `target`.
 */
export function stepSpring(state, dt, config = DEFAULT_SPRING) {
  const stiffness = config.stiffness ?? DEFAULT_SPRING.stiffness;
  const damping = config.damping ?? DEFAULT_SPRING.damping;
  const mass = config.mass ?? DEFAULT_SPRING.mass;
  const precision = config.precision ?? DEFAULT_SPRING.precision;

  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  if (clampedDt === 0) return false;

  const steps = clampedDt > 0.016 ? 2 : 1;
  const h = clampedDt / steps;

  for (let i = 0; i < steps; i++) {
    const displacement = state.value - state.target;
    const force = -stiffness * displacement - damping * state.velocity;
    state.velocity += (force / mass) * h;
    state.value += state.velocity * h;
  }

  const settled =
    Math.abs(state.target - state.value) <= precision &&
    Math.abs(state.velocity) <= precision * 6;
  if (settled) {
    state.value = state.target;
    state.velocity = 0;
  }
  return settled;
}

/**
 * Create a 1D damped spring that runs on `requestAnimationFrame` only while
 * unsettled and stops immediately on `destroy()`.
 */
export function createSpring({
  value = 0,
  stiffness = 380,
  damping = 26,
  mass = 1,
  precision = 0.001,
  onUpdate,
  onRest,
} = {}) {
  const state = { value, target: value, velocity: 0 };
  const config = { stiffness, damping, mass, precision };
  let frame = 0;
  let lastTime = 0;
  let destroyed = false;

  const reducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const tick = (now) => {
    frame = 0;
    if (destroyed) return;
    const dt = lastTime ? (now - lastTime) / 1000 : 1 / 60;
    lastTime = now;
    const settled = stepSpring(state, dt, config);
    onUpdate?.(state.value, state);
    if (settled) {
      lastTime = 0;
      onRest?.(state.value);
    } else {
      frame = window.requestAnimationFrame(tick);
    }
  };

  return {
    get value() {
      return state.value;
    },
    get velocity() {
      return state.velocity;
    },
    setConfig(next = {}) {
      if (Number.isFinite(next.stiffness)) config.stiffness = next.stiffness;
      if (Number.isFinite(next.damping)) config.damping = next.damping;
      if (Number.isFinite(next.mass)) config.mass = next.mass;
    },
    setTarget(target, { impulse = 0 } = {}) {
      if (destroyed) return;
      state.target = target;
      if (impulse) state.velocity += impulse;
      if (typeof window === 'undefined' || reducedMotion()) {
        state.value = target;
        state.velocity = 0;
        onUpdate?.(state.value, state);
        onRest?.(state.value);
        return;
      }
      if (!frame) {
        lastTime = 0;
        frame = window.requestAnimationFrame(tick);
      }
    },
    snap(valueNow) {
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      lastTime = 0;
      state.value = valueNow;
      state.target = valueNow;
      state.velocity = 0;
      onUpdate?.(valueNow, state);
    },
    destroy() {
      destroyed = true;
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
    },
  };
}

const SPRING_PRESS_SELECTOR = [
  '#top-center-actions button',
  '.ui-button--action',
  '.ui-button--primary',
  '.ui-button--icon',
  '.ui-rail__item',
  '#gev-voice-button',
  '#gev-chat-button',
  '.visual-presets__style',
  '.visual-presets__chip',
  '.first-run-missions button',
  '.first-run-enter',
  '.first-run-link-card',
  '#title-bar button.title-logo',
  '#key-setup-chip',
  '.locale-picker-button',
].join(', ');

/**
 * Attach interruptible spring press/release physics to interactive UI controls
 * via delegated pointer events. Uses independent CSS `scale` so existing
 * `transform` positioning is never disturbed.
 *
 * @param {Document|Element} [root=document]
 * @returns {() => void} Cleanup callback.
 */
export function installSpringInteractions(root = document) {
  if (typeof window === 'undefined' || !root?.addEventListener) return () => {};
  const reducedMotion = () =>
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const activeSprings = new WeakMap();
  let pressedElement = null;

  const ensureSpring = (el) => {
    let spring = activeSprings.get(el);
    if (spring) return spring;
    spring = createSpring({
      value: 1,
      stiffness: 460,
      damping: 20,
      precision: 0.0008,
      onUpdate(val) {
        el.style.scale = val === 1 ? '' : val.toFixed(4);
      },
      onRest(val) {
        if (val === 1) {
          el.style.scale = '';
          activeSprings.delete(el);
        }
      },
    });
    activeSprings.set(el, spring);
    return spring;
  };

  const releasePressed = () => {
    if (!pressedElement) return;
    const el = pressedElement;
    pressedElement = null;
    if (reducedMotion()) {
      el.style.scale = '';
      return;
    }
    const spring = ensureSpring(el);
    // Critically damped (damping ≈ 2·√stiffness): back to rest, no wobble.
    spring.setConfig({ stiffness: 420, damping: 41 });
    spring.setTarget(1);
  };

  const onPointerDown = (event) => {
    if (reducedMotion() || event.button > 0) return;
    const target = event.target?.closest?.(SPRING_PRESS_SELECTOR);
    if (
      !target ||
      target.disabled ||
      target.getAttribute('aria-disabled') === 'true'
    )
      return;
    pressedElement = target;
    const spring = ensureSpring(target);
    spring.setConfig({ stiffness: 620, damping: 50 });
    spring.setTarget(0.97);
  };

  root.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', releasePressed, { passive: true });
  window.addEventListener('pointercancel', releasePressed, { passive: true });
  window.addEventListener('blur', releasePressed);

  return () => {
    root.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', releasePressed);
    window.removeEventListener('pointercancel', releasePressed);
    window.removeEventListener('blur', releasePressed);
    releasePressed();
  };
}
