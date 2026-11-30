import { describe, expect, it } from 'vitest';
import { FIVB_RULES } from './profiles';
import { isMatchOver, isSetOver, isTieBreak, setTarget, standingPoints } from './rules';

describe('règles de set et de match', () => {
  it('un set se gagne à 25 avec deux points d’écart', () => {
    expect(isSetOver(25, 23, 1, FIVB_RULES)).toBe(true);
    expect(isSetOver(25, 24, 1, FIVB_RULES)).toBe(false);
    expect(isSetOver(24, 22, 1, FIVB_RULES)).toBe(false);
    expect(isSetOver(31, 29, 2, FIVB_RULES)).toBe(true);
  });

  it('le cinquième set est un tie-break à 15', () => {
    expect(isTieBreak(5, FIVB_RULES)).toBe(true);
    expect(isTieBreak(4, FIVB_RULES)).toBe(false);
    expect(setTarget(5, FIVB_RULES)).toBe(15);
    expect(isSetOver(15, 13, 5, FIVB_RULES)).toBe(true);
    expect(isSetOver(15, 14, 5, FIVB_RULES)).toBe(false);
    expect(isSetOver(15, 13, 4, FIVB_RULES)).toBe(false);
  });

  it('le match se termine à trois sets gagnants', () => {
    expect(isMatchOver(3, 1, FIVB_RULES)).toBe(true);
    expect(isMatchOver(2, 2, FIVB_RULES)).toBe(false);
  });

  it('attribue les points du championnat de France', () => {
    expect(standingPoints(3, 0)).toBe(3);
    expect(standingPoints(3, 1)).toBe(3);
    expect(standingPoints(3, 2)).toBe(2);
    expect(standingPoints(2, 3)).toBe(1);
    expect(standingPoints(1, 3)).toBe(0);
    expect(standingPoints(0, 3)).toBe(0);
  });
});
