import { useCallback, useEffect, useRef, useState } from 'react';
import {
  amplitudeToDb, beatDurationSeconds, changeBpm, chordFrequencies, getProgression, INITIAL_BPM, isTrackAudible, KEYS,
  MAX_BPM, MIN_BPM, playbackPathGain, positionAtBeat, rebaseTransportTimes, renameTake, takeName, togglePlaying, volumeToDb, type Position, type TakeName, type TrackMix,
} from './session';
import { createRecordingSession, readRms, sampleWaveform, type RecordingSession } from './recording';
import { WebAudioEngine } from './audio';
import './App.css';

type ToggleProps = {
  label: string;
  pressed: boolean;
  onClick: () => void;
};

type Take = TakeName & {
  url: string;
  waveform: number[];
  duration: number;
};

const INITIAL_MIX: Record<string, TrackMix> = {
  bgm: { volume: 0.8, mute: false, solo: false },
  yourplay: { volume: 0.8, mute: false, solo: false },
  metronome: { volume: 0.8, mute: false, solo: false },
};

function Toggle({ label, pressed, onClick }: ToggleProps) {
  return <button type="button" className={`mode-toggle${pressed ? ' selected' : ''}`} aria-pressed={pressed} onClick={onClick}>{label}<span>{pressed ? 'ON' : 'OFF'}</span></button>;
}

function Waveform({ peaks, className = '' }: { peaks: number[]; className?: string }) {
  const bars = Array.from({ length: 96 }, (_, index) => {
    const sampleIndex = peaks.length ? Math.min(peaks.length - 1, Math.floor(index / 96 * peaks.length)) : -1;
    return sampleIndex < 0 ? 0 : peaks[sampleIndex];
  });
  return <div className={`waveform ${className}`} aria-label="音声波形">{bars.map((peak, index) => <i key={index} style={{ height: `${Math.max(3, Math.min(100, peak * 100))}%` }} />)}</div>;
}

function MixerControls({
  id, mix, audible, db, onVolume, onToggle,
}: {
  id: string;
  mix: TrackMix;
  audible: boolean;
  db: number;
  onVolume: (volume: number) => void;
  onToggle: (mode: 'mute' | 'solo') => void;
}) {
  const volumeDb = volumeToDb(mix.volume);
  const dbLabel = Number.isFinite(db) ? `${db} dB` : '−∞ dB';
  return (
    <div className="mixer-controls" aria-label={`${id} ミキサー`}>
      <label className="volume-control"><span>VOL</span><input aria-label={`${id} 音量`} type="range" min="0" max="1" step="0.01" value={mix.volume} onChange={(event) => onVolume(Number(event.currentTarget.value))} /><output>{Number.isFinite(volumeDb) ? `${volumeDb} dB` : '−∞ dB'}</output></label>
      <button type="button" className={`mixer-toggle${mix.solo ? ' on' : ''}`} aria-label={`${id} Solo`} aria-pressed={mix.solo} onClick={() => onToggle('solo')}>S</button>
      <button type="button" className={`mixer-toggle${mix.mute ? ' on' : ''}`} aria-label={`${id} Mute`} aria-pressed={mix.mute} onClick={() => onToggle('mute')}>M</button>
      <div className="meter" role="meter" aria-label={`${id} レベル`} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Number.isFinite(db) ? db : -60}><span style={{ width: `${Math.max(0, Math.min(100, (db + 60) / 60 * 100))}%`, opacity: audible ? 1 : 0.25 }} /></div>
      <span className="meter-label">{dbLabel}</span>
    </div>
  );
}

type StudioProps = {
  bpm: number;
  isPlaying: boolean;
  onBpmChange: (amount: number) => void;
  onTogglePlaying: () => void;
};

