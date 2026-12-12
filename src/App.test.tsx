import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App, { Studio } from './App';
import { MAX_BPM, MIN_BPM } from './session';

const noop = () => {};

describe('App', () => {
  it('displays the studio areas and initial session controls', () => {
    const markup = renderToStaticMarkup(<App />);
    expect(markup).toContain('<h1>Drijam</h1>');
    for (const text of ['セッション設定', '練習ステージ', 'ギター補助', '録音＆AIフィードバック', 'AIチャット', 'Cmaj7', 'Am7', 'Dm7', 'G7', '指板・スケール・コードフォームを表示予定', '録音・AI評価を表示予定', 'サンプルメッセージ']) {
      expect(markup).toContain(text);
    }
    expect(markup).toContain('>120</output>');
    expect(markup).toContain('停止中');
    expect(markup).toContain('再生</button>');
    expect(markup).toContain('BPMを下げる');
    expect(markup).toContain('BPMを上げる');
    expect(markup).toContain('音声は再生されません');
    expect(markup).toContain('disabled="">送信</button>');
  });

  it('reflects playing state and the BPM limits in the controls', () => {
    const playing = renderToStaticMarkup(<Studio bpm={MAX_BPM} isPlaying onBpmChange={noop} onTogglePlaying={noop} />);
    expect(playing).toContain('再生中');
    expect(playing).toContain('停止</button>');
    expect(playing).toContain('aria-label="BPMを上げる" disabled=""');
    const minimum = renderToStaticMarkup(<Studio bpm={MIN_BPM} isPlaying={false} onBpmChange={noop} onTogglePlaying={noop} />);
    expect(minimum).toContain('aria-label="BPMを下げる" disabled=""');
  });
});
