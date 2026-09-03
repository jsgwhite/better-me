/**
 * Meditation sound bed + bell — synthesised with the Web Audio API, no audio
 * files. White / pink / brown noise, a wind bed (brown noise under a slowly
 * swept lowpass), and a singing-bowl bell (a few inharmonic sine partials with
 * long exponential decays) for the start, phase changes, and the end.
 *
 * The pure sample/partial maths is unit-tested; the `MeditationAudio` class
 * needs a real `AudioContext` (a user gesture unlocks it) and is smoke-tested
 * in the browser. Every method no-ops when Web Audio is unavailable.
 */

export type SoundBed = "none" | "white" | "pink" | "brown" | "wind";

export const SOUND_BEDS: { id: SoundBed; label: string }[] = [
  { id: "none", label: "Silence" },
  { id: "white", label: "White noise" },
  { id: "pink", label: "Pink noise" },
  { id: "brown", label: "Brown noise" },
  { id: "wind", label: "Wind" },
];

type NoiseColor = "white" | "pink" | "brown";

/**
 * Fill a buffer with one noise colour, samples in roughly [-1, 1]. Pure.
 * pink: Paul Kellet's economical approximation. brown: a leaky integrator.
 */
export function fillNoise(buf: Float32Array, color: NoiseColor): void {
  if (color === "white") {
    for (let i = 0; i < buf.length; i++) buf[i] = Math.random() * 2 - 1;
    return;
  }
  if (color === "brown") {
    let last = 0;
    for (let i = 0; i < buf.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      buf[i] = Math.max(-1, Math.min(1, last * 3.5));
    }
    return;
  }
  // pink
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < buf.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    buf[i] = Math.max(-1, Math.min(1, out * 0.11));
  }
}

export interface BellPartial {
  freq: number;
  gain: number;
  /** seconds to near-silence */
  decay: number;
}

/**
 * Inharmonic partials for a singing-bowl-ish strike. Higher partials are
 * quieter and shorter, which is what makes a struck-metal timbre. Pure.
 */
export function bellPartials(fundamental = 210): BellPartial[] {
  const ratios = [1, 2.76, 5.4, 8.93, 13.34];
  return ratios.map((r, i) => ({
    freq: fundamental * r,
    gain: 0.5 / (i + 1),
    decay: 6 / (i + 1) + 1,
  }));
}

type Ctx = AudioContext;

function makeContext(): Ctx | null {
  if (typeof window === "undefined") return null;
  const C =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  return C ? new C() : null;
}

export class MeditationAudio {
  private ctx: Ctx | null = null;
  private bedNodes: AudioNode[] = [];
  private bedGain: GainNode | null = null;
  private bedVolume = 0.5;

  /** Must be called from a user gesture so the browser unlocks audio. */
  async start(bed: SoundBed): Promise<void> {
    if (!this.ctx) this.ctx = makeContext();
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === "suspended") await ctx.resume();
    this.stopBed();
    if (bed === "none") return;

    const gain = ctx.createGain();
    gain.gain.value = this.bedVolume;
    gain.connect(ctx.destination);
    this.bedGain = gain;

    const color: NoiseColor = bed === "wind" ? "brown" : bed;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    fillNoise(buf.getChannelData(0), color);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    if (bed === "wind") {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 500;
      filter.Q.value = 0.7;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.08;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 320;
      lfo.connect(lfoGain).connect(filter.frequency);
      lfo.start();
      src.connect(filter).connect(gain);
      this.bedNodes.push(src, filter, lfo, lfoGain);
    } else {
      src.connect(gain);
      this.bedNodes.push(src);
    }
    src.start();
  }

  stopBed(): void {
    for (const n of this.bedNodes) {
      try {
        (n as OscillatorNode | AudioBufferSourceNode).stop?.();
      } catch {
        /* already stopped */
      }
      try {
        n.disconnect();
      } catch {
        /* noop */
      }
    }
    this.bedNodes = [];
    this.bedGain?.disconnect();
    this.bedGain = null;
  }

  setBedVolume(v: number): void {
    this.bedVolume = Math.max(0, Math.min(1, v));
    if (this.bedGain && this.ctx) {
      this.bedGain.gain.setTargetAtTime(
        this.bedVolume,
        this.ctx.currentTime,
        0.05,
      );
    }
  }

  /** One bell strike. */
  bell(fundamental = 210): void {
    if (!this.ctx) this.ctx = makeContext();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const p of bellPartials(fundamental)) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = p.freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(p.gain, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + p.decay + 0.1);
    }
  }

  async close(): Promise<void> {
    this.stopBed();
    try {
      await this.ctx?.close();
    } catch {
      /* noop */
    }
    this.ctx = null;
  }
}
