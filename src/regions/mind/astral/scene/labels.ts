export interface LabelSpec { key: string; text: string; sub?: string; color: string; kind: 'group' | 'note' | 'mark' | 'subject'; onClick?: () => void }
export interface Placed extends LabelSpec { x: number; y: number; opacity: number; strong: boolean; left?: boolean }

interface Box { x0: number; y0: number; x1: number; y1: number }
const GAP = 4;
/** Subjects shown at once: a few quiet names, not a cloud of words. */
const MOST_SUBJECTS = 8;

/** Plain DOM names floating over the canvas. Earlier entries win; a name that would touch one is left out. */
export function makeLabelLayer(root: HTMLElement) {
  const pool = new Map<string, { el: HTMLElement; width: number; strong: boolean; says: string; room: number }>();
  return {
    /** minX..maxX is the room left between the panels; a name is never cut off by one. */
    draw(labels: Placed[], minX: number, maxX: number) {
      const taken: Box[] = [];
      const seen = new Set<string>();
      let subjects = 0;
      // two names that read the same tell nothing apart, and only one of them is written
      const said = new Set<string>();
      for (const label of labels) {
        if (label.kind === 'subject' && subjects === MOST_SUBJECTS) continue;
        const words = label.kind === 'note' || label.kind === 'subject' ? label.text.toLowerCase().replace(/\s+/g, ' ').trim() : '';
        if (words && said.has(words)) continue;
        // new records can give a group another name, count or colour, and its place in the list to another group
        const says = `${label.text}\0${label.sub ?? ''}\0${label.color}`;
        let item = pool.get(label.key);
        if (item && item.says !== says) {
          item.el.remove();
          item = undefined;
        }
        if (!item) {
          const el = document.createElement(label.onClick ? 'button' : 'span');
          el.className = `label label-${label.kind}`;
          // sidebar and search are the keyboard way in
          if (el instanceof HTMLButtonElement) el.tabIndex = -1;
          el.style.setProperty('--c', label.color);
          el.textContent = label.text;
          if (label.sub) el.appendChild(document.createElement('small')).textContent = label.sub;
          if (label.onClick) el.addEventListener('click', label.onClick);
          root.appendChild(el);
          pool.set(label.key, (item = { el, width: 0, strong: !label.strong, says, room: 0 }));
        }
        if (item.strong !== label.strong) {
          item.strong = label.strong;
          item.el.classList.toggle('strong', label.strong);
          item.el.style.display = '';
          item.width = item.el.offsetWidth;
        }
        // beside a row there is only so much room: a long name is cut short rather than left out
        const room = label.left && label.kind === 'group' ? Math.max(40, Math.floor(label.x - 9 - minX)) : 0;
        if (room !== item.room) {
          item.room = room;
          item.el.classList.toggle('beside', room > 0);
          item.el.style.maxWidth = room ? `${room}px` : '';
          item.el.style.display = '';
          item.width = item.el.offsetWidth;
        }
        const tall = room ? 6 : 10;
        // a name to the left ends at its spot; a centred one sits over it
        const x0 = label.left ? label.x - 9 - item.width : label.kind === 'note' ? label.x + 9 : label.x - item.width / 2;
        const box = { x0, y0: label.y - tall, x1: x0 + item.width, y1: label.y + tall };
        if (box.x0 < minX - 6 || box.x1 > maxX + 6) continue;
        if (taken.some((t) => box.x0 < t.x1 + GAP && box.x1 > t.x0 - GAP && box.y0 < t.y1 + GAP && box.y1 > t.y0 - GAP)) continue;
        taken.push(box);
        if (label.kind === 'subject') subjects++;
        if (words) said.add(words);
        seen.add(label.key);
        item.el.style.display = '';
        item.el.style.transform = `translate(${Math.round(box.x0)}px, ${Math.round(label.y - 10)}px)`;
        item.el.style.opacity = label.opacity.toFixed(2);
      }
      for (const [key, item] of pool) if (!seen.has(key)) item.el.style.display = 'none';
    },
    clear() {
      root.textContent = '';
      pool.clear();
    },
  };
}
