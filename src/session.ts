export const MIN_BPM = 40;
export const MAX_BPM = 240;
export const INITIAL_BPM = 120;
export const BARS_PER_LOOP = 4;
export const BEATS_PER_BAR = 4;
export const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const ROOT_SEMITONES: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11,
};
const SHARP_KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FLAT_SIGNATURES = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb']);
const MAJOR_DEGREES: Record<number, string> = { 0: 'I', 2: 'II', 4: 'III', 5: 'IV', 7: 'V', 9: 'VI', 11: 'VII' };
const PROGRESSION = [
  { semitones: 0, suffix: 'maj7' },
  { semitones: 9, suffix: 'm7' },
  { semitones: 2, suffix: 'm7' },
  { semitones: 7, suffix: '7' },
];

export type Position = {
  bar: number;
  beat: number;
};

export type TrackMix = {
  volume: number;
  mute: boolean;
  solo: boolean;
};

export type TakeName = {
  id: string;
  name: string;
};

export type AccompanimentEvent = {
  start: number;
  duration: number;
  frequencies: number[];
};

export function clipAccompaniment(events: AccompanimentEvent[], start: number, end: number): AccompanimentEvent[] {
  return events.flatMap((event) => {
    const from = Math.max(start, event.start);
    const to = Math.min(end, event.start + event.duration);
    return to > from ? [{ start: from - start, duration: to - from, frequencies: event.frequencies }] : [];
  });
}

export function getProgression(key: string): Array<{ chord: string; degree: string }> {
  const tonic = ROOT_SEMITONES[key] ?? 0;
  const spellings = FLAT_SIGNATURES.has(key) ? FLAT_KEYS : SHARP_KEYS;
  return PROGRESSION.map(({ semitones, suffix }) => {
    const root = spellings[(tonic + semitones) % 12];
    const degree = MAJOR_DEGREES[semitones] ?? '?';
    const quality = suffix === 'm7' ? degree.toLowerCase() : degree;
    return {
      chord: `${root}${suffix}`,
      degree: `${quality}${suffix === 'maj7' ? 'maj7' : suffix === '7' ? '7' : suffix === 'm7' ? '7' : ''}`,
    };
  });
}

export function isTrackAudible(trackId: string, tracks: Record<string, TrackMix>): boolean {
  const track = tracks[trackId];
  if (!track || track.mute) return false;
  const hasSolo = Object.values(tracks).some(({ solo }) => solo);
  return !hasSolo || track.solo;
}

export function trackGain(trackId: string, tracks: Record<string, TrackMix>): number {
  const track = tracks[trackId];
  return track && isTrackAudible(trackId, tracks) ? Math.max(0, Math.min(1, track.volume)) : 0;
}

export function playbackPathGain(trackId: string, parentId: string, tracks: Record<string, TrackMix>): number {
  const track = tracks[trackId];
  const parent = tracks[parentId];
  if (!track || !parent || track.mute || parent.mute) return 0;
  const hasSolo = Object.values(tracks).some(({ solo }) => solo);
  if (hasSolo && !track.solo && !parent.solo) return 0;
  return Math.max(0, Math.min(1, track.volume)) * Math.max(0, Math.min(1, parent.volume));
}

export function beatDurationSeconds(bpm: number): number {
  return 60 / Math.max(MIN_BPM, Math.min(MAX_BPM, bpm));
}

export function rebaseBeatTime(previousBeatTime: number | null, bpm: number, now: number): number {
  return previousBeatTime === null
    ? now + 0.05
    : Math.max(now + 0.005, previousBeatTime + beatDurationSeconds(bpm));
}

export function rebaseTransportTimes(
  lastScheduledAt: number | null,
  lastDisplayAt: number | null,
  hasPendingDisplayBeat: boolean,
  bpm: number,
  now: number,
): { scheduledAt: number; displayAt: number } {
  return {
    scheduledAt: rebaseBeatTime(lastScheduledAt, bpm, now),
    displayAt: hasPendingDisplayBeat && lastScheduledAt !== null
      ? lastScheduledAt
      : rebaseBeatTime(lastDisplayAt, bpm, now),
  };
}

export function positionAtBeat(beatIndex: number): Position {
  const beatsPerLoop = BARS_PER_LOOP * BEATS_PER_BAR;
  const beat = Math.max(0, Math.floor(beatIndex)) % beatsPerLoop;
  return { bar: Math.floor(beat / BEATS_PER_BAR) + 1, beat: beat % BEATS_PER_BAR + 1 };
}

export function chordFrequencies(chord: string): number[] {
  const match = /^([A-G](?:#|b)?)(maj7|m7|7)$/.exec(chord);
  if (!match) return [];
  const root = ROOT_SEMITONES[match[1]];
  if (root === undefined) return [];
  const intervals = match[2] === 'maj7' ? [0, 4, 7, 11] : match[2] === 'm7' ? [0, 3, 7, 10] : [0, 4, 7, 10];
  return intervals.map((interval) => 440 * 2 ** ((48 + root + interval - 69) / 12));
}

export function volumeToDb(volume: number): number {
  return volume <= 0 ? Number.NEGATIVE_INFINITY : Math.round(20 * Math.log10(Math.min(volume, 1)));
}

export function amplitudeToDb(amplitude: number): number {
  return amplitude <= 0 ? -60 : Math.max(-60, Math.min(0, Math.round(20 * Math.log10(amplitude))));
}

export function takeName(number: number): string {
  return `Take ${number}`;
}

export function renameTake<T extends TakeName>(takes: T[], id: string, name: string): T[] {
  const trimmed = name.trim();
  if (!trimmed) return takes;
  return takes.map((take) => take.id === id ? { ...take, name: trimmed } : take);
}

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
