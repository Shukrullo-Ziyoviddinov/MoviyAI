/** A finger drag owns one neighboring clip until release; it never skips clips. */
export function createShortsDrag() {
  let session: { x: number; y: number; height: number; previous: boolean; next: boolean; axis: 'pending' | 'vertical' | 'horizontal'; delta: number } | null = null;
  let lockedUntil = 0;
  return {
    begin(x: number, y: number, height: number, previous: boolean, next: boolean, now: number) {
      if (session || now < lockedUntil || height <= 0) return false;
      session = { x, y, height, previous, next, axis: 'pending', delta: 0 }; return true;
    },
    move(x: number, y: number) {
      if (!session) return { offset: 0, dragging: false };
      const dx = x - session.x, dy = y - session.y;
      if (session.axis === 'pending' && Math.hypot(dx, dy) > 6) session.axis = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal';
      if (session.axis !== 'vertical') return { offset: 0, dragging: false };
      session.delta = Math.max(-session.height, Math.min(session.height, dy));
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
      return { direction: !cancel && available && Math.abs(current.delta) >= threshold ? direction as -1 | 1 : 0, dragged: true };
    },
  };
}
