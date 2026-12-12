import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App', () => {
  it('displays the application title as the main heading', () => {
    expect(renderToStaticMarkup(<App />)).toContain('<h1>Drijam</h1>');
  });

  it('displays the initial session and controls', () => {
    const markup = renderToStaticMarkup(<App />);
    expect(markup).toContain('Cmaj7 - Am7 - Dm7 - G7');
    expect(markup).toContain('>120</output>');
    expect(markup).toContain('停止中');
    expect(markup).toContain('>再生</button>');
    expect(markup).toContain('BPMを下げる');
    expect(markup).toContain('BPMを上げる');
  });
});
