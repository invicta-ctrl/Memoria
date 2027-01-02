const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** Prepare titles once; then each keystroke finds the notes whose title holds every word, best first. */
export function titleSearch(titles: readonly string[]) {
  const prepared = titles.map(plain);
  return (query: string, limit = 8): number[] => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const whole = words.join(' ');
    const hits: [number, number][] = [];
    prepared.forEach((t, i) => {
      if (!words.every((w) => t.includes(w))) return;
      const rank = t === whole ? 0 : t.startsWith(whole) ? 1 : (' ' + t).includes(' ' + words[0]) ? 2 : 3;
      hits.push([i, rank * 100_000 + t.length]);
    });
    return hits.sort((x, y) => x[1] - y[1] || x[0] - y[0]).slice(0, limit).map((h) => h[0]);
  };
}
