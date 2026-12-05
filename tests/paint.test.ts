import { describe, expect, it } from 'vitest';
import { pathToD } from '../src/engine/paint';

describe('pathToD', () => {
  it('serialises all command types, rounded to 0.001', () => {
    expect(pathToD([
      { type: 'M', x: 1, y: 2.12345 }, { type: 'L', x: 3, y: 4 },
      { type: 'Q', x1: 1, y1: 1, x: 2, y: 2 },
      { type: 'C', x1: 1, y1: 2, x2: 3, y2: 4, x: 5, y: 6 }, { type: 'Z' },
    ])).toBe('M1 2.123L3 4Q1 1 2 2C1 2 3 4 5 6Z');
  });
  it('is empty for no commands', () => expect(pathToD([])).toBe(''));
});
