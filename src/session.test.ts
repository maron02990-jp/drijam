import { describe, expect, it } from 'vitest';
import { advancePosition, amplitudeToDb, beatDurationSeconds, changeBpm, chordFrequencies, clipAccompaniment, getProgression, INITIAL_BPM, isTrackAudible, MAX_BPM, MIN_BPM, playbackPathGain, positionAtBeat, rebaseBeatTime, rebaseTransportTimes, renameTake, takeName, togglePlaying, trackGain, volumeToDb, type TrackMix } from './session';

describe('practice session state', () => {
  it('clips accompaniment to the recording, preserving mid-beat offsets and silence', () => {
    const events = [
      { start: 5, duration: 2, frequencies: [100] },
      { start: 7, duration: 1, frequencies: [200] },
      { start: 11, duration: 2, frequencies: [300] },
      { start: 15, duration: 1, frequencies: [400] },
    ];
    expect(clipAccompaniment(events, 6, 12)).toEqual([
      { start: 0, duration: 1, frequencies: [100] },
      { start: 1, duration: 1, frequencies: [200] },
      { start: 5, duration: 1, frequencies: [300] },
    ]);
    expect(clipAccompaniment(events, 20, 21)).toEqual([]);
  });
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
    expect(beatDurationSeconds(120)).toBe(0.5);
    expect(positionAtBeat(15)).toEqual({ bar: 4, beat: 4 });
    expect(positionAtBeat(16)).toEqual({ bar: 1, beat: 1 });
    expect(rebaseBeatTime(null, 120, 10)).toBe(10.05);
    expect(rebaseBeatTime(10, 240, 10.1)).toBe(10.25);
    expect(rebaseBeatTime(10, 40, 10.1)).toBe(11.5);
    expect(rebaseTransportTimes(10.1, 10, true, 120, 10.05)).toEqual({ scheduledAt: 10.6, displayAt: 10.1 });
  });

  it('transposes chord names and Roman numeral degrees with the selected key', () => {
    expect(getProgression('C')).toEqual([
      { chord: 'Cmaj7', degree: 'Imaj7' },
      { chord: 'Am7', degree: 'vi7' },
      { chord: 'Dm7', degree: 'ii7' },
      { chord: 'G7', degree: 'V7' },
    ]);
    expect(getProgression('D').map(({ chord }) => chord)).toEqual(['Dmaj7', 'Bm7', 'Em7', 'A7']);
    expect(getProgression('Eb').map(({ chord }) => chord)).toEqual(['Ebmaj7', 'Cm7', 'Fm7', 'Bb7']);
  });

  it('resolves mixer mute, solo, and volume levels', () => {
    const tracks: Record<string, TrackMix> = {
      bgm: { volume: 0.5, mute: false, solo: true },
      yourplay: { volume: 1, mute: false, solo: false },
    };
    expect(isTrackAudible('bgm', tracks)).toBe(true);
    expect(isTrackAudible('yourplay', tracks)).toBe(false);
    expect(isTrackAudible('bgm', { ...tracks, bgm: { ...tracks.bgm, mute: true } })).toBe(false);
    expect(volumeToDb(1)).toBe(0);
    expect(volumeToDb(0.5)).toBe(-6);
    expect(volumeToDb(0)).toBe(Number.NEGATIVE_INFINITY);
    expect(amplitudeToDb(0)).toBe(-60);
    expect(amplitudeToDb(1)).toBe(0);
    expect(trackGain('bgm', tracks)).toBe(0.5);
    expect(trackGain('yourplay', tracks)).toBe(0);
    expect(playbackPathGain('take:a', 'yourplay', {
      ...tracks,
      yourplay: { ...tracks.yourplay, volume: 0.8 },
      'take:a': { volume: 0.5, mute: false, solo: true },
    })).toBe(0.4);
    expect(playbackPathGain('take:a', 'yourplay', {
      ...tracks,
      yourplay: { ...tracks.yourplay, mute: true },
      'take:a': { volume: 0.5, mute: false, solo: true },
    })).toBe(0);
    expect(playbackPathGain('take:a', 'yourplay', tracks)).toBe(0);
  });

  it('converts supported seventh chords into four note frequencies', () => {
    chordFrequencies('Cmaj7').forEach((frequency, index) => {
      expect(frequency).toBeCloseTo([130.81, 164.81, 196, 246.94][index], 1);
    });
    expect(chordFrequencies('Am7')).toHaveLength(4);
    expect(chordFrequencies('G7')).toHaveLength(4);
    expect(chordFrequencies('not-a-chord')).toEqual([]);
  });

  it('numbers takes and renames a take without accepting a blank name', () => {
    const takes = [{ id: 'a', name: takeName(1) }, { id: 'b', name: takeName(2) }];
    expect(takeName(3)).toBe('Take 3');
    expect(renameTake(takes, 'b', '  Intro take  ')).toEqual([takes[0], { id: 'b', name: 'Intro take' }]);
    expect(renameTake(takes, 'b', '   ')).toEqual(takes);
  });
});
