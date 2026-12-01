import { describe, it, expect } from 'vitest';
import { recordScore, readBest, writeBest, BEST_KEY } from './best-score.js';

function memStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    dump: () => m
  };
}

describe('recordScore', () => {
  it('reports a new best when the score beats it', () => {
    expect(recordScore(0, 12)).toEqual({ best: 12, isNewBest: true });
  });

  it('keeps the old best when the score is lower', () => {
    expect(recordScore(50, 12)).toEqual({ best: 50, isNewBest: false });
  });

  it('does not treat a tie as a new best', () => {
    expect(recordScore(12, 12)).toEqual({ best: 12, isNewBest: false });
  });
});

describe('best score storage', () => {
  it('round-trips a score', () => {
    const s = memStore();
    writeBest(31, s);
    expect(readBest(s)).toBe(31);
  });

  it('returns 0 when nothing is stored', () => {
    expect(readBest(memStore())).toBe(0);
  });

  it('survives storage that throws (private mode)', () => {
    const hostile = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); }
    };
    expect(readBest(hostile)).toBe(0);
    expect(() => writeBest(9, hostile)).not.toThrow();
  });

  it('ignores junk values', () => {
    const s = memStore();
    s.setItem(BEST_KEY, 'not-a-number');
    expect(readBest(s)).toBe(0);
  });
});
