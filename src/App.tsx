import { useState } from 'react';
import { changeBpm, INITIAL_BPM, MAX_BPM, MIN_BPM, togglePlaying } from './session';
import './App.css';

type StudioProps = {
  bpm: number;
  isPlaying: boolean;
  onBpmChange: (amount: number) => void;
  onTogglePlaying: () => void;
};

export function Studio({ bpm, isPlaying, onBpmChange, onTogglePlaying }: StudioProps) {
  return (
    <div className="studio">
      <header className="topbar">
        <div className="brand"><span className="brand-mark" aria-hidden="true">D</span><div><h1>Drijam</h1><p>GUITAR PRACTICE STUDIO</p></div></div>
        <div className="preset"><span className="label">PRESET</span><strong>マイ・セッション</strong><span className="muted">準備中</span></div>
        <p className="status" role="status"><span className={`status-dot${isPlaying ? ' active' : ''}`} />{isPlaying ? '再生中' : '停止中'}</p>
      </header>

      <div className="layout">
        <main className="workspace">
          <div className="workspace-heading"><div><p className="eyebrow">YOUR PRACTICE SPACE</p><h2>練習セッション</h2></div><span className="workspace-caption">FOCUS ON YOUR SOUND</span></div>
          <div className="workspace-grid">
            <section className="panel conditions" aria-labelledby="conditions-title">
              <div className="panel-heading"><div><p className="eyebrow">01 / SESSION SETUP</p><h3 id="conditions-title">セッション設定</h3></div><span className="panel-tag">SESSION</span></div>
              <div className="settings-grid">
                <div className="setting"><span className="label">KEY</span><strong>C</strong></div>
                <div className="setting bpm-setting"><span className="label">TEMPO</span><div className="tempo-controls"><button type="button" className="tempo-button" aria-label="BPMを下げる" disabled={bpm === MIN_BPM} onClick={() => onBpmChange(-1)}>−</button><div><output aria-live="polite">{bpm}</output><span className="unit"> BPM</span></div><button type="button" className="tempo-button" aria-label="BPMを上げる" disabled={bpm === MAX_BPM} onClick={() => onBpmChange(1)}>＋</button></div><span className="hint">40 – 240 BPM</span></div>
                <div className="setting"><span className="label">拍子</span><strong>4 / 4</strong></div>
                <div className="setting"><span className="label">ループ小節数</span><strong>4 <small>小節</small></strong></div>
              </div>
              <div className="section-label"><span className="label">CHORD PROGRESSION</span><span className="hint">サンプル</span></div>
              <div className="chord-list" aria-label="コード進行"><span>Cmaj7</span><span>Am7</span><span>Dm7</span><span>G7</span></div>
              <div className="theme"><div><span className="label">PRACTICE THEME</span><p>A Minor Pentatonic</p></div><span className="hint">サンプル</span></div>
              <div className="theme-tags" aria-label="練習テーマの切替枠"><span>スケール</span><span>アドリブ</span><span>コードワーク</span><span className="hint">準備中</span></div>
            </section>

            <section className="panel stage" aria-labelledby="stage-title">
              <div className="panel-heading"><div><p className="eyebrow">02 / PRACTICE STAGE</p><h3 id="stage-title">練習ステージ</h3></div><span className="panel-tag">STAGE</span></div>
              <div className="beat-heading"><span className="label">BEAT / BAR</span><span className="hint">表示はサンプルです</span></div>
              <div className="beats" aria-label="拍・小節インジケータのサンプル"><span>1</span><span>2</span><span>3</span><span>4</span></div>
              <div className="stage-chords"><div><span className="label">CURRENT CHORD</span><strong>—</strong><span className="hint">準備中</span></div><div><span className="label">NEXT CHORD</span><strong>—</strong><span className="hint">準備中</span></div></div>
              <button type="button" className={`play-button${isPlaying ? ' playing' : ''}`} onClick={onTogglePlaying}><span aria-hidden="true">{isPlaying ? '■' : '▶'}</span> {isPlaying ? '停止' : '再生'}</button>
              <p className="play-note">画面上の状態切り替えのみ・音声は再生されません</p>
              <div className="stage-options"><span>ループ <small>準備中</small></span><span>カウントイン <small>準備中</small></span></div>
            </section>

            <section className="panel future" aria-labelledby="guitar-title"><div className="panel-heading"><div><p className="eyebrow">03 / GUITAR TOOLS</p><h3 id="guitar-title">ギター補助</h3></div><span className="panel-tag">COMING SOON</span></div><div className="placeholder"><span className="placeholder-icon" aria-hidden="true">⌁</span><div><strong>指板・スケール・コードフォーム</strong><p>今後のアップデートで指板・スケール・コードフォームを表示予定</p></div></div></section>
            <section className="panel future" aria-labelledby="recording-title"><div className="panel-heading"><div><p className="eyebrow">04 / RECORDING &amp; FEEDBACK</p><h3 id="recording-title">録音＆AIフィードバック</h3></div><span className="panel-tag">COMING SOON</span></div><div className="placeholder"><span className="placeholder-icon" aria-hidden="true">◉</span><div><strong>テイク・AI評価</strong><p>今後のアップデートで録音・AI評価を表示予定</p></div></div></section>
          </div>
        </main>

        <aside className="chat" aria-labelledby="chat-title">
          <div className="chat-heading"><div><p className="eyebrow">YOUR PRACTICE PARTNER</p><h2 id="chat-title">AIチャット</h2></div><span className="panel-tag">準備中</span></div>
          <div className="chat-history" aria-label="チャット履歴"><div className="chat-avatar" aria-hidden="true">✦</div><div><span className="label">DRIJAM AI</span><p className="chat-message">こんにちは。練習したいフレーズや、今日の目標をここで相談できるようになる予定です。</p><span className="hint">サンプルメッセージ</span></div></div>
          <div className="chat-compose"><label htmlFor="chat-input">練習について相談する</label><textarea id="chat-input" placeholder="例：マイナーペンタを練習したい" rows={3} /><div className="chat-actions"><span className="hint">チャット機能は準備中です</span><button type="button" disabled>送信</button></div></div>
          <p className="chat-footer">AI PRACTICE PARTNER · COMING SOON</p>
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