export function Studio({ bpm, isPlaying, onBpmChange, onTogglePlaying }: StudioProps) {
  const [key, setKey] = useState<string>('C');
  const [loop, setLoop] = useState(true);
  const [countIn, setCountIn] = useState(false);
  const [countInActive, setCountInActive] = useState(false);
  const [countInBeat, setCountInBeat] = useState(1);
  const [metronome, setMetronome] = useState(false);
  const [position, setPosition] = useState<Position>({ bar: 1, beat: 1 });
  const [loopIteration, setLoopIteration] = useState(0);
  const [mix, setMix] = useState(INITIAL_MIX);
  const [takes, setTakes] = useState<Take[]>([]);
  const [recording, setRecording] = useState(false);
  const [recordingStarting, setRecordingStarting] = useState(false);
  const [takeNameDrafts, setTakeNameDrafts] = useState<Record<string, string>>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [inputGain, setInputGain] = useState(1);
  const [inputDb, setInputDb] = useState(-60);
  const [trackLevels, setTrackLevels] = useState<Record<string, number>>({});
  const [livePeaks, setLivePeaks] = useState<number[]>([]);
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);
  const [takeProgress, setTakeProgress] = useState(0);
  const [error, setError] = useState('');
  const recordingRef = useRef<RecordingSession | null>(null);
  const recordingStartingRef = useRef(false);
  const mountedRef = useRef(true);
  const audioEngineRef = useRef<WebAudioEngine | null>(null);
  const playbackTimerRef = useRef<number | null>(null);
  const transportStartingRef = useRef(false);
  const transportResolveRef = useRef<((started: boolean) => void) | null>(null);
  const transportOptionsRef = useRef({ bpm, loop, metronome, key });
  const fullPeaksRef = useRef<number[]>([]);
  const loopPeaksRef = useRef<number[]>([]);
  const recordStartRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const settingsCloseRef = useRef<HTMLButtonElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsWasOpenRef = useRef(false);
  const takesRef = useRef<Take[]>([]);
  const chords = getProgression(key);
  transportOptionsRef.current = { bpm, loop, metronome, key };

  useEffect(() => {
    takesRef.current = takes;
  }, [takes]);

  useEffect(() => () => {
    mountedRef.current = false;
    const session = recordingRef.current;
    if (session) void session.dispose();
    if (playbackTimerRef.current !== null) window.clearInterval(playbackTimerRef.current);
    transportResolveRef.current?.(false);
    const engine = audioEngineRef.current;
    if (engine) void engine.close();
    takesRef.current.forEach((take) => URL.revokeObjectURL(take.url));
  }, []);

  useEffect(() => {
    mountedRef.current = true;
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      if (position.bar !== 1 || position.beat !== 1) setPosition({ bar: 1, beat: 1 });
      setCountInActive(false);
    }
  }, [isPlaying, position.bar, position.beat]);

  useEffect(() => {
    if (!recordingRef.current && !activeTakeId && !isPlaying) return;
    const timer = window.setInterval(() => {
      const session = recordingRef.current;
      if (session) {
        const peak = sampleWaveform(session.analyser);
        const db = amplitudeToDb(readRms(session.analyser));
        fullPeaksRef.current.push(peak);
        loopPeaksRef.current.push(peak);
        if (fullPeaksRef.current.length > 8192) {
          fullPeaksRef.current = fullPeaksRef.current.filter((_, index) => index % 2 === 0);
        }
        if (loopPeaksRef.current.length > 1200) loopPeaksRef.current = loopPeaksRef.current.slice(-1200);
        setLivePeaks([...loopPeaksRef.current]);
        setInputDb(db);
      }
      const engine = audioEngineRef.current;
      if (engine) {
        const levels: Record<string, number> = {};
        Object.keys(mix).forEach((trackId) => {
          const analyser = engine.analyserFor(trackId);
          if (analyser) levels[trackId] = amplitudeToDb(readRms(analyser));
        });
        setTrackLevels(levels);
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [activeTakeId, isPlaying, mix, recording]);

  useEffect(() => {
    if (!recording) return;
    loopPeaksRef.current = [];
    setLivePeaks([]);
  }, [loopIteration, recording]);

  useEffect(() => {
    if (settingsOpen) {
      settingsWasOpenRef.current = true;
      settingsCloseRef.current?.focus();
    } else if (settingsWasOpenRef.current) {
      settingsWasOpenRef.current = false;
      settingsButtonRef.current?.focus();
    }
  }, [settingsOpen]);

  useEffect(() => {
    audioEngineRef.current?.setMixes(mix);
  }, [mix]);

  useEffect(() => {
    recordingRef.current?.setInputGain(inputGain);
  }, [inputGain]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!activeTakeId || !audio) return;
    const timer = window.setInterval(() => {
      setTakeProgress(audio.duration ? audio.currentTime / audio.duration : 0);
    }, 50);
    return () => window.clearInterval(timer);
  }, [activeTakeId]);

  async function beginTransport(): Promise<boolean> {
    if (playbackTimerRef.current !== null) return true;
    if (transportStartingRef.current) return false;
    transportStartingRef.current = true;
    let engine = audioEngineRef.current;
    try {
      if (!engine) {
        engine = new WebAudioEngine();
        audioEngineRef.current = engine;
      }
      engine.ensureTrack('bgm');
      engine.ensureTrack('metronome');
      engine.setMixes(mix);
      await engine.resume();
    } catch (reason) {
      transportStartingRef.current = false;
      throw reason;
    }
    if (!mountedRef.current) {
      transportStartingRef.current = false;
      return false;
    }

    const countInBeats = countIn ? 4 : 0;
    const startAt = engine.context.currentTime + 0.05;
    let scheduledBeat = 0;
    let displayBeat = 0;
    let scheduledAt = startAt;
    let displayAt = startAt;
    let lastScheduledAt: number | null = null;
    let lastDisplayAt: number | null = null;
    let lastBpm = bpm;
    let settled = false;
    setPosition({ bar: 1, beat: 1 });
    setLoopIteration(0);
    setCountInActive(countInBeats > 0);
    onTogglePlaying();

    transportStartingRef.current = false;
    return new Promise((resolve) => {
      const finish = (started: boolean) => {
        if (settled) return;
        settled = true;
        if (transportResolveRef.current === finish) transportResolveRef.current = null;
        resolve(started);
      };
      transportResolveRef.current = finish;
      if (countInBeats === 0) finish(true);
      playbackTimerRef.current = window.setInterval(() => {
        const now = engine!.context.currentTime;
        const options = transportOptionsRef.current;
        const duration = beatDurationSeconds(options.bpm);
        if (options.bpm !== lastBpm) {
          const hasPendingDisplayBeat = scheduledBeat > displayBeat;
          const rebased = rebaseTransportTimes(lastScheduledAt, lastDisplayAt, hasPendingDisplayBeat, options.bpm, now);
          scheduledAt = rebased.scheduledAt;
          displayAt = rebased.displayAt;
          if (lastScheduledAt !== null) {
            engine!.retimeChord('bgm', lastScheduledAt, hasPendingDisplayBeat ? lastScheduledAt + duration : scheduledAt);
          }
          lastBpm = options.bpm;
        }
        while (scheduledAt < now + 0.12) {
          const inCountIn = scheduledBeat < countInBeats;
          const mainBeat = scheduledBeat - countInBeats;
          if (inCountIn) {
            engine!.scheduleClick('metronome', scheduledAt, scheduledBeat === 0);
          } else if (mainBeat >= 0 && (options.loop || mainBeat < 16)) {
            const positionAtEvent = positionAtBeat(mainBeat);
            if (options.metronome) engine!.scheduleClick('metronome', scheduledAt, positionAtEvent.beat === 1);
            const chord = getProgression(options.key)[positionAtEvent.bar - 1]?.chord;
            if (chord) engine!.scheduleChord('bgm', chordFrequencies(chord), scheduledAt, duration);
          }
          lastScheduledAt = scheduledAt;
          scheduledBeat += 1;
          scheduledAt += duration;
        }

        while (displayAt <= now) {
          if (!options.loop && displayBeat >= countInBeats + 16) {
            if (playbackTimerRef.current !== null) window.clearInterval(playbackTimerRef.current);
            playbackTimerRef.current = null;
            engine!.stopTrack('bgm');
            engine!.stopTrack('metronome');
            setCountInActive(false);
            setTrackLevels((current) => ({ ...current, bgm: -60, metronome: -60 }));
            onTogglePlaying();
            finish(true);
            return;
          }
          if (displayBeat < countInBeats) {
            setCountInActive(true);
            setCountInBeat(displayBeat + 1);
          } else {
            const mainBeat = displayBeat - countInBeats;
            setCountInActive(false);
            setPosition(positionAtBeat(mainBeat));
            setLoopIteration(Math.floor(mainBeat / 16));
            finish(true);
          }
          lastDisplayAt = displayAt;
          displayBeat += 1;
          displayAt += beatDurationSeconds(options.bpm);
        }
      }, 20);
    });
  }

  function stopTransport() {
    if (playbackTimerRef.current !== null) window.clearInterval(playbackTimerRef.current);
    playbackTimerRef.current = null;
    audioEngineRef.current?.stopTrack('bgm');
    audioEngineRef.current?.stopTrack('metronome');
    transportResolveRef.current?.(false);
    setCountInActive(false);
    setTrackLevels((current) => ({ ...current, bgm: -60, metronome: -60 }));
    onTogglePlaying();
  }

  function toggleTransport() {
    if (isPlaying) {
      stopTransport();
      return;
    }
    void beginTransport().catch(() => setError('音声エンジンを開始できませんでした。ブラウザーの音声設定を確認してください。'));
  }

  async function openSettings() {
    setSettingsOpen(true);
    try {
      const inputs = await navigator.mediaDevices?.enumerateDevices();
      setDevices(inputs?.filter((device) => device.kind === 'audioinput') ?? []);
    } catch {
      setDevices([]);
    }
  }

  async function startRecording() {
    if (recordingStartingRef.current || recordingRef.current) return;
    recordingStartingRef.current = true;
    setRecordingStarting(true);
    setError('');
    let session: RecordingSession | null = null;
    try {
      session = await createRecordingSession(deviceId, echoCancellation, inputGain);
      if (!mountedRef.current) {
        await session.dispose();
        return;
      }
      if (!isPlaying && !await beginTransport()) {
        await session.dispose();
        return;
      }
      if (!mountedRef.current) {
        await session.dispose();
        return;
      }
      fullPeaksRef.current = [];
      loopPeaksRef.current = [];
      recordStartRef.current = performance.now();
      session.start();
      recordingRef.current = session;
      setInputDb(-60);
      setLivePeaks([]);
      setRecording(true);
    } catch (reason) {
      if (session) await session.dispose();
      if (mountedRef.current) setError(reason instanceof Error ? reason.message : '録音を開始できませんでした。マイクの許可を確認してください。');
    } finally {
      recordingStartingRef.current = false;
      if (mountedRef.current) setRecordingStarting(false);
    }
  }

  async function stopRecording() {
    const session = recordingRef.current;
    if (!session) return;
    recordingRef.current = null;
    setRecording(false);
    try {
      const blob = await session.stop();
      const duration = (performance.now() - recordStartRef.current) / 1000;
      await session.dispose();
      if (!blob.size) return;
      const id = `${Date.now()}-${takesRef.current.length + 1}`;
      const take: Take = {
        id,
        name: takeName(takesRef.current.length + 1),
        url: URL.createObjectURL(blob),
        waveform: [...fullPeaksRef.current],
        duration,
      };
      setTakes((current) => [...current, take]);
      takesRef.current = [...takesRef.current, take];
      setMix((current) => ({ ...current, [`take:${id}`]: { volume: 0.8, mute: false, solo: false } }));
      setLivePeaks([]);
    } catch {
      if (mountedRef.current) setError('録音データを確定できませんでした。');
      await session.dispose();
    }
  }

  function playTake(take: Take) {
    const audio = audioRef.current;
    if (!audio) return;
    if (activeTakeId === take.id) {
      audio.pause();
      audio.currentTime = 0;
      setActiveTakeId(null);
      setTakeProgress(0);
      setTrackLevels((current) => ({ ...current, [`take:${take.id}`]: -60 }));
      return;
    }
    if (activeTakeId) {
      audio.pause();
      audio.currentTime = 0;
    }
    setTakeProgress(0);
    let engine = audioEngineRef.current;
    if (!engine) {
      engine = new WebAudioEngine();
      audioEngineRef.current = engine;
    }
    const trackId = `take:${take.id}`;
    if (!mix[trackId]) {
      setMix((current) => ({ ...current, [trackId]: { volume: 0.8, mute: false, solo: false } }));
    }
    engine.ensureTrack('yourplay');
    engine.ensureTrack(trackId, 'yourplay');
    engine.setMixes({ ...mix, [trackId]: mix[trackId] ?? { volume: 0.8, mute: false, solo: false } });
    engine.connectMediaElement(audio, trackId, 'yourplay');
    audio.src = take.url;
    void engine.resume().then(() => audio.play()).then(() => setActiveTakeId(take.id)).catch((reason: unknown) => {
      if (reason instanceof Error && reason.name === 'AbortError') return;
      setError('この録音を再生できませんでした。');
    });
  }

  function commitTakeName(take: Take) {
    const name = takeNameDrafts[take.id] ?? take.name;
    setTakes((current) => renameTake(current, take.id, name));
    setTakeNameDrafts((current) => {
      const next = { ...current };
      delete next[take.id];
      return next;
    });
  }

  function updateMix(trackId: string, update: Partial<TrackMix>) {
    setMix((current) => ({ ...current, [trackId]: { ...current[trackId], ...update } }));
  }

  function toggleMix(trackId: string, mode: 'mute' | 'solo') {
    const current = mix[trackId] ?? { volume: 0.8, mute: false, solo: false };
    updateMix(trackId, { [mode]: !current[mode] });
  }

  const bgmAudible = isTrackAudible('bgm', mix);
  const yourPlayAudible = isTrackAudible('yourplay', mix);
  const metronomeAudible = isTrackAudible('metronome', mix);
  const bgmDb = trackLevels.bgm ?? Number.NEGATIVE_INFINITY;
  const metronomeDb = trackLevels.metronome ?? Number.NEGATIVE_INFINITY;
  const progression = chords;

  return (
    <div className="studio">
      <header className="topbar">
        <div className="brand"><span className="brand-mark" aria-hidden="true">D</span><div><h1>Drijam</h1><p>GUITAR PRACTICE STUDIO</p></div></div>
        <p className="session-state" role="status"><span className={`status-dot${isPlaying ? ' active' : ''}`} />{countInActive ? `カウントイン ${countInBeat}/4` : isPlaying ? '再生中' : '停止中'}{recording && <span className="recording-label">● 録音中</span>}</p>
      </header>

      <div className="layout">
        <main className="workspace">
          <section className="transport" aria-label="トランスポート">
            <div className="transport-actions">
              <button type="button" className={`play-button${isPlaying ? ' playing' : ''}`} onClick={toggleTransport}><span aria-hidden="true">{isPlaying ? '■' : '▶'}</span> {isPlaying ? '停止' : '再生'}</button>
              <button type="button" className={`record-button${recording ? ' recording' : ''}`} disabled={recordingStarting} onClick={() => recording ? void stopRecording() : void startRecording()}><span aria-hidden="true">●</span> {recording ? '録音停止' : recordingStarting ? '準備中' : '録音'}</button>
            </div>
            <div className="transport-settings">
              <label className="transport-setting key-setting"><span className="label">KEY</span><select aria-label="Key" value={key} onChange={(event) => setKey(event.currentTarget.value)}>{KEYS.map((item) => <option key={item}>{item}</option>)}</select></label>
              <div className="transport-setting bpm-setting"><span className="label">BPM</span><div className="tempo-controls"><button type="button" aria-label="BPMを下げる" disabled={bpm === MIN_BPM} onClick={() => onBpmChange(-1)}>−</button><output aria-live="polite">{bpm}</output><button type="button" aria-label="BPMを上げる" disabled={bpm === MAX_BPM} onClick={() => onBpmChange(1)}>＋</button></div></div>
              <div className="transport-setting"><span className="label">拍子</span><strong>4/4</strong></div>
              <div className="transport-setting"><span className="label">小節数</span><strong>4 <small>小節</small></strong></div>
            </div>
            <div className="transport-modes">
              <Toggle label="ループ" pressed={loop} onClick={() => setLoop((value) => !value)} />
              <Toggle label="カウントイン" pressed={countIn} onClick={() => setCountIn((value) => !value)} />
              <Toggle label="メトロノーム" pressed={metronome} onClick={() => setMetronome((value) => !value)} />
              <MixerControls id="メトロノーム" mix={mix.metronome} audible={metronomeAudible} db={metronomeDb} onVolume={(volume) => updateMix('metronome', { volume })} onToggle={(mode) => toggleMix('metronome', mode)} />
            </div>
          </section>

          <section className="timeline" aria-labelledby="timeline-title">
            <div className="timeline-heading"><div><p className="eyebrow">ARRANGEMENT</p><h2 id="timeline-title">BGM</h2></div><span className="timeline-meta">4 小節 <span aria-hidden="true">·</span> 4/4</span></div>
            <div className="timeline-ruler" aria-label={`再生位置: ${position.bar}小節 ${position.beat}拍`}>
              {progression.map(({ chord }, index) => <div className={`bar-ruler${position.bar === index + 1 ? ' current' : ''}`} key={chord}><span>{String(index + 1).padStart(2, '0')}</span><div>{[1, 2, 3, 4].map((beat) => <i className={position.bar === index + 1 && position.beat === beat ? 'active' : ''} key={beat} />)}</div></div>)}
            </div>
            <div className="track-row" aria-label="BGMトラック">
              <div className="track-channel">
                <div className="channel-heading"><span className="track-icon" aria-hidden="true">♬</span><strong>BGM</strong></div>
                <MixerControls id="BGM" mix={mix.bgm} audible={bgmAudible} db={bgmDb} onVolume={(volume) => updateMix('bgm', { volume })} onToggle={(mode) => toggleMix('bgm', mode)} />
              </div>
              <div className="track-content">
                <div className="chord-track" aria-label="4小節コード進行">
                {progression.map(({ chord, degree }, index) => <div className={`chord-clip${position.bar === index + 1 ? ' current' : ''}`} key={chord} aria-current={position.bar === index + 1 ? 'step' : undefined}><span className="clip-bar">{String(index + 1).padStart(2, '0')}</span><strong>{chord}</strong><span className="degree">{degree}</span><div className="clip-beats">{[1, 2, 3, 4].map((beat) => <i className={position.bar === index + 1 && position.beat === beat ? 'active' : ''} key={beat} />)}</div></div>)}
                </div>
                <span className="source-note">Web Audio · コード伴奏</span>
              </div>
            </div>
            <div className="timeline-playhead" aria-hidden="true"><span style={{ left: `${((position.bar - 1) * 4 + position.beat - 1) / 16 * 100}%` }} /></div>
            <p className="timeline-position" aria-live="polite">{countInActive ? <>カウントイン <strong>{countInBeat}/4</strong></> : <>小節 <strong>{String(position.bar).padStart(2, '0')}</strong> <span>·</span> 拍 <strong>{position.beat}</strong></>}</p>
          </section>

          <section className="yourplay" aria-labelledby="yourplay-title">
            <div className="track-row yourplay-row" aria-label="YourPlayトラック">
              <div className="track-channel">
                <div className="channel-heading"><span className="track-icon" aria-hidden="true">♫</span><strong id="yourplay-title">YourPlay</strong></div>
                <div className="channel-actions"><button ref={settingsButtonRef} type="button" className="settings-button" onClick={() => void openSettings()}>⚙ 録音設定</button><span className={`input-status${recording ? ' active' : ''}`}>{recording ? '録音中' : '入力待機'}</span></div>
                <MixerControls id="YourPlay" mix={mix.yourplay} audible={yourPlayAudible} db={recording ? inputDb : activeTakeId ? trackLevels[`take:${activeTakeId}`] ?? Number.NEGATIVE_INFINITY : Number.NEGATIVE_INFINITY} onVolume={(volume) => updateMix('yourplay', { volume })} onToggle={(mode) => toggleMix('yourplay', mode)} />
              </div>
              <div className="track-content yourplay-wave" aria-label="YourPlay 録音波形"><Waveform peaks={livePeaks} className={recording ? 'live' : ''} /><span className="wave-caption">{recording ? 'LIVE INPUT' : '録音すると波形を表示'}</span></div>
            </div>
            {error && <p className="error-message" role="alert">{error}</p>}
          </section>

          <section className="takes" aria-labelledby="takes-title">
            <div className="takes-heading"><h2 id="takes-title">録音履歴</h2><span>{takes.length} Takes</span></div>
            {takes.length === 0 ? <p className="empty-takes">録音を停止するとTakeがここに追加されます</p> : <div className="take-list">{takes.map((take) => <div className="take-entry" key={take.id}><div className="take-row">
              <button type="button" className="take-play" aria-label={`${activeTakeId === take.id ? '停止' : '再生'} ${take.name}`} onClick={() => playTake(take)}>{activeTakeId === take.id ? '■' : '▶'}</button>
              <input aria-label={`${take.name}の名前`} value={takeNameDrafts[take.id] ?? take.name} onChange={(event) => { const name = event.currentTarget.value; setTakeNameDrafts((current) => ({ ...current, [take.id]: name })); }} onBlur={() => commitTakeName(take)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); commitTakeName(take); } }} />
              <div className="take-wave-position"><Waveform peaks={take.waveform} className="take-waveform" /><i style={{ left: `${takeProgress * 100}%`, opacity: activeTakeId === take.id ? 1 : 0 }} /></div>
              <span className="take-duration">{Math.floor(take.duration / 60)}:{String(Math.floor(take.duration % 60)).padStart(2, '0')}</span>
              <span className="take-playback-note">全長再生</span>
            </div><div className="take-mixer"><MixerControls id={take.name} mix={mix[`take:${take.id}`] ?? { volume: 0.8, mute: false, solo: false }} audible={playbackPathGain(`take:${take.id}`, 'yourplay', { ...mix, [`take:${take.id}`]: mix[`take:${take.id}`] ?? { volume: 0.8, mute: false, solo: false } }) > 0} db={trackLevels[`take:${take.id}`] ?? Number.NEGATIVE_INFINITY} onVolume={(volume) => updateMix(`take:${take.id}`, { volume })} onToggle={(mode) => toggleMix(`take:${take.id}`, mode)} /></div></div>)}</div>}
          </section>
          <audio ref={audioRef} hidden onEnded={() => { if (activeTakeId) setTrackLevels((current) => ({ ...current, [`take:${activeTakeId}`]: -60 })); setActiveTakeId(null); setTakeProgress(0); }} />
        </main>

        <aside className="chat" aria-labelledby="chat-title">
          <div className="chat-heading"><div><p className="eyebrow">PRACTICE PARTNER</p><h2 id="chat-title">AIチャット</h2></div><span className="chat-status">準備中</span></div>
          <div className="chat-history" aria-label="チャット履歴"><div className="chat-avatar" aria-hidden="true">✦</div><div><span className="label">DRIJAM AI</span><p className="chat-message">こんにちは。練習したいフレーズや、今日の目標を相談できるようになる予定です。</p></div></div>
          <form className="chat-compose" onSubmit={(event) => event.preventDefault()}><label htmlFor="chat-input">メッセージ</label><textarea id="chat-input" placeholder="練習したいことを書く…" rows={3} /><button type="submit" disabled>送信</button></form>
        </aside>
      </div>

      {settingsOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}><section className="recording-modal" role="dialog" aria-modal="true" aria-labelledby="recording-settings-title" onKeyDown={(event) => {
        if (event.key === 'Escape') setSettingsOpen(false);
        if (event.key === 'Tab') {
          const focusable = event.currentTarget.querySelectorAll<HTMLElement>('button, input, select');
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }
      }}>
        <div className="modal-heading"><div><p className="eyebrow">INPUT SETTINGS</p><h2 id="recording-settings-title">録音設定</h2></div><button ref={settingsCloseRef} type="button" aria-label="設定を閉じる" onClick={() => setSettingsOpen(false)}>×</button></div>
        <label>入力デバイス<select aria-label="入力デバイス" value={deviceId} onChange={(event) => setDeviceId(event.currentTarget.value)}><option value="">システム既定のマイク</option>{devices.map((device) => <option value={device.deviceId} key={device.deviceId}>{device.label || `オーディオ入力 ${device.deviceId.slice(0, 6)}`}</option>)}</select></label>
        <label className="input-gain-setting">入力Gain <output>{inputGain.toFixed(2)}×</output><input aria-label="入力Gain" type="range" min="0" max="2" step="0.05" value={inputGain} onChange={(event) => setInputGain(Number(event.currentTarget.value))} /></label>
        <label className="checkbox-setting"><input type="checkbox" checked={echoCancellation} onChange={(event) => setEchoCancellation(event.currentTarget.checked)} /> エコーキャンセル・ノイズ抑制</label>
        <p className="modal-note">録音開始時にブラウザーからマイク使用許可を求めます。入力音声はこの端末内で録音します。</p>
        <button type="button" className="modal-done" onClick={() => setSettingsOpen(false)}>完了</button>
      </section></div>}
    </div>
  );
}

export default function App() {
  const [bpm, setBpm] = useState(INITIAL_BPM);
  const [isPlaying, setIsPlaying] = useState(false);
  const handleBpmChange = useCallback((amount: number) => setBpm((current) => changeBpm(current, amount)), []);
  const handleTogglePlaying = useCallback(() => setIsPlaying(togglePlaying), []);
  return <Studio bpm={bpm} isPlaying={isPlaying} onBpmChange={handleBpmChange} onTogglePlaying={handleTogglePlaying} />;
}
