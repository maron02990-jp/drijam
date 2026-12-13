export const MIN_BPM = 40;
export const MAX_BPM = 240;
export const INITIAL_BPM = 120;
export const BARS_PER_LOOP = 4;
export const BEATS_PER_BAR = 4;

export type Position = {
  bar: number;
  beat: number;
};

export function changeBpm(bpm: number, amount: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, bpm + amount));
}

export function togglePlaying(isPlaying: boolean): boolean {
  return !isPlaying;
}

export function advancePosition(position: Position): Position {
  if (position.beat < BEATS_PER_BAR) {
    return { ...position, beat: position.beat + 1 };
  }

  return {
    bar: position.bar === BARS_PER_LOOP ? 1 : position.bar + 1,
    beat: 1,
  };
}
