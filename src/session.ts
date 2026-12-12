export const MIN_BPM = 40;
export const MAX_BPM = 240;
export const INITIAL_BPM = 120;

export function changeBpm(bpm: number, amount: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, bpm + amount));
}

export function togglePlaying(isPlaying: boolean): boolean {
  return !isPlaying;
}
