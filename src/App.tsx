import { useCallback, useEffect, useRef, useState } from 'react';
import {
  advancePosition, amplitudeToDb, changeBpm, getProgression, INITIAL_BPM, isTrackAudible, KEYS,
  MAX_BPM, MIN_BPM, renameTake, takeName, togglePlaying, volumeToDb, type Position, type TakeName, type TrackMix,
} from './session';
import { createRecordingSession, readRms, sampleWaveform, type RecordingSession } from './recording';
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
  const [inputGain, setInputGain] = useState(1);
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [inputDb, setInputDb] = useState(-60);
  const [outputDb, setOutputDb] = useState(-60);
  const [livePeaks, setLivePeaks] = useState<number[]>([]);
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const recordingRef = useRef<RecordingSession | null>(null);
  const recordingStartingRef = useRef(false);
  const mountedRef = useRef(true);
  const playbackGraphRef = useRef<{ context: AudioContext; gain: GainNode; analyser: AnalyserNode } | null>(null);
  const fullPeaksRef = useRef<number[]>([]);
  const loopPeaksRef = useRef<number[]>([]);
  const recordStartRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const settingsCloseRef = useRef<HTMLButtonElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsWasOpenRef = useRef(false);
  const takesRef = useRef<Take[]>([]);
  const chords = getProgression(key);

  useEffect(() => {
    takesRef.current = takes;
  }, [takes]);

  useEffect(() => () => {
    mountedRef.current = false;
    const session = recordingRef.current;
    if (session) void session.dispose();
    const graph = playbackGraphRef.current;
    if (graph && graph.context.state !== 'closed') void graph.context.close();
    takesRef.current.forEach((take) => URL.revokeObjectURL(take.url));
  }, []);

  useEffect(() => {
    mountedRef.current = true;
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      if (position.bar !== 1 || position.beat !== 1) setPosition({ bar: 1, beat: 1 });
      return;
    }

    const timer = window.setTimeout(() => {
      if (position.bar === 4 && position.beat === 4) {
        if (!loop) {
          onTogglePlaying();
          return;
        }
        setLoopIteration((iteration) => iteration + 1);
      }
      setPosition(advancePosition(position));
    }, 60_000 / bpm);
    return () => window.clearTimeout(timer);
  }, [bpm, isPlaying, loop, onTogglePlaying, position]);

  useEffect(() => {
    if ((!recording || !recordingRef.current) && !activeTakeId) return;
    const timer = window.setInterval(() => {
      const session = recordingRef.current;
      const playback = playbackGraphRef.current;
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
      if (activeTakeId && playback) setOutputDb(amplitudeToDb(readRms(playback.analyser)));
    }, 50);
    return () => window.clearInterval(timer);
  }, [activeTakeId, recording]);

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
    if (playbackGraphRef.current) {
      const audible = isTrackAudible('yourplay', mix);
      playbackGraphRef.current.gain.gain.setTargetAtTime(audible ? mix.yourplay.volume : 0, playbackGraphRef.current.context.currentTime, 0.015);
    }
  }, [mix]);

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
      session = await createRecordingSession(deviceId, inputGain, echoCancellation);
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
      return;
    }
    let graph = playbackGraphRef.current;
    if (!graph) {
      const context = new AudioContext();
      const source = context.createMediaElementSource(audio);
      const gain = context.createGain();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(gain);
      gain.connect(analyser);
      analyser.connect(context.destination);
      graph = { context, gain, analyser };
      playbackGraphRef.current = graph;
    }
    graph.gain.gain.setValueAtTime(isTrackAudible('yourplay', mix) ? mix.yourplay.volume : 0, graph.context.currentTime);
    audio.src = take.url;
    void graph.context.resume().then(() => audio.play()).then(() => setActiveTakeId(take.id)).catch((reason: unknown) => {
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
    updateMix(trackId, { [mode]: !mix[trackId][mode] });
  }

  const bgmAudible = isTrackAudible('bgm', mix);
  const yourPlayAudible = isTrackAudible('yourplay', mix);
  const bgmDb = isPlaying && bgmAudible && mix.bgm.volume > 0
    ? Math.round(-18 + volumeToDb(mix.bgm.volume))
    : Number.NEGATIVE_INFINITY;
  const progression = chords;

  return (
    <div className="studio">
      <header className="topbar">
        <div className="brand"><span className="brand-mark" aria-hidden="true">D</span><div><h1>Drijam</h1><p>GUITAR PRACTICE STUDIO</p></div></div>
        <p className="session-state" role="status"><span className={`status-dot${isPlaying ? ' active' : ''}`} />{isPlaying ? '再生中' : '停止中'}{recording && <span className="recording-label">● 録音中</span>}</p>
      </header>

      <div className="layout">
        <main className="workspace">
          <section className="transport" aria-label="トランスポート">
            <div className="transport-actions">
              <button type="button" className={`play-button${isPlaying ? ' playing' : ''}`} onClick={onTogglePlaying}><span aria-hidden="true">{isPlaying ? '■' : '▶'}</span> {isPlaying ? '停止' : '再生'}</button>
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
            </div>
          </section>

          <section className="timeline" aria-labelledby="timeline-title">
            <div className="timeline-heading"><div><p className="eyebrow">ARRANGEMENT</p><h2 id="timeline-title">Playing / BGM</h2></div><span className="timeline-meta">4 小節 <span aria-hidden="true">·</span> 4/4</span></div>
            <div className="timeline-ruler" aria-label={`再生位置: ${position.bar}小節 ${position.beat}拍`}>
              {progression.map(({ chord }, index) => <div className={`bar-ruler${position.bar === index + 1 ? ' current' : ''}`} key={chord}><span>{String(index + 1).padStart(2, '0')}</span><div>{[1, 2, 3, 4].map((beat) => <i className={position.bar === index + 1 && position.beat === beat ? 'active' : ''} key={beat} />)}</div></div>)}
            </div>
            <div className="track">
              <div className="track-label"><span className="track-icon" aria-hidden="true">♬</span><span>PLAYING</span></div>
              <div className="chord-track" aria-label="4小節コード進行">
                {progression.map(({ chord, degree }, index) => <div className={`chord-clip${position.bar === index + 1 ? ' current' : ''}`} key={chord} aria-current={position.bar === index + 1 ? 'step' : undefined}><span className="clip-bar">{String(index + 1).padStart(2, '0')}</span><strong>{chord}</strong><span className="degree">{degree}</span><div className="clip-beats">{[1, 2, 3, 4].map((beat) => <i className={position.bar === index + 1 && position.beat === beat ? 'active' : ''} key={beat} />)}</div></div>)}
              </div>
            </div>
            <div className="timeline-playhead" aria-hidden="true"><span style={{ left: `${((position.bar - 1) * 4 + position.beat - 1) / 16 * 100}%` }} /></div>
            <div className="track-mixer"><MixerControls id="BGM" mix={mix.bgm} audible={bgmAudible} db={bgmDb} onVolume={(volume) => updateMix('bgm', { volume })} onToggle={(mode) => toggleMix('bgm', mode)} /><span className="source-note">音源未接続 · 再生状態に基づく推定値</span></div>
            <p className="timeline-position" aria-live="polite">小節 <strong>{String(position.bar).padStart(2, '0')}</strong> <span>·</span> 拍 <strong>{position.beat}</strong><span className="position-note">画面表示のみ・音声は再生されません</span></p>
          </section>

          <section className="yourplay" aria-labelledby="yourplay-title">
            <div className="track-heading"><div className="track-label"><span className="track-icon" aria-hidden="true">♫</span><h2 id="yourplay-title">YourPlay</h2></div><div className="yourplay-actions"><button ref={settingsButtonRef} type="button" className="settings-button" onClick={() => void openSettings()}>⚙ 録音設定</button><span className={`input-status${recording ? ' active' : ''}`}>{recording ? '録音中' : '入力待機'}</span></div></div>
            <div className="yourplay-wave" aria-label="YourPlay 録音波形"><Waveform peaks={livePeaks} className={recording ? 'live' : ''} /><span className="wave-caption">{recording ? 'LIVE INPUT' : '録音すると波形を表示'}</span></div>
            <div className="track-mixer yourplay-mixer"><MixerControls id="YourPlay" mix={mix.yourplay} audible={yourPlayAudible} db={recording ? inputDb : activeTakeId ? outputDb : Number.NEGATIVE_INFINITY} onVolume={(volume) => updateMix('yourplay', { volume })} onToggle={(mode) => toggleMix('yourplay', mode)} /><label className="gain-control"><span>INPUT GAIN</span><input aria-label="入力Gain" type="range" min="0" max="2" step="0.01" value={inputGain} onChange={(event) => { const value = Number(event.currentTarget.value); setInputGain(value); recordingRef.current?.setGain(value); }} /><output>{inputGain.toFixed(2)}×</output></label></div>
            {error && <p className="error-message" role="alert">{error}</p>}
          </section>

          <section className="takes" aria-labelledby="takes-title">
            <div className="takes-heading"><h2 id="takes-title">録音履歴</h2><span>{takes.length} Takes</span></div>
            {takes.length === 0 ? <p className="empty-takes">録音を停止するとTakeがここに追加されます</p> : <div className="take-list">{takes.map((take) => <div className="take-row" key={take.id}>
              <button type="button" className="take-play" aria-label={`${activeTakeId === take.id ? '停止' : '再生'} ${take.name}`} onClick={() => playTake(take)}>{activeTakeId === take.id ? '■' : '▶'}</button>
              <input aria-label={`${take.name}の名前`} value={takeNameDrafts[take.id] ?? take.name} onChange={(event) => { const name = event.currentTarget.value; setTakeNameDrafts((current) => ({ ...current, [take.id]: name })); }} onBlur={() => commitTakeName(take)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); commitTakeName(take); } }} />
              <Waveform peaks={take.waveform} className="take-waveform" />
              <span className="take-duration">{Math.floor(take.duration / 60)}:{String(Math.floor(take.duration % 60)).padStart(2, '0')}</span>
              <span className="take-playback-note">全長再生</span>
            </div>)}</div>}
          </section>
          <audio ref={audioRef} hidden onEnded={() => setActiveTakeId(null)} />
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
        <label className="modal-range">入力Gain <span>{inputGain.toFixed(2)}×</span><input aria-label="録音設定Gain" type="range" min="0" max="2" step="0.01" value={inputGain} onChange={(event) => { const value = Number(event.currentTarget.value); setInputGain(value); recordingRef.current?.setGain(value); }} /></label>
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
