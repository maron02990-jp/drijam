import { clampInputGain } from './session';

export type RecordingSession = {
  analyser: AnalyserNode;
  start: () => void;
  setInputGain: (value: number) => void;
  stop: () => Promise<Blob>;
  dispose: () => Promise<void>;
};

export async function createRecordingSession(deviceId: string, echoCancellation: boolean, inputGain = 1): Promise<RecordingSession> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined' || typeof AudioContext === 'undefined') {
    throw new Error('このブラウザーはマイク録音に対応していません。');
  }

  let audioContext: AudioContext | undefined;
  let stream: MediaStream | undefined;
  try {
    audioContext = new AudioContext();
    await audioContext.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation,
        noiseSuppression: echoCancellation,
      },
    });
    const context = audioContext;
    const inputStream = stream;
    const source = context.createMediaStreamSource(inputStream);
    const gain = context.createGain();
    const analyser = context.createAnalyser();
    const destination = context.createMediaStreamDestination();
    const chunks: BlobPart[] = [];

    gain.gain.value = clampInputGain(inputGain);
    analyser.fftSize = 1024;
    source.connect(gain);
    gain.connect(analyser);
    analyser.connect(destination);

    const recorder = new MediaRecorder(destination.stream);
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size) chunks.push(event.data);
    });

    return {
      analyser,
      start: () => recorder.start(250),
      setInputGain: (value) => gain.gain.setTargetAtTime(clampInputGain(value), context.currentTime, 0.015),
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
        inputStream.getTracks().forEach((track) => track.stop());
        if (context.state !== 'closed') await context.close();
      },
    };
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    if (audioContext && audioContext.state !== 'closed') await audioContext.close();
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
