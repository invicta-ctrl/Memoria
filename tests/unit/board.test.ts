// The board's one rule: the link is the box, and nothing pressable is inside anything else pressable.
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Board } from '../../src/components/Board';

// vitest.config.ts has no JSX setting, so a .tsx under test expects React in scope.
vi.stubGlobal('React', React);
const h = React.createElement;

describe('Board', () => {
  it('is one link named by its title, with its actions beside it', () => {
    const html = renderToStaticMarkup(h(Board, { href: '#/pulse', title: 'Pulse', area: 'pulse', status: 'Low sleep', state: 'attention', actions: h('button', null, 'Mark done: Sleep') }, '5.5 h'));
    expect(html).toContain('<article class="board" data-area="pulse" data-state="attention">');
    expect(html.match(/<a /g)).toHaveLength(1);
    // The link holds the title only, and closes before the body and the actions begin.
    expect(html).toMatch(/<h3 class="board-title"><a class="board-link" href="#\/pulse" aria-describedby="([^"]+) ([^"]+)">Pulse<\/a><\/h3><p class="board-status" id="\1">Low sleep<\/p><div class="board-body" id="\2">5\.5 h<\/div><div class="board-actions"><button>Mark done: Sleep<\/button><\/div>/);
  });

  it('leaves out what it was not given', () => {
    const html = renderToStaticMarkup(h(Board, { href: '#/mind', title: 'Mind', level: 2, mission: true }));
    expect(html).toBe('<article class="board" data-mission=""><h2 class="board-title"><a class="board-link" href="#/mind">Mind</a></h2></article>');
  });
});
