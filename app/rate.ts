// Global per-process safety ceiling. The reverse proxy handles client quotas.
export function limit(cap: number, windowMs: number) {
  let start = 0,
    used = 0;
  return (now = Date.now()) => {
    if (now - start >= windowMs || now < start) {
      start = now;
      used = 0;
    }
    return ++used <= cap;
  };
}
