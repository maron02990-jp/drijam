export type InputChannel = 'stereo' | 'left' | 'right';

type InputSession = {
  context: AudioContext;
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  channelCount: number | undefined;
  label: string;
  dispose: () => Promise<void>;
};

async function openInput(deviceId: string, echoCancellation: boolean): Promise<InputSession> {
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
    throw new Error('このブラウザーはマイク入力に対応していません。');
  }
  let context: AudioContext | undefined;
  let stream: MediaStream | undefined;
  try {
    context = new AudioContext({ latencyHint: 'interactive' });
    await context.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        channelCount: { ideal: 2 },
        echoCancellation,
        noiseSuppression: echoCancellation,
        autoGainControl: false,
      },
    });
    const audioContext = context;
    const inputStream = stream;
    const track = inputStream.getAudioTracks()[0];
    if (!track) throw new Error('入力デバイスから音声トラックを取得できませんでした。');
    return {
      context: audioContext,
      stream: inputStream,
      source: audioContext.createMediaStreamSource(inputStream),
      channelCount: track.getSettings().channelCount,
      label: track.label,
      dispose: async () => {
        inputStream.getTracks().forEach((inputTrack) => inputTrack.stop());
        if (audioContext.state !== 'closed') await audioContext.close();
      },
    };
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    if (context && context.state !== 'closed') await context.close();
    throw error;
  }
}

export type InputMonitor = {
  left: AnalyserNode;
  right: AnalyserNode;
  channelCount: number | undefined;
  label: string;
  dispose: () => Promise<void>;
};

export async function createInputMonitor(deviceId: string, echoCancellation: boolean): Promise<InputMonitor> {
  const input = await openInput(deviceId, echoCancellation);
  try {
    const splitter = input.context.createChannelSplitter(2);
    const left = input.context.createAnalyser();
    const right = input.context.createAnalyser();
    const sink = input.context.createMediaStreamDestination();
    left.fftSize = right.fftSize = 1024;
    input.source.connect(splitter);
    splitter.connect(left, 0);
    splitter.connect(right, 1);
    left.connect(sink);
    right.connect(sink);
    return { left, right, channelCount: input.channelCount, label: input.label, dispose: input.dispose };
  } catch (error) {
    await input.dispose();
    throw error;
  }
}

export type RecordingSession = {
  analyser: AnalyserNode;
  setMonitorGain: (gain: number) => void;
  start: () => void;
  stop: () => Promise<Blob>;
  dispose: () => Promise<void>;
};

export async function createRecordingSession(deviceId: string, echoCancellation: boolean, channel: InputChannel = 'stereo'): Promise<RecordingSession> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('このブラウザーはマイク録音に対応していません。');
  }
  const input = await openInput(deviceId, echoCancellation);
  try {
    if (channel === 'right' && input.channelCount !== undefined && input.channelCount < 2) {
      throw new Error('選択した入力はモノラルです。Lまたはステレオを選択してください。');
    }
    const context = input.context;
    const analyser = context.createAnalyser();
    const destination = context.createMediaStreamDestination();
    const monitorGain = context.createGain();
    const chunks: BlobPart[] = [];

    monitorGain.gain.value = 0;
    monitorGain.connect(context.destination);
    analyser.fftSize = 1024;
    if (channel === 'stereo') {
      input.source.connect(analyser);
    } else {
      const splitter = context.createChannelSplitter(2);
      input.source.connect(splitter);
      splitter.connect(analyser, channel === 'left' ? 0 : 1);
    }
    analyser.connect(destination);
    analyser.connect(monitorGain);

    const recorder = new MediaRecorder(destination.stream);
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size) chunks.push(event.data);
    });

    return {
      analyser,
      setMonitorGain: (gain) => monitorGain.gain.setTargetAtTime(gain, context.currentTime, 0.015),
      start: () => { chunks.length = 0; recorder.start(250); },
      stop: () => new Promise((resolve, reject) => {
        if (recorder.state === 'inactive') {
          resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
          return;
        }
        recorder.addEventListener('stop', () => resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })), { once: true });
        recorder.addEventListener('error', (event) => reject(event), { once: true });
        recorder.stop();
      }),
      dispose: async () => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } finally {
          await input.dispose();
        }
      },
    };
  } catch (error) {
    await input.dispose();
    throw error;
  }
}

export function readRms(analyser: AnalyserNode): number {
  const samples = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(samples);
  const power = samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length;
  return Math.sqrt(power);
}

export function sampleWaveform(analyser: AnalyserNode): number {
  const samples = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(samples);
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return peak;
}
