import { containsPattern } from './dictionary.service';

describe('containsPattern', () => {
  it('matches the text anywhere', () => {
    expect(containsPattern('cat')).toBe('%cat%');
  });

  it('escapes LIKE wildcards so they match literally', () => {
    expect(containsPattern('50%_off')).toBe(String.raw`%50\%\_off%`);
    expect(containsPattern(String.raw`a\b`)).toBe(String.raw`%a\\b%`);
  });
});
