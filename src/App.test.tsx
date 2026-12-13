import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App, { Studio } from './App';
import { MAX_BPM, MIN_BPM } from './session';

const noop = () => {};

describe('App', () => {
  it('displays the studio areas and initial session controls', () => {
    const markup = renderToStaticMarkup(<App />);
    expect(markup).toContain('<h1>Drijam</h1>');
    for (const text of ['トランスポート', 'BGM', 'YourPlay', 'AIチャット', 'Cmaj7', 'Am7', 'Dm7', 'G7', 'Imaj7', 'vi7', 'ii7', 'V7', 'メトロノーム', 'カウントイン', '録音', '録音履歴', '録音設定', '音量', 'Solo', 'Mute']) {
      expect(markup).toContain(text);
    }
    expect(markup).toContain('>120</output>');
    expect(markup).toContain('停止中');
    expect(markup).toContain('再生</button>');
    expect(markup).toContain('BPMを下げる');
    expect(markup).toContain('BPMを上げる');
    expect(markup).toContain('Web Audio · コード伴奏');
    expect(markup).toContain('aria-label="再生位置: 1小節 1拍"');
    expect(markup).toContain('aria-label="BGMタイムライン"');
    expect(markup).toContain('aria-label="入力モニターをONにする"');
    expect(markup).not.toContain('ARRANGEMENT');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('aria-label="BGM レベル"');
    expect(markup).toContain('aria-label="YourPlay レベル"');
    expect(markup).toContain('aria-label="メトロノーム 音量"');
    expect(markup.indexOf('aria-label="BGM ミキサー"')).toBeLessThan(markup.indexOf('aria-label="4小節コード進行"'));
    expect(markup.indexOf('aria-label="YourPlay ミキサー"')).toBeLessThan(markup.indexOf('YourPlay 録音波形'));
    expect(markup).not.toContain('Playing / BGM');
    expect(markup).not.toContain('INPUT GAIN');
    expect(markup).not.toContain('録音設定Gain');
    expect(markup).toContain('disabled="">送信</button>');
    expect(markup).not.toContain('COMING SOON');
    expect(markup).not.toContain('指板・スケール・コードフォーム');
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
