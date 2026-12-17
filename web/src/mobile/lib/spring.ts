/**
 * A tiny spring, for the sheets. A spring starts from the current value with the current
 * velocity, so a gesture can grab a moving sheet and throw it back without a jump.
 *
 * `response` is roughly how long it takes to get there (seconds), `damping` 1 means no
 * overshoot. Values follow Apple's: a sheet is 0.8 / 0.3.
 */
export type SpringOptions = { response?: number; damping?: number; velocity?: number };

export function animateSpring(
  from: number,
  to: number,
  onFrame: (value: number, velocity: number) => void,
  { response = 0.34, damping = 0.86, velocity = 0 }: SpringOptions = {}
): { cancel: () => void; done: Promise<void> } {
  const stiffness = (2 * Math.PI) / response;
  const k = stiffness * stiffness;
  const c = 2 * damping * stiffness;

  let x = from;
  let v = velocity;
  let last = performance.now();
  let frame = 0;
  let finish: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });

  if (typeof window !== "undefined" && reducedMotion()) {
    onFrame(to, 0);
    finish();
    return { cancel: () => {}, done };
  }

  const step = (now: number) => {
    // Fixed sub-steps keep the integration stable when a frame is late.
    let dt = Math.min(0.064, (now - last) / 1000);
    last = now;
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240);
      const a = -k * (x - to) - c * v;
      v += a * h;
      x += v * h;
      dt -= h;
    }
    if (Math.abs(x - to) < 0.0005 && Math.abs(v) < 0.005) {
      onFrame(to, 0);
      finish();
      return;
    }
    onFrame(x, v);
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);

  return {
    cancel: () => {
      cancelAnimationFrame(frame);
      finish();
    },
    done,
  };
}

/** Where a flick would come to rest (Apple's projection, `d` ≈ scroll deceleration). */
export const project = (velocity: number, d = 0.998) => ((velocity / 1000) * d) / (1 - d);

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Velocity from the last few pointer samples, in px/s. */
export class VelocityTracker {
  private samples: Array<{ y: number; t: number }> = [];

  add(y: number, t = performance.now()) {
    this.samples.push({ y, t });
    while (this.samples.length > 0 && t - (this.samples[0]?.t ?? t) > 100) this.samples.shift();
  }

  velocity(): number {
    const first = this.samples[0];
    const last = this.samples.at(-1);
    if (!first || !last || last.t === first.t) return 0;
    return ((last.y - first.y) / (last.t - first.t)) * 1000;
  }

  reset() {
    this.samples = [];
  }
}
