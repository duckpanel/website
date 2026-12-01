import { describe, it, expect } from 'vitest';
import { eachDialogueText } from './dialogue-texts.js';

function stub() {
  const o = { hits: 0, destroy() { o.hits++; } };
  return o;
}

describe('eachDialogueText', () => {
  it('visits the prompt and command of a cmd record', () => {
    const prompt = stub();
    const cmd = stub();
    const items = [{ kind: 'cmd', prompt, cmd }];
    eachDialogueText(items, (t) => t.destroy());
    expect(prompt.hits).toBe(1);
    expect(cmd.hits).toBe(1);
  });

  it('visits the label and every wrapped segment of an out record', () => {
    const pre = stub();
    const a = stub();
    const b = stub();
    const items = [{ kind: 'out', pre, segs: [a, b] }];
    eachDialogueText(items, (t) => t.destroy());
    expect([pre.hits, a.hits, b.hits]).toEqual([1, 1, 1]);
  });

  it('never passes the record itself (the regression that froze the ticker)', () => {
    const record = { kind: 'cmd', prompt: stub(), cmd: stub() };
    const visited = [];
    eachDialogueText([record], (t) => visited.push(t));
    expect(visited).not.toContain(record);
    expect(visited.every((t) => typeof t.destroy === 'function')).toBe(true);
  });

  it('visits every text exactly once across mixed records', () => {
    const texts = [];
    const mk = () => { const s = stub(); texts.push(s); return s; };
    const items = [
      { kind: 'cmd', prompt: mk(), cmd: mk() },
      { kind: 'out', pre: mk(), segs: [mk(), mk()] },
      { kind: 'cmd', prompt: mk(), cmd: mk() }
    ];
    let count = 0;
    eachDialogueText(items, () => count++);
    expect(count).toBe(texts.length);
    expect(texts.every((t) => t.hits === 0)).toBe(true);
  });

  it('tolerates an empty list', () => {
    expect(() => eachDialogueText([], () => {})).not.toThrow();
  });
});
