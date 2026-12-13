import { describe, expect, it } from 'vitest';
import { readRms, sampleWaveform } from './recording';

function makeAnalyser(values: number[]): AnalyserNode {
  return {
    fftSize: values.length,
    getFloatTimeDomainData: (target: Float32Array) => target.set(values),
  } as unknown as AnalyserNode;
}

describe('recording signal analysis', () => {
  it('measures RMS for the dB meter', () => {
    expect(readRms(makeAnalyser([0.5, -0.5, 0.5, -0.5]))).toBe(0.5);
  });

  it('captures peak amplitude for the waveform', () => {
    expect(sampleWaveform(makeAnalyser([0.2, -0.8, 0.4, -0.1]))).toBeCloseTo(0.8);
  });
});
