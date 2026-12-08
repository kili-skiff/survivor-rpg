import { describe, expect, it } from 'vitest';
import { toRoman } from './roman';

describe('toRoman', () => {
  it('writes ring numbers as Roman numerals', () => {
    expect([1, 2, 3, 4, 5, 9, 10, 14, 19, 40, 90, 2024].map(toRoman)).toEqual([
      'I',
      'II',
      'III',
      'IV',
      'V',
      'IX',
      'X',
      'XIV',
      'XIX',
      'XL',
      'XC',
      'MMXXIV',
    ]);
  });

  it('keeps numbers below 1 as digits', () => {
    expect(toRoman(0)).toBe('0');
  });
});
