import { describe, it, expect } from 'vitest';
import { detectControls, controlsFor, shouldShowHowTo } from './controls.js';

describe('detectControls', () => {
  it('picks touch for a phone: touch points and a coarse pointer', () => {
    expect(detectControls({ touchPoints: 5, coarsePointer: true })).toBe('touch');
  });

  it('picks keyboard for a desktop: no touch, fine pointer', () => {
    expect(detectControls({ touchPoints: 0, coarsePointer: false })).toBe('keyboard');
  });

  it('picks keyboard for a touchscreen laptop: touch points but a fine pointer', () => {
    expect(detectControls({ touchPoints: 10, coarsePointer: false })).toBe('keyboard');
  });

  it('picks touch when the pointer is coarse even if touch points are unreported', () => {
    expect(detectControls({ touchPoints: 0, coarsePointer: true })).toBe('touch');
  });
});

describe('controlsFor', () => {
  it('lists keyboard controls on desktop', () => {
    const rows = controlsFor('keyboard');
    expect(rows.map((r) => r.keys)).toEqual(['space', 'hold space', '↓', 'land on a hawk']);
    expect(rows.map((r) => r.action)).toEqual(['jump', 'long jump', 'dive under hawks', '+1 health, up to 3']);
  });

  it('lists touch controls on a phone', () => {
    const rows = controlsFor('touch');
    expect(rows.map((r) => r.keys)).toEqual(['tap', 'hold', 'hold the right side', 'land on a hawk']);
    expect(rows.map((r) => r.action)).toEqual(['jump', 'long jump', 'dive under hawks', '+1 health, up to 3']);
  });

  it('never returns an empty list', () => {
    expect(controlsFor('keyboard').length).toBeGreaterThan(0);
    expect(controlsFor('touch').length).toBeGreaterThan(0);
  });
});

describe('shouldShowHowTo', () => {
  it('shows when the player has not opted out', () => {
    expect(shouldShowHowTo({ hidden: false, joined: true })).toBe(true);
  });

  it('stays away once they ticked "don\'t show again"', () => {
    expect(shouldShowHowTo({ hidden: true, joined: true })).toBe(false);
  });

  it('never shows before the game is playable', () => {
    expect(shouldShowHowTo({ hidden: false, joined: false })).toBe(false);
  });

  it('shows on every load until the player opts out', () => {
    // a refresh is a new load: it must come back
    expect(shouldShowHowTo({ hidden: false, joined: true })).toBe(true);
    expect(shouldShowHowTo({ hidden: true, joined: true })).toBe(false);
  });
});
