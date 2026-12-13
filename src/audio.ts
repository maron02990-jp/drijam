import { playbackPathGain, trackGain, type TrackMix } from './session';

type Channel = {
  gain: GainNode;
  analyser: AnalyserNode;
  parentId?: string;
};

type ScheduledVoice = {
  oscillator: OscillatorNode;
  envelope: GainNode;
  startsAt: number;
};

export class WebAudioEngine {
  readonly context: AudioContext;
  private readonly channels = new Map<string, Channel>();
  private readonly scheduledVoices = new Map<string, Set<ScheduledVoice>>();
  private mediaSource?: MediaElementAudioSourceNode;

  constructor() {
    this.context = new AudioContext();
  }

  async resume(): Promise<void> {
    if (this.context.state === 'suspended') await this.context.resume();
  }

  ensureTrack(trackId: string, parentId?: string): AnalyserNode {
    const existing = this.channels.get(trackId);
    if (existing) return existing.analyser;
    const gain = this.context.createGain();
    const analyser = this.context.createAnalyser();
    analyser.fftSize = 1024;
    gain.connect(analyser);
    analyser.connect(this.context.destination);
    this.channels.set(trackId, { gain, analyser, parentId });
    return analyser;
  }

  setMixes(mixes: Record<string, TrackMix>): void {
    for (const [trackId, channel] of this.channels) {
      const gain = channel.parentId
        ? playbackPathGain(trackId, channel.parentId, mixes)
        : trackGain(trackId, mixes);
      channel.gain.gain.setTargetAtTime(gain, this.context.currentTime, 0.015);
    }
  }

  analyserFor(trackId: string): AnalyserNode | undefined {
    return this.channels.get(trackId)?.analyser;
  }

  scheduleChord(trackId: string, frequencies: number[], when: number, duration: number): void {
    const channel = this.channels.get(trackId);
    if (!channel) return;
    for (const frequency of frequencies) {
      const oscillator = this.context.createOscillator();
      const envelope = this.context.createGain();
      const attack = Math.min(0.025, duration * 0.2);
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, when);
      envelope.gain.setValueAtTime(0.0001, when);
      envelope.gain.linearRampToValueAtTime(0.07, when + attack);
      envelope.gain.setValueAtTime(0.07, when + duration * 0.8);
      envelope.gain.linearRampToValueAtTime(0.0001, when + duration);
      oscillator.connect(envelope);
      envelope.connect(channel.gain);
      oscillator.start(when);
      oscillator.stop(when + duration);
      this.trackVoice(trackId, oscillator, envelope, when);
    }
  }

  scheduleClick(trackId: string, when: number, accented: boolean): void {
    const channel = this.channels.get(trackId);
    if (!channel) return;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(accented ? 1320 : 880, when);
    envelope.gain.setValueAtTime(0.0001, when);
    envelope.gain.linearRampToValueAtTime(accented ? 0.24 : 0.14, when + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + 0.065);
    oscillator.connect(envelope);
    envelope.connect(channel.gain);
    oscillator.start(when);
    oscillator.stop(when + 0.07);
    this.trackVoice(trackId, oscillator, envelope, when);
  }

  retimeChord(trackId: string, startsAt: number, endsAt: number): void {
    const voices = this.scheduledVoices.get(trackId);
    if (!voices) return;
    const now = this.context.currentTime;
    const end = Math.max(now + 0.025, endsAt);
    for (const voice of voices) {
      if (Math.abs(voice.startsAt - startsAt) > 0.001) continue;
      try {
        if (startsAt > now) {
          voice.envelope.gain.cancelScheduledValues(startsAt);
          voice.envelope.gain.setValueAtTime(0.0001, startsAt);
          voice.envelope.gain.linearRampToValueAtTime(0.07, startsAt + 0.025);
        } else {
          voice.envelope.gain.cancelAndHoldAtTime(now);
          voice.envelope.gain.setValueAtTime(0.07, now);
        }
        const releaseAt = Math.max(now, end - 0.025);
        voice.envelope.gain.setValueAtTime(0.07, releaseAt);
        voice.envelope.gain.linearRampToValueAtTime(0.0001, end);
        voice.oscillator.stop(end);
      } catch {
        continue;
      }
    }
  }

  stopTrack(trackId: string): void {
    const voices = this.scheduledVoices.get(trackId);
    if (!voices) return;
    const now = this.context.currentTime;
    for (const { oscillator, envelope, startsAt } of voices) {
      try {
        envelope.gain.cancelScheduledValues(now);
        if (startsAt > now) {
          oscillator.stop(now);
        } else {
          envelope.gain.setTargetAtTime(0.0001, now, 0.004);
          oscillator.stop(now + 0.025);
        }
      } catch {
        continue;
      }
    }
  }

  connectMediaElement(element: HTMLMediaElement, trackId: string, parentId: string): void {
    const channel = this.channels.get(trackId);
    if (!channel) return;
    this.mediaSource ??= this.context.createMediaElementSource(element);
    this.mediaSource.disconnect();
    this.mediaSource.connect(channel.gain);
    channel.parentId = parentId;
  }

  async close(): Promise<void> {
    if (this.context.state !== 'closed') await this.context.close();
  }

  private trackVoice(trackId: string, oscillator: OscillatorNode, envelope: GainNode, startsAt: number): void {
    let voices = this.scheduledVoices.get(trackId);
    if (!voices) {
      voices = new Set();
      this.scheduledVoices.set(trackId, voices);
    }
    const voice = { oscillator, envelope, startsAt };
    voices.add(voice);
    oscillator.addEventListener('ended', () => {
      voices?.delete(voice);
      if (voices?.size === 0) this.scheduledVoices.delete(trackId);
    }, { once: true });
  }
}
