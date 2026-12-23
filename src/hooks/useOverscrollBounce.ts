import { useEffect, RefObject } from 'react';

export interface ElasticOverscrollPreset {
  maxPull: number;
  stiffness: number;
  damping: number;
  mass: number;
  wheelSensitivity: number;
  touchSensitivity: number;
  /** Exponential decay rate (1/s) that smoothly releases wheel pull with zero pause */
  wheelDecayRate: number;
}

export interface UseOverscrollBounceOptions {
  /** Maximum rubber-band pull distance in pixels (default: 34) */
  maxPull?: number;
  /** Spring stiffness for smooth return (default: 340) */
  stiffness?: number;
  /** Spring damping — controls stability and subtlety (default: 30) */
  damping?: number;
  /** Spring mass (default: 0.85) */
  mass?: number;
  /** Sensitivity multiplier for mouse wheel / trackpad overscroll (default: 0.22) */
  wheelSensitivity?: number;
  /** Sensitivity multiplier for touch drag overscroll (default: 0.34) */
  touchSensitivity?: number;
  /** Enable or disable the effect */
  enabled?: boolean;
}

const PAGE_PRESET: ElasticOverscrollPreset = {
  maxPull: 34,
  stiffness: 370,
  damping: 25.5,
  mass: 0.78,
  wheelSensitivity: 0.22,
  touchSensitivity: 0.34,
  wheelDecayRate: 26,
};

const PANEL_PRESET: ElasticOverscrollPreset = {
  maxPull: 22,
  stiffness: 400,
  damping: 26.5,
  mass: 0.74,
  wheelSensitivity: 0.18,
  touchSensitivity: 0.28,
  wheelDecayRate: 28,
};

/** Fixed 240Hz physics substep ensures identical stability across 60Hz, 120Hz, and 240Hz screens */
const PHYSICS_SUBSTEP_SEC = 1 / 240;

interface ContainerOverscrollState {
  container: HTMLElement;
  preset: ElasticOverscrollPreset;
  /** Accumulated un-damped pull (+ = pulled down at top, - = pulled up at bottom) */
  rawPull: number;
  /** Rubber-banded target offset the spring smoothly tracks */
  targetOffset: number;
  /** Rendered visual offset in pixels (only ever written inside RAF) */
  offset: number;
  /** Spring velocity in px/sec */
  velocity: number;
  /** True while a touch finger is actively pulling this container */
  isTouchHeld: boolean;
  /** True when native scroll reversed away from boundary to release rapidly */
  isFastRelease: boolean;
  /** Last rendered pixel string value to skip redundant style writes */
  lastRenderedPx: number;
  activeTargets: HTMLElement[];
  lastScrollTop: number;
  lastScrollTime: number;
  wasAtTop: boolean;
  wasAtBottom: boolean;
}

/**
 * Applies smooth hyperbolic rubber-band resistance to raw pull distance.
 * Starts soft and elastic, then tightens progressively so it never hits a harsh wall.
 */
function applyRubberBand(rawDistance: number, maxPull: number): number {
  const abs = Math.abs(rawDistance);
  if (abs < 0.001) return 0;
  const sign = rawDistance < 0 ? -1 : 1;
  const damped = (maxPull * abs) / (abs + maxPull * 1.15);
  return sign * damped;
}

function getBoundaryFlags(el: HTMLElement): {
  atTop: boolean;
  atBottom: boolean;
  hasScrollRange: boolean;
} {
  const hasScrollRange = el.scrollHeight > el.clientHeight + 2;
  const atTop = el.scrollTop <= 1;
  const atBottom = Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight - 1;
  return { atTop, atBottom, hasScrollRange };
}

function normalizeWheelDeltaY(e: WheelEvent, container: HTMLElement): number {
  if (e.deltaMode === 1) {
    return e.deltaY * 16;
  }
  if (e.deltaMode === 2) {
    return e.deltaY * Math.max(240, container.clientHeight * 0.85);
  }
  return e.deltaY;
}

