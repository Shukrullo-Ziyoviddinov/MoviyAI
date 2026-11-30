/** One wheel gesture or swipe advances one clip; inertia cannot skip clips. */
export function createShortsGesture(move: (direction: -1 | 1) => void = () => {}) {
  let lastWheel = -Infinity, amount = 0, used = false, lockedUntil = 0;
  function step(direction: -1 | 1, now: number) { if (now < lockedUntil) return; lockedUntil = now + 480; move(direction); }
  return {
    setMove(next: typeof move) { move = next; },
    press(direction: -1 | 1, now: number) { lockedUntil = now + 480; move(direction); },
    step,
    wheel(delta: number, now: number) {
      if (now - lastWheel > 220) { amount = 0; used = false; }
      lastWheel = now;
      if (used || now < lockedUntil) return;
      amount += delta;
      if (Math.abs(amount) >= 32) { used = true; step(amount > 0 ? 1 : -1, now); }
    },
    swipe(dx: number, dy: number, now: number) { if (Math.abs(dy) >= 45 && Math.abs(dy) > Math.abs(dx) * 1.2) step(dy < 0 ? 1 : -1, now); },
  };
}
