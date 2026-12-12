import { useState } from 'react';
import { changeBpm, INITIAL_BPM, MAX_BPM, MIN_BPM, togglePlaying } from './session';
import './App.css';

export default function App() {
  const [bpm, setBpm] = useState(INITIAL_BPM);
  const [isPlaying, setIsPlaying] = useState(false);

  return (
    <main className="session">
      <header>
        <p className="eyebrow">PRACTICE SESSION</p>
        <h1>Drijam</h1>
        <p>ここから練習を始めましょう</p>
      </header>

      <section className="card" aria-label="練習セッション">
        <p className="label">KEY</p>
        <p className="key">C</p>
        <p className="label">CHORD</p>
        <p className="chords">Cmaj7 - Am7 - Dm7 - G7</p>
      </section>

      <section className="card tempo" aria-label="テンポ">
        <p className="label">BPM</p>
        <div className="tempo-controls">
          <button type="button" className="tempo-button" aria-label="BPMを下げる" disabled={bpm === MIN_BPM} onClick={() => setBpm((current) => changeBpm(current, -1))}>−</button>
          <output aria-live="polite">{bpm}</output>
          <button type="button" className="tempo-button" aria-label="BPMを上げる" disabled={bpm === MAX_BPM} onClick={() => setBpm((current) => changeBpm(current, 1))}>＋</button>
        </div>
        <p className="range">40 – 240 BPM</p>
      </section>

      <div className="play-controls">
        <p className="status" role="status">{isPlaying ? '再生中' : '停止中'}</p>
        <button type="button" className={`play-button${isPlaying ? ' playing' : ''}`} onClick={() => setIsPlaying(togglePlaying)}>
          {isPlaying ? '停止' : '再生'}
        </button>
      </div>
    </main>
  );
}
