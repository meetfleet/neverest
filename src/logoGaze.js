import { stepSpring } from './ui/springPhysics.js';

const MAX_GAZE_SVG_UNITS = 34;
const FULL_GAZE_DISTANCE_PX = 320;
const GAZE_SPRING = Object.freeze({
  stiffness: 230,
  damping: 19,
  mass: 1,
  precision: 0.04,
});

/**
 * Convert a viewport pointer position into a bounded SVG-space gaze offset.
 * The response ramps up near the logo, then caps so the mark stays framed.
 *
 * @param {number} clientX - Pointer x coordinate in CSS pixels.
 * @param {number} clientY - Pointer y coordinate in CSS pixels.
 * @param {{left:number, top:number, width:number, height:number}} rect - Logo bounds.
 * @param {number} [maxOffset=MAX_GAZE_SVG_UNITS] - Maximum SVG-space translation.
 * @returns {{x:number, y:number}}
 */
export function calculateLogoGaze(
  clientX,
  clientY,
  rect,
  maxOffset = MAX_GAZE_SVG_UNITS,
) {
  const values = [
    clientX,
    clientY,
    rect?.left,
    rect?.top,
    rect?.width,
    rect?.height,
    maxOffset,
  ];
  if (
    !values.every(Number.isFinite) ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    maxOffset < 0
  ) {
    return { x: 0, y: 0 };
  }

  const dx = clientX - (rect.left + rect.width / 2);
  const dy = clientY - (rect.top + rect.height / 2);
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { x: 0, y: 0 };

  const strength = Math.min(distance / FULL_GAZE_DISTANCE_PX, 1);
  const scale = (maxOffset * strength) / distance;
  return { x: dx * scale, y: dy * scale };
}

function bindSvgParts(state, svg) {
  const legacy = [
    svg.querySelector('#globe'),
    svg.querySelector('#globe_cage'),
  ].filter(Boolean);
  if (legacy.length) {
    state.parts = legacy.map((el) => ({ el, factor: 1, tilt: 0 }));
    return;
  }
  const brand = svg.querySelector('#neverest-brand');
  const typo = svg.querySelector('#neverest-typo');
  if (brand || typo) {
    state.parts = [
      brand ? { el: brand, factor: 0.36, tilt: 0.14 } : null,
      typo ? { el: typo, factor: 0.16, tilt: 0 } : null,
    ].filter(Boolean);
    return;
  }
  // Standalone brand.svg peak: a slight parallax toward the pointer, no
  // tilt — a mountain leans for nobody.
  const paths = [...svg.querySelectorAll('path')];
  if (paths.length) {
    state.parts = [{ el: paths[0], factor: 0.12, tilt: 0 }];
  }
}

/**
 * Make every same-origin logo object marked with `data-logo-gaze` follow the
 * pointer using damped spring physics. Returns a cleanup callback.
 *
 * @param {Document|Element} [root=document] - DOM root to search.
 * @returns {() => void}
 */
export function initLogoGaze(root = document) {
  if (typeof window === 'undefined' || !root?.querySelectorAll) return () => {};

  const logos = [...root.querySelectorAll('[data-logo-gaze]')];
  if (!logos.length) return () => {};

  const reducedMotion = window.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  const states = logos.map((element) => ({
    element,
    parts: [],
    xSpring: { value: 0, target: 0, velocity: 0 },
    ySpring: { value: 0, target: 0, velocity: 0 },
  }));
  let animationFrame = 0;
  let lastTime = 0;
  let disposed = false;

  const applyTransform = (state) => {
    const x = state.xSpring.value;
    const y = state.ySpring.value;
    for (const { el, factor, tilt } of state.parts) {
      const tx = (x * factor).toFixed(2);
      const ty = (y * factor).toFixed(2);
      if (tilt) {
        const deg = (x * tilt).toFixed(2);
        el.style.transformBox = 'fill-box';
        el.style.transformOrigin = 'center';
        el.style.transform = `translate(${tx}px, ${ty}px) rotate(${deg}deg)`;
      } else {
        el.setAttribute('transform', `translate(${tx} ${ty})`);
      }
    }
  };

  const animate = (now) => {
    animationFrame = 0;
    const dt = lastTime ? (now - lastTime) / 1000 : 1 / 60;
    lastTime = now;
    let keepAnimating = false;

    for (const state of states) {
      const settledX = stepSpring(state.xSpring, dt, GAZE_SPRING);
      const settledY = stepSpring(state.ySpring, dt, GAZE_SPRING);
      if (!settledX || !settledY) keepAnimating = true;
      applyTransform(state);
    }

    if (keepAnimating) {
      animationFrame = window.requestAnimationFrame(animate);
    } else {
      lastTime = 0;
    }
  };

  const scheduleAnimation = () => {
    if (!animationFrame) {
      lastTime = 0;
      animationFrame = window.requestAnimationFrame(animate);
    }
  };

  const loadInlineLogos = async () => {
    for (const state of states) {
      const existingSvg = state.element.querySelector('svg');
      if (existingSvg) {
        bindSvgParts(state, existingSvg);
        applyTransform(state);
      }
    }
    const pending = states.filter((state) => state.parts.length === 0);
    if (!pending.length) return;

    await Promise.all(
      pending.map(async (state) => {
        try {
          const source = state.element.dataset.logoSrc || '/brand.svg';
          const response = await window.fetch(source);
          if (!response.ok || disposed) return;
          const markup = await response.text();
          if (disposed) return;

          const svgDocument = new DOMParser().parseFromString(
            markup,
            'image/svg+xml',
          );
          if (svgDocument.querySelector('parsererror')) return;
          const svg = svgDocument.documentElement.cloneNode(true);
          svg.removeAttribute('role');
          svg.removeAttribute('aria-labelledby');
          svg.setAttribute('aria-hidden', 'true');
          svg.setAttribute('focusable', 'false');
          svg.querySelector('title')?.remove();
          state.element.replaceChildren(svg);
          bindSvgParts(state, svg);
          applyTransform(state);
        } catch {
          // Keep the already-rendered <img> fallback if the inline asset cannot load.
        }
      }),
    );
  };

  if (!reducedMotion) void loadInlineLogos();

  const onPointerMove = (event) => {
    if (reducedMotion || event.pointerType === 'touch') return;
    for (const state of states) {
      const maxOffset = state.element.classList.contains('title-logo')
        ? 20
        : MAX_GAZE_SVG_UNITS;
      const gaze = calculateLogoGaze(
        event.clientX,
        event.clientY,
        state.element.getBoundingClientRect(),
        maxOffset,
      );
      state.xSpring.target = gaze.x;
      state.ySpring.target = gaze.y;
    }
    scheduleAnimation();
  };

  const resetGaze = () => {
    for (const state of states) {
      state.xSpring.target = 0;
      state.ySpring.target = 0;
    }
    scheduleAnimation();
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('blur', resetGaze);
  document.documentElement.addEventListener('pointerleave', resetGaze);

  return () => {
    disposed = true;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('blur', resetGaze);
    document.documentElement.removeEventListener('pointerleave', resetGaze);
    if (animationFrame) window.cancelAnimationFrame(animationFrame);
  };
}
