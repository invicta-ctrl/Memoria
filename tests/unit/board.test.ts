// The shared pieces' one rule: the link is the box or row, and nothing pressable is inside anything else pressable.
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Board } from '../../src/components/Board';
import { GroupedRow } from '../../src/components/GroupedList';
import { Meter } from '../../src/components/Meter';
import { Switch } from '../../src/components/Switch';
import { buttonVariants } from '../../src/components/ui/button';
import { segmentClass } from '../../src/components/ui/segment';

// vitest.config.ts has no JSX setting, so a .tsx under test expects React in scope.
vi.stubGlobal('React', React);
const h = React.createElement;
// Vitest blanks imported CSS and the app's types leave Node out, so fs is typed by hand here.
const { readFileSync } = await vi.importActual<{ readFileSync(path: string, encoding: 'utf8'): string }>('node:fs');
const css = readFileSync('src/components/components.css', 'utf8');

describe('Board', () => {
  it('is one link named by its title, with its actions beside it', () => {
    const html = renderToStaticMarkup(h(Board, { href: '#/pulse', title: 'Pulse', area: 'pulse', status: 'Low sleep', state: 'attention', actions: h('button', null, 'Mark done: Sleep') }, '5.5 h'));
    expect(html).toContain('<article class="board" data-area="pulse" data-state="attention">');
    expect(html.match(/<a /g)).toHaveLength(1);
    // The link holds the title only, and closes before the body and the actions begin.
    expect(html).toMatch(/<h3 class="board-title"><a class="board-link" href="#\/pulse" aria-describedby="([^"]+)">Pulse<\/a><\/h3><p class="board-status" id="\1">Low sleep<\/p><div class="board-body" id="[^"]+">5\.5 h<\/div><div class="board-actions"><button>Mark done: Sleep<\/button><\/div>/);
  });

  it('is described by its body only when it has no status', () => {
    const html = renderToStaticMarkup(h(Board, { href: '#/mind', title: 'Mind' }, '12 nodes'));
    expect(html).toMatch(/aria-describedby="([^"]+)">Mind<\/a><\/h3><div class="board-body" id="\1">12 nodes<\/div>/);
  });

  it('leaves out what it was not given', () => {
    const html = renderToStaticMarkup(h(Board, { href: '#/mind', title: 'Mind', level: 2, mission: true }));
    expect(html).toBe('<article class="board" data-mission=""><h2 class="board-title"><a class="board-link" href="#/mind">Mind</a></h2></article>');
  });
});

describe('Meter ring', () => {
  it('keeps the bar\'s meter and text, and stops at full', () => {
    const html = renderToStaticMarkup(h(Meter, { label: 'Done today', value: 12, max: 10, ring: true }));
    expect(html).toContain('role="meter" aria-label="Done today" aria-valuemin="0" aria-valuemax="10" aria-valuenow="10" aria-valuetext="12 of 10" style="--meter-share:100%"');
    expect(html.replace(/<[^>]+>/g, '')).toBe('12 of 10Done today');
  });
});

describe('Meter numbers', () => {
  it('reads in thousands, and keeps the value a number', () => {
    const html = renderToStaticMarkup(h(Meter, { label: 'Calories', value: 1750, max: 2000, unit: 'kcal' }));
    expect(html).toContain('aria-valuemax="2000" aria-valuenow="1750" aria-valuetext="1,750 of 2,000 kcal"');
    expect(html).toContain('transform:scaleX(0.875)');
  });
});

describe('GroupedRow action', () => {
  it('sits beside the link, and a row without one is unchanged', () => {
    const html = renderToStaticMarkup(h(GroupedRow, { title: 'Sleep', href: '#/pulse', action: h('button', null, 'Log: Sleep') }));
    expect(html).toMatch(/^<li class="row-item row-split"><a class="row row-press" href="#\/pulse">(?:(?!<button).)*<\/a><span class="row-action"><button>Log: Sleep<\/button><\/span><\/li>$/);
    expect(renderToStaticMarkup(h(GroupedRow, { title: 'Sleep' }))).toBe('<li class="row-item"><div class="row"><span class="row-text"><span class="row-title">Sleep</span></span></div></li>');
  });
});

describe('Switch row', () => {
  it('is covered by the one label of its one switch', () => {
    const html = renderToStaticMarkup(h(Switch, { label: 'Read', description: 'Agents may read.', checked: false, onCheckedChange: () => {} }));
    const id = /<label class="row-title" for="([^"]+)">Read<\/label>/.exec(html)?.[1];
    expect(html.match(/<label/g)).toHaveLength(1);
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain(`aria-describedby="${id}-description"`);
    expect(css).toContain('.switch-row label::after { content: ""; position: absolute; inset: 0; }');
    expect(css).toContain('.switch-row .switch { position: relative; z-index: 1; }');
  });
});

describe('Press feedback', () => {
  it('uses the press tokens, which theme.css stills under reduced motion', () => {
    for (const classes of [buttonVariants(), segmentClass]) expect(classes).toContain('active:not-disabled:scale-(--press-scale) active:not-disabled:duration-(--dur-press)');
    expect(css).toContain('.row-press:active:not(:disabled) { background: var(--fill-strong); scale: var(--press-scale); transition-duration: var(--dur-press); }');
  });
});
