import { describe, expect, it } from 'vitest';
import { advancePosition, changeBpm, INITIAL_BPM, MAX_BPM, MIN_BPM, togglePlaying } from './session';

describe('practice session state', () => {
  it('starts at 120 BPM and changes by the requested amount', () => {
    expect(INITIAL_BPM).toBe(120);
    expect(changeBpm(INITIAL_BPM, 1)).toBe(121);
    expect(changeBpm(INITIAL_BPM, -1)).toBe(119);
  });

  it('keeps BPM between 40 and 240', () => {
    expect(changeBpm(MIN_BPM, -1)).toBe(40);
    expect(changeBpm(MAX_BPM, 1)).toBe(240);
    expect(changeBpm(120, -1000)).toBe(40);
    expect(changeBpm(120, 1000)).toBe(240);
  });

  it('toggles between stopped and playing', () => {
    expect(togglePlaying(false)).toBe(true);
    expect(togglePlaying(true)).toBe(false);
  });

  it('advances through beats and measures, then loops to the beginning', () => {
    expect(advancePosition({ bar: 1, beat: 1 })).toEqual({ bar: 1, beat: 2 });
    expect(advancePosition({ bar: 2, beat: 4 })).toEqual({ bar: 3, beat: 1 });
    expect(advancePosition({ bar: 4, beat: 4 })).toEqual({ bar: 1, beat: 1 });
  });
});