function isScrollableOverflow(overflowY: string): boolean {
  return overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
}

function shouldIgnoreTarget(target: EventTarget | null, isTouch: boolean): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('[data-overscroll-ignore]')) return true;
  if (isTouch) {
    if (
      target.tagName === 'INPUT' &&
      (target as HTMLInputElement).type === 'range'
    ) {
      return true;
    }
    if (target.tagName === 'SELECT') return true;
  }
  return false;
}

/**
 * Walks up the DOM from an event target to find the nearest scrollable container
 * that has reached its top or bottom boundary in the requested scroll direction.
 * Returns `null` whenever an inner container still has room to scroll natively.
 */
function resolveOverscrollContainer(
  target: EventTarget | null,
  deltaY: number
): HTMLElement | null {
  let node = target instanceof HTMLElement ? target : null;
  let fallbackCandidate: HTMLElement | null = null;

  while (node && node !== document.documentElement) {
    if (node.hasAttribute('data-overscroll-ignore')) {
      return null;
    }

    const explicitKind = node.getAttribute('data-overscroll-container');
    const style = window.getComputedStyle(node);
    const scrollableStyle = isScrollableOverflow(style.overflowY);
    const { atTop, atBottom, hasScrollRange } = getBoundaryFlags(node);

    const isEligibleScrollContainer =
      Boolean(explicitKind) || (scrollableStyle && hasScrollRange);

    if (isEligibleScrollContainer) {
      if (hasScrollRange) {
        if (deltaY < 0 && !atTop) return null;
        if (deltaY > 0 && !atBottom) return null;
      }

      const hittingBoundary =
        (deltaY < 0 && atTop) || (deltaY > 0 && atBottom);

      if (hittingBoundary) {
        const containsOverscroll =
          style.overscrollBehaviorY === 'contain' || style.overscrollBehaviorY === 'none';

        if (explicitKind || containsOverscroll || node.clientHeight >= 150) {
          return node;
        }
        if (!fallbackCandidate) {
          fallbackCandidate = node;
        }
      }
    }

    node = node.parentElement;
  }

  return fallbackCandidate;
}

/**
 * Resolves inner visual elements to translate without disturbing fixed/sticky chrome.
 */
function resolveVisualTargets(container: HTMLElement): HTMLElement[] {
  const explicitContent = container.querySelector<HTMLElement>(':scope > [data-overscroll-content]');
  if (explicitContent) {
    return [explicitContent];
  }

  const targets: HTMLElement[] = [];
  const children = container.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!(child instanceof HTMLElement)) continue;
    const tag = child.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE') continue;
    const pos = window.getComputedStyle(child).position;
    if (pos === 'fixed' || pos === 'sticky') continue;
    targets.push(child);
    if (targets.length >= 24) break;
  }
  return targets;
}

function getPresetForContainer(container: HTMLElement): ElasticOverscrollPreset {
  const explicitKind = container.getAttribute('data-overscroll-container');
  if (explicitKind === 'page') return PAGE_PRESET;
  if (explicitKind === 'panel') return PANEL_PRESET;
  return container.clientHeight >= window.innerHeight * 0.72 ? PAGE_PRESET : PANEL_PRESET;
}

function applyTranslateToTargets(targets: HTMLElement[], px: number): void {
  const isAtRest = Math.abs(px) < 0.08;
  const value = isAtRest ? '' : `0 ${px.toFixed(2)}px 0`;
  for (let i = 0; i < targets.length; i++) {
    // Standalone CSS `translate` composes smoothly on the GPU without overwriting
    // Framer Motion transforms or causing heavy `will-change` layer promotion stutters.
    targets[i].style.translate = value;
  }
}

/**
 * Site-wide, ultra-stable elastic rubber-band overscroll controller.
 * Mount once at the root of the application.
 *
 * Uses a continuous dual-variable spring (`targetOffset` -> `offset`) with fixed 240Hz
 * physics substeps and vsync-only DOM updates so wheel ticks, trackpad momentum, and
 * touch drags blend seamlessly with zero teleporting, zero sawtooth jitter, and zero
 * scroll freezing across desktop and mobile devices.
 */
