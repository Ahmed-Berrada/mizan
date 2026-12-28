import { checkNumber, parseNumber } from '../number';

describe('parseNumber', () => {
  it('accepts a comma or a dot', () => {
    expect(parseNumber('12,5')).toBe(12.5);
    expect(parseNumber(' 12.5 ')).toBe(12.5);
    expect(parseNumber('12,')).toBe(12);
    expect(parseNumber(',5')).toBe(0.5);
  });

  it('refuses anything else', () => {
    for (const t of ['', 'abc', '1,2,3', '1e3', '12g', 'Infinity', '0x10']) expect(parseNumber(t)).toBeNull();
  });
});

describe('checkNumber', () => {
  it('gives the reason a value is refused', () => {
    expect(checkNumber('', {}).error).toBe('Required');
    expect(checkNumber('', { optional: true })).toEqual({ value: null, error: null });
    expect(checkNumber('abc', {}).error).toBe('Enter a number');
    expect(checkNumber('1999,5', { integer: true }).error).toBe('Whole number only');
    expect(checkNumber('600', { min: 0, max: 500 }).error).toBe('Must be between 0 and 500');
    expect(checkNumber('0', { positive: true }).error).toBe('Must be more than 0');
    expect(checkNumber('-1', { min: 0 }).error).toBe('Must be at least 0');
  });

  it('returns the value when it fits', () => {
    expect(checkNumber('12,5', { positive: true, max: 5000 })).toEqual({ value: 12.5, error: null });
  });
});
