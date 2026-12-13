import { useEffect, useState } from 'react';
import { advancePosition, changeBpm, INITIAL_BPM, MAX_BPM, MIN_BPM, togglePlaying, type Position } from './session';
import './App.css';

type ToggleProps = {
  label: string;
  pressed: boolean;
  onClick: () => void;
};

type StudioProps = {
  bpm: number;
  isPlaying: boolean;
  onBpmChange: (amount: number) => void;
  onTogglePlaying: () => void;
};

function Toggle({ label, pressed, onClick }: ToggleProps) {
  return <button type="button" className={`mode-toggle${pressed ? ' selected' : ''}`} aria-pressed={pressed} onClick={onClick}>{label}<span>{pressed ? 'ON' : 'OFF'}</span></button>;
}

export function Studio({ bpm, isPlaying, onBpmChange, onTogglePlaying }: StudioProps) {
  const [loop, setLoop] = useState(true);
  const [countIn, setCountIn] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [position, setPosition] = useState<Position>({ bar: 1, beat: 1 });
  const chords = ['Cmaj7', 'Am7', 'Dm7', 'G7'];

  useEffect(() => {
    if (!isPlaying) {
      setPosition({ bar: 1, beat: 1 });
      return;
    }

    const timer = window.setInterval(() => {
      setPosition((current) => advancePosition(current));
    }, 60_000 / bpm);
    return () => window.clearInterval(timer);
  }, [bpm, isPlaying]);

  return (
    <div className="studio">
      <header className="topbar">
        <div className="brand"><span className="brand-mark" aria-hidden="true">D</span><div><h1>Drijam</h1><p>GUITAR PRACTICE STUDIO</p></div></div>
        <p className="session-state" role="status"><span className={`status-dot${isPlaying ? ' active' : ''}`} />{isPlaying ? '再生中' : '停止中'}</p>
      </header>

      <div className="layout">
        <main className="workspace">
          <section className="transport" aria-label="トランスポート">
            <div className="transport-actions">
              <button type="button" className={`play-button${isPlaying ? ' playing' : ''}`} onClick={onTogglePlaying}><span aria-hidden="true">{isPlaying ? '■' : '▶'}</span> {isPlaying ? '停止' : '再生'}</button>
              <button type="button" className="record-button" disabled aria-label="録音（準備中）"><span aria-hidden="true">●</span> 録音</button>
            </div>
            <div className="transport-settings">
              <div className="transport-setting key-setting"><span className="label">KEY</span><strong>C</strong></div>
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
            <div className="timeline-heading"><div><p className="eyebrow">ARRANGEMENT</p><h2 id="timeline-title">コード進行</h2></div><span className="timeline-meta">4 小節 <span aria-hidden="true">·</span> 4/4</span></div>
            <div className="timeline-ruler" aria-label={`再生位置: ${position.bar}小節 ${position.beat}拍`}>
              {chords.map((chord, index) => <div className={`bar-ruler${position.bar === index + 1 ? ' current' : ''}`} key={chord}><span>{String(index + 1).padStart(2, '0')}</span><div>{[1, 2, 3, 4].map((beat) => <i className={position.bar === index + 1 && position.beat === beat ? 'active' : ''} key={beat} />)}</div></div>)}
            </div>
            <div className="track">
              <div className="track-label"><span className="track-icon" aria-hidden="true">♬</span><span>CHORDS</span></div>
              <div className="chord-track" aria-label="4小節コード進行">
                {chords.map((chord, index) => <div className={`chord-clip${position.bar === index + 1 ? ' current' : ''}`} key={chord} aria-current={position.bar === index + 1 ? 'step' : undefined}><span className="clip-bar">{String(index + 1).padStart(2, '0')}</span><strong>{chord}</strong><div className="clip-beats">{[1, 2, 3, 4].map((beat) => <i className={position.bar === index + 1 && position.beat === beat ? 'active' : ''} key={beat} />)}</div></div>)}
              </div>
            </div>
            <div className="timeline-playhead" aria-hidden="true"><span style={{ left: `${((position.bar - 1) * 4 + position.beat - 1) / 16 * 100}%` }} /></div>
            <p className="timeline-position" aria-live="polite">小節 <strong>{String(position.bar).padStart(2, '0')}</strong> <span>·</span> 拍 <strong>{position.beat}</strong><span className="position-note">画面表示のみ・音声は再生されません</span></p>
          </section>
        </main>

        <aside className="chat" aria-labelledby="chat-title">
          <div className="chat-heading"><div><p className="eyebrow">PRACTICE PARTNER</p><h2 id="chat-title">AIチャット</h2></div><span className="chat-status">準備中</span></div>
          <div className="chat-history" aria-label="チャット履歴"><div className="chat-avatar" aria-hidden="true">✦</div><div><span className="label">DRIJAM AI</span><p className="chat-message">こんにちは。練習したいフレーズや、今日の目標を相談できるようになる予定です。</p></div></div>
          <form className="chat-compose" onSubmit={(event) => event.preventDefault()}><label htmlFor="chat-input">メッセージ</label><textarea id="chat-input" placeholder="練習したいことを書く…" rows={3} /><button type="submit" disabled>送信</button></form>
        </aside>
      </div>
    </div>
  );
}

export default function App() {
  const [bpm, setBpm] = useState(INITIAL_BPM);
  const [isPlaying, setIsPlaying] = useState(false);

  return <Studio bpm={bpm} isPlaying={isPlaying} onBpmChange={(amount) => setBpm((current) => changeBpm(current, amount))} onTogglePlaying={() => setIsPlaying(togglePlaying)} />;
}