export function useGlobalElasticOverscroll(enabled = true): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const states = new WeakMap<HTMLElement, ContainerOverscrollState>();
    const activeStates = new Set<ContainerOverscrollState>();
    let rafId: number | null = null;
    let lastFrameTime = 0;

    // Single-finger touch tracking with gesture-axis lock
    let activeTouchId: number | null = null;
    let touchContainer: HTMLElement | null = null;
    let touchStartX = 0;
    let touchStartY = 0;
    let lastTouchY = 0;
    let touchAxisLock: 'none' | 'vertical' | 'horizontal' = 'none';

    const getOrCreateState = (container: HTMLElement): ContainerOverscrollState => {
      let state = states.get(container);
      if (!state) {
        const { atTop, atBottom } = getBoundaryFlags(container);
        state = {
          container,
          preset: getPresetForContainer(container),
          rawPull: 0,
          targetOffset: 0,
          offset: 0,
          velocity: 0,
          isTouchHeld: false,
          isFastRelease: false,
          lastRenderedPx: 0,
          activeTargets: [],
          lastScrollTop: container.scrollTop,
          lastScrollTime: performance.now(),
          wasAtTop: atTop,
          wasAtBottom: atBottom,
        };
        states.set(container, state);
      }
      return state;
    };

    const renderStateOffset = (state: ContainerOverscrollState, px: number) => {
      const clamped = Math.max(-state.preset.maxPull, Math.min(state.preset.maxPull, px));
      const nextPx = Math.abs(clamped) < 0.06 ? 0 : clamped;

      if (nextPx === 0 && state.lastRenderedPx === 0) return;
      if (nextPx !== 0 && Math.abs(nextPx - state.lastRenderedPx) < 0.01) return;
      state.lastRenderedPx = nextPx;

      if (nextPx !== 0) {
        if (state.activeTargets.length === 0) {
          state.activeTargets = resolveVisualTargets(state.container);
        }
        applyTranslateToTargets(state.activeTargets, nextPx);
      } else if (state.activeTargets.length > 0) {
        applyTranslateToTargets(state.activeTargets, 0);
        state.activeTargets = [];
      }
    };

    const settleStateAtRest = (state: ContainerOverscrollState) => {
      state.rawPull = 0;
      state.targetOffset = 0;
      state.offset = 0;
      state.velocity = 0;
      state.isTouchHeld = false;
      state.isFastRelease = false;
      renderStateOffset(state, 0);
      activeStates.delete(state);
    };

    const ensureLoopRunning = () => {
      if (rafId !== null || activeStates.size === 0) return;
      lastFrameTime = performance.now();

      const step = (now: number) => {
        // Cap frame delta to 32ms so tab switches or heavy renders never destabilize the spring
        const frameDt = Math.min(Math.max((now - lastFrameTime) / 1000, 0.001), 0.032);
        lastFrameTime = now;

        const finished: ContainerOverscrollState[] = [];

        activeStates.forEach((state) => {
          if (!state.container.isConnected) {
            finished.push(state);
            return;
          }

          const { maxPull, stiffness, damping, mass, wheelDecayRate } = state.preset;

          if (state.isTouchHeld) {
            // While finger is down, follow targetOffset with low-latency exponential smoothing
            // (eliminates 1px touch digitizer noise while staying locked to the finger)
            const followAlpha = 1 - Math.exp(-38 * frameDt);
            const prevOffset = state.offset;
            state.offset += (state.targetOffset - state.offset) * followAlpha;
            state.velocity = (state.offset - prevOffset) / frameDt;
            renderStateOffset(state, state.offset);
            return;
          }

          // Smoothly decay wheel/momentum pull back to 0 immediately (0ms hang, zero sawtooth jump)
          if (Math.abs(state.rawPull) > 0.05) {
            const decayRate = state.isFastRelease ? wheelDecayRate * 2.4 : wheelDecayRate;
            state.rawPull *= Math.exp(-decayRate * frameDt);
            if (Math.abs(state.rawPull) < 0.08) {
              state.rawPull = 0;
            }
            state.targetOffset = applyRubberBand(state.rawPull, maxPull);
          } else {
            state.rawPull = 0;
            state.targetOffset = 0;
          }

          // Fixed-timestep semi-implicit Euler integration for rock-solid spring stability
          // across 60Hz, 90Hz, 120Hz, 144Hz, and 240Hz displays
          const effectiveStiffness = state.isFastRelease ? stiffness * 1.45 : stiffness;
          const effectiveDamping = state.isFastRelease ? damping * 1.35 : damping;
          const substeps = Math.max(1, Math.ceil(frameDt / PHYSICS_SUBSTEP_SEC));
          const subDt = frameDt / substeps;

          for (let s = 0; s < substeps; s++) {
            const displacement = state.offset - state.targetOffset;
            const springForce = -effectiveStiffness * displacement;
            const dampingForce = -effectiveDamping * state.velocity;
            const acceleration = (springForce + dampingForce) / mass;

            state.velocity += acceleration * subDt;
            state.offset += state.velocity * subDt;
          }

          // Settle cleanly once motion is imperceptible
          if (
            Math.abs(state.targetOffset) < 0.05 &&
            Math.abs(state.offset) < 0.1 &&
            Math.abs(state.velocity) < 1.2
          ) {
            finished.push(state);
          } else {
            renderStateOffset(state, state.offset);
          }
        });

        for (let i = 0; i < finished.length; i++) {
          settleStateAtRest(finished[i]);
        }

        if (activeStates.size > 0) {
          rafId = requestAnimationFrame(step);
        } else {
          rafId = null;
        }
      };

      rafId = requestAnimationFrame(step);
    };

    const activateState = (state: ContainerOverscrollState) => {
      activeStates.add(state);
      ensureLoopRunning();
    };

    const releaseStretchedInOppositeDirection = (deltaY: number) => {
      activeStates.forEach((state) => {
        if (state.isTouchHeld) return;
        const movingAwayFromTop = (state.offset > 0.1 || state.rawPull > 0.1) && deltaY > 0;
        const movingAwayFromBottom = (state.offset < -0.1 || state.rawPull < -0.1) && deltaY < 0;
        if (movingAwayFromTop || movingAwayFromBottom) {
          state.rawPull = 0;
          state.targetOffset = 0;
          state.isFastRelease = true;
          activateState(state);
        }
      });
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) < 0.5) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.15) return;
      if (shouldIgnoreTarget(e.target, false)) return;

      releaseStretchedInOppositeDirection(e.deltaY);

      const container = resolveOverscrollContainer(e.target, e.deltaY);
      if (!container) return;

      const state = getOrCreateState(container);
      const { maxPull, wheelSensitivity } = state.preset;
      const normalizedDeltaY = normalizeWheelDeltaY(e, container);

      // Clamp single wheel tick so coarse mouse wheels feel as buttery as trackpads
      const clampedDelta = Math.max(-90, Math.min(90, normalizedDeltaY));
      state.isFastRelease = false;
      state.rawPull += -clampedDelta * wheelSensitivity;
      state.rawPull = Math.max(-maxPull * 2.2, Math.min(maxPull * 2.2, state.rawPull));
      state.targetOffset = applyRubberBand(state.rawPull, maxPull);

      // Notice: we NEVER write `style.translate` synchronously here — RAF interpolates smoothly
      activateState(state);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        if (touchContainer) {
          const st = states.get(touchContainer);
          if (st) {
            st.isTouchHeld = false;
            st.rawPull = 0;
            st.targetOffset = 0;
            st.velocity = 0;
            activateState(st);
          }
        }
        activeTouchId = null;
        touchContainer = null;
        touchAxisLock = 'none';
        return;
      }

      if (shouldIgnoreTarget(e.target, true)) return;

      const touch = e.touches[0];
      activeTouchId = touch.identifier;
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      lastTouchY = touch.clientY;
      touchAxisLock = 'none';
      touchContainer = null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || e.touches.length !== 1) return;

      let touch: Touch | null = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === activeTouchId) {
          touch = e.touches[i];
          break;
        }
      }
      if (!touch) return;

      const totalDx = touch.clientX - touchStartX;
      const totalDy = touch.clientY - touchStartY;

      if (touchAxisLock === 'none') {
        if (Math.abs(totalDx) < 4 && Math.abs(totalDy) < 4) return;
        touchAxisLock =
          Math.abs(totalDx) > Math.abs(totalDy) * 1.2 ? 'horizontal' : 'vertical';
      }

      if (touchAxisLock === 'horizontal') return;

      const fingerDeltaY = touch.clientY - lastTouchY;
      lastTouchY = touch.clientY;
      if (Math.abs(fingerDeltaY) < 0.5) return;

      const scrollDeltaY = -fingerDeltaY;

      // Smoothly unwind if finger reverses direction while stretched
      if (touchContainer) {
        const activeState = states.get(touchContainer);
        if (activeState && Math.abs(activeState.rawPull) > 0.1) {
          const pullingTop = activeState.rawPull > 0;
          const reversing =
            (pullingTop && fingerDeltaY < 0) || (!pullingTop && fingerDeltaY > 0);
          if (reversing) {
            activeState.rawPull += fingerDeltaY * activeState.preset.touchSensitivity * 1.3;
            if ((pullingTop && activeState.rawPull <= 0) || (!pullingTop && activeState.rawPull >= 0)) {
              activeState.rawPull = 0;
              activeState.targetOffset = 0;
              activeState.isTouchHeld = false;
              activeState.isFastRelease = true;
              touchContainer = null;
            } else {
              activeState.targetOffset = applyRubberBand(
                activeState.rawPull,
                activeState.preset.maxPull
              );
            }
            activateState(activeState);
            return;
          }
        }
      }

      const container = resolveOverscrollContainer(e.target, scrollDeltaY);
      if (!container) return;

      touchContainer = container;
      const state = getOrCreateState(container);
      const { maxPull, touchSensitivity } = state.preset;

      state.isTouchHeld = true;
      state.isFastRelease = false;
      state.rawPull += fingerDeltaY * touchSensitivity;

      const { atTop, atBottom } = getBoundaryFlags(container);
      if (atTop && !atBottom && state.rawPull < 0) state.rawPull = 0;
      if (atBottom && !atTop && state.rawPull > 0) state.rawPull = 0;

      state.rawPull = Math.max(-maxPull * 2.2, Math.min(maxPull * 2.2, state.rawPull));
      state.targetOffset = applyRubberBand(state.rawPull, maxPull);
      activateState(state);
    };

    const finishTouch = () => {
      if (touchContainer) {
        const state = states.get(touchContainer);
        if (state) {
          state.isTouchHeld = false;
          state.rawPull = 0;
          state.targetOffset = 0;
          // Prevent outward coasting velocity when finger lifts so spring-back starts immediately
          if ((state.offset > 0 && state.velocity > 0) || (state.offset < 0 && state.velocity < 0)) {
            state.velocity *= 0.15;
          }
          activateState(state);
        }
      }
      activeTouchId = null;
      touchContainer = null;
      touchAxisLock = 'none';
    };

    /**
     * Passive capture-phase scroll listener:
     * 1. Injects a smooth, subtle cushion impulse when fast native momentum reaches an edge.
     * 2. Immediately releases any stretch if native scrolling moves away from the edge.
     */
    const onScrollCapture = (e: Event) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.hasAttribute('data-overscroll-ignore')) return;

      const explicitKind = target.getAttribute('data-overscroll-container');
      const hasScrollRange = target.scrollHeight > target.clientHeight + 2;
      if (!explicitKind && !hasScrollRange) return;

      const state = getOrCreateState(target);
      const now = performance.now();
      const dt = now - state.lastScrollTime;
      const currentTop = target.scrollTop;
      const deltaScroll = currentTop - state.lastScrollTop;
      const { atTop, atBottom } = getBoundaryFlags(target);

      // If native scroll moves away from a stretched edge, immediately release cleanly
      if ((state.offset > 0.2 || state.rawPull > 0.2) && !atTop) {
        state.rawPull = 0;
        state.targetOffset = 0;
        state.isTouchHeld = false;
        state.isFastRelease = true;
        activateState(state);
      } else if ((state.offset < -0.2 || state.rawPull < -0.2) && !atBottom) {
        state.rawPull = 0;
        state.targetOffset = 0;
        state.isTouchHeld = false;
        state.isFastRelease = true;
        activateState(state);
      }

      // Smooth momentum cushion when fast manual scrolling reaches top or bottom boundary
      const isActiveTouchTarget = touchContainer === target && activeTouchId !== null;
      if (
        hasScrollRange &&
        !isActiveTouchTarget &&
        dt >= 5 &&
        dt <= 85 &&
        Math.abs(deltaScroll) > 6 &&
        Math.abs(deltaScroll) < 220
      ) {
        const speedPxPerMs = Math.abs(deltaScroll) / dt;
        const hitTop = !state.wasAtTop && atTop && deltaScroll < 0;
        const hitBottom = !state.wasAtBottom && atBottom && deltaScroll > 0;

        if ((hitTop || hitBottom) && speedPxPerMs >= 0.45 && Math.abs(state.offset) < 1.5) {
          const { maxPull } = state.preset;
          const cushionPull = Math.min(maxPull * 0.85, speedPxPerMs * 7.5);
          state.isFastRelease = false;
          state.rawPull = hitTop ? cushionPull : -cushionPull;
          state.targetOffset = applyRubberBand(state.rawPull, maxPull);
          activateState(state);
        }
      }

      state.lastScrollTop = currentTop;
      state.lastScrollTime = now;
      state.wasAtTop = atTop;
      state.wasAtBottom = atBottom;
    };

    const releaseAllOnInterruption = () => {
      activeTouchId = null;
      touchContainer = null;
      touchAxisLock = 'none';
      activeStates.forEach((state) => {
        state.isTouchHeld = false;
        state.rawPull = 0;
        state.targetOffset = 0;
        state.velocity = 0;
        state.isFastRelease = true;
        activateState(state);
      });
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        releaseAllOnInterruption();
      }
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', finishTouch, { passive: true });
    window.addEventListener('touchcancel', finishTouch, { passive: true });
    document.addEventListener('scroll', onScrollCapture, { passive: true, capture: true });
    window.addEventListener('blur', releaseAllOnInterruption);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      activeStates.forEach((state) => {
        if (state.activeTargets.length > 0) {
          applyTranslateToTargets(state.activeTargets, 0);
        }
      });
      activeStates.clear();

      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', finishTouch);
      window.removeEventListener('touchcancel', finishTouch);
      document.removeEventListener('scroll', onScrollCapture, true);
      window.removeEventListener('blur', releaseAllOnInterruption);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled]);
}

/**
 * Optional ref-based helper that marks a specific container and content wrapper
 * for the global elastic overscroll controller.
 */
export function useOverscrollBounce(
  containerRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  options: UseOverscrollBounceOptions = {}
): void {
  const { enabled = true, maxPull = 34 } = options;

  useEffect(() => {
    if (!enabled) return;
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    const kind = maxPull >= 30 ? 'page' : 'panel';
    container.setAttribute('data-overscroll-container', kind);
    content.setAttribute('data-overscroll-content', 'true');

    return () => {
      container.removeAttribute('data-overscroll-container');
      content.removeAttribute('data-overscroll-content');
    };
  }, [containerRef, contentRef, enabled, maxPull]);
}
