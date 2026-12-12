import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App', () => {
  it('displays the application title as the main heading', () => {
    expect(renderToStaticMarkup(<App />)).toContain('<h1>Drijam</h1>');
  });
});
