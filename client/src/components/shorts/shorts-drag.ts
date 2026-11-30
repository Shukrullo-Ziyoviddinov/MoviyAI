/** A finger drag owns one neighboring clip until release; it never skips clips. */
export function createShortsDrag() {
  let session: { x: number; y: number; height: number; previous: boolean; next: boolean; axis: 'pending' | 'vertical' | 'horizontal'; delta: number; samples: { time: number; delta: number }[] } | null = null;
  let lockedUntil = 0;
  return {
    begin(x: number, y: number, height: number, previous: boolean, next: boolean, now: number) {
      if (session || now < lockedUntil || height <= 0) return false;
      session = { x, y, height, previous, next, axis: 'pending', delta: 0, samples: [{ time: now, delta: 0 }] }; return true;
    },
    move(x: number, y: number, now?: number) {
      if (!session) return { offset: 0, dragging: false };
      const dx = x - session.x, dy = y - session.y;
      if (session.axis === 'pending' && Math.hypot(dx, dy) > 6) session.axis = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal';
      if (session.axis !== 'vertical') return { offset: 0, dragging: false };
      session.delta = Math.max(-session.height, Math.min(session.height, dy));
      if (now != null && now > session.samples.at(-1)!.time) {
        session.samples.push({ time: now, delta: dy });
        while (session.samples.length > 2 && session.samples[1].time < now - 100) session.samples.shift();
      }
      const available = session.delta < 0 ? session.next : session.previous;
      return { offset: available ? session.delta : session.delta * 0.18, dragging: true };
    },
    end(now: number, cancel = false) {
      const current = session; session = null;
      if (!current || current.axis !== 'vertical') return { direction: 0 as -1 | 0 | 1, dragged: false };
      lockedUntil = now + 350;
      const threshold = Math.max(56, Math.min(140, current.height * 0.2));
      const direction = current.delta < 0 ? 1 : -1;
      const available = direction === 1 ? current.next : current.previous;
      const first = current.samples[0], last = current.samples.at(-1)!;
      const velocity = last.time > first.time && now - last.time <= 80 ? (last.delta - first.delta) / (last.time - first.time) : 0;
      const flick = Math.abs(current.delta) >= 24 && Math.abs(velocity) >= 0.55 && Math.sign(velocity) === Math.sign(current.delta);
      return { direction: !cancel && available && (Math.abs(current.delta) >= threshold || flick) ? direction as -1 | 1 : 0, dragged: true };
    },
  };
}
