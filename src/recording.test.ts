import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInputMonitor, createRecordingSession, readRms, sampleWaveform } from './recording';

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

  describe('recording input routing', () => {
    afterEach(() => vi.unstubAllGlobals());

    function mockAudio(channelCount: number | undefined = 2) {
      const track = { label: 'Audio Interface', getSettings: (): { channelCount: number | undefined } => ({ channelCount }), stop: vi.fn() };
      const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
      const source = { connect: vi.fn() };
      const splitter = { connect: vi.fn() };
      const analysers = Array.from({ length: 3 }, () => ({ fftSize: 0, connect: vi.fn() }));
      let analyserIndex = 0;
      const destination = { stream: {} };
      const monitorGain = { gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn() };
      const context = {
        state: 'running',
        currentTime: 0,
        destination: {},
        resume: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
        createMediaStreamSource: vi.fn(() => source),
        createChannelSplitter: vi.fn(() => splitter),
        createAnalyser: vi.fn(() => analysers[analyserIndex++]),
        createGain: vi.fn(() => monitorGain),
        createMediaStreamDestination: vi.fn(() => destination),
      };
      const contextOptions: AudioContextOptions[] = [];
      const getUserMedia = vi.fn().mockResolvedValue(stream);
      vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
      vi.stubGlobal('AudioContext', class { constructor(options?: AudioContextOptions) { contextOptions.push(options ?? {}); return context; } });
      const recorderStop = vi.fn();
      vi.stubGlobal('MediaRecorder', class {
        mimeType = 'audio/webm';
        state = 'inactive';
        addEventListener() {}
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; recorderStop(); }
      });
      return { context, contextOptions, destination, getUserMedia, source, splitter, analysers, track, recorderStop, monitorGain };
    }

    it('requests the selected stereo input and routes the right channel into the recording', async () => {
      const { context, contextOptions, getUserMedia, source, splitter, analysers, destination, track } = mockAudio();
      const session = await createRecordingSession('interface', false, 'right');
      expect(contextOptions).toEqual([{ latencyHint: 'interactive' }]);
      expect(getUserMedia).toHaveBeenCalledWith({ audio: {
        deviceId: { exact: 'interface' }, channelCount: { ideal: 2 },
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
      } });
      expect(context.createChannelSplitter).toHaveBeenCalledWith(2);
      expect(source.connect).toHaveBeenCalledWith(splitter);
      expect(splitter.connect).toHaveBeenCalledWith(analysers[0], 1);
      expect(analysers[0].connect).toHaveBeenCalledWith(destination);
      await session.dispose();
      expect(track.stop).toHaveBeenCalledOnce();
      expect(context.close).toHaveBeenCalledOnce();
    });

    it('routes left or preserves stereo without splitting, including the default input', async () => {
      const left = mockAudio();
      const leftSession = await createRecordingSession('', true, 'left');
      expect(left.getUserMedia.mock.calls[0][0].audio).not.toHaveProperty('deviceId');
      expect(left.splitter.connect).toHaveBeenCalledWith(left.analysers[0], 0);
      await leftSession.dispose();

      const stereo = mockAudio(1);
      const stereoSession = await createRecordingSession('', false, 'stereo');
      expect(stereo.context.createChannelSplitter).not.toHaveBeenCalled();
      expect(stereo.source.connect).toHaveBeenCalledWith(stereo.analysers[0]);
      await stereoSession.dispose();
    });

    it('refuses a right channel on a known mono input and releases the stream', async () => {
      const { track, context } = mockAudio(1);
      await expect(createRecordingSession('mono', false, 'right')).rejects.toThrow('モノラル');
      expect(track.stop).toHaveBeenCalledOnce();
      expect(context.close).toHaveBeenCalledOnce();
    });

    it('allows a right-channel request when the browser does not report the channel count', async () => {
      const audio = mockAudio();
      audio.track.getSettings = () => ({ channelCount: undefined });
      const session = await createRecordingSession('', false, 'right');
      expect(audio.splitter.connect).toHaveBeenCalledWith(audio.analysers[0], 1);
      await session.dispose();
    });

    it('exposes independent left and right input meters and disposes the monitor', async () => {
      const { splitter, analysers, track, context } = mockAudio();
      const monitor = await createInputMonitor('', false);
      expect(monitor.label).toBe('Audio Interface');
      expect(monitor.channelCount).toBe(2);
      expect(splitter.connect).toHaveBeenNthCalledWith(1, analysers[0], 0);
      expect(splitter.connect).toHaveBeenNthCalledWith(2, analysers[1], 1);
      await monitor.dispose();
      expect(track.stop).toHaveBeenCalledOnce();
      expect(context.close).toHaveBeenCalledOnce();
    });

    it('closes the audio context when microphone permission is denied', async () => {
      const { getUserMedia, context } = mockAudio();
      getUserMedia.mockRejectedValue(new Error('Permission denied'));
      await expect(createInputMonitor('', false)).rejects.toThrow('Permission denied');
      expect(context.close).toHaveBeenCalledOnce();
    });

    it('stops the input when audio graph setup fails', async () => {
      const { context, track } = mockAudio();
      context.createChannelSplitter.mockImplementation(() => { throw new Error('Unsupported'); });
      await expect(createInputMonitor('', false)).rejects.toThrow('Unsupported');
      expect(track.stop).toHaveBeenCalledOnce();
      expect(context.close).toHaveBeenCalledOnce();
    });

    it('stops an active recorder when its session is disposed', async () => {
      const { recorderStop, track } = mockAudio();
      const session = await createRecordingSession('', false);
      session.start();
      await session.dispose();
      expect(recorderStop).toHaveBeenCalledOnce();
      expect(track.stop).toHaveBeenCalledOnce();
    });

    it('keeps monitoring silent by default and changes only the monitor output gain', async () => {
      const { monitorGain, context, analysers, destination } = mockAudio();
      const session = await createRecordingSession('', false, 'left');
      expect(monitorGain.gain.value).toBe(0);
      expect(analysers[0].connect).toHaveBeenCalledWith(destination);
      expect(analysers[0].connect).toHaveBeenCalledWith(monitorGain);
      expect(monitorGain.connect).toHaveBeenCalledWith(context.destination);
      session.setMonitorGain(0.5);
      expect(monitorGain.gain.setTargetAtTime).toHaveBeenCalledWith(0.5, 0, 0.015);
      await session.dispose();
    });
  });

  it('captures peak amplitude for the waveform', () => {
    expect(sampleWaveform(makeAnalyser([0.2, -0.8, 0.4, -0.1]))).toBeCloseTo(0.8);
  });
});
