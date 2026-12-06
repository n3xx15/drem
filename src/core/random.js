export function shuffle(items, rng = Math.random) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pick = (items, rng = Math.random) => items[Math.floor(rng() * items.length)];

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
