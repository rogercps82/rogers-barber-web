/**
 * High-clarity modern luxury Web Audio API engine for Roger's Barber.
 * Fixes suspended AudioContext on user gestures and uses a DynamicsCompressor
 * so every sound is rich, clearly audible on phone/laptop speakers, and never clips.
 */

export type SoundEffect = 'tap' | 'switch' | 'confirm' | 'notify' | 'error' | 'intro';

let audioCtx: AudioContext | null = null;
let compressor: DynamicsCompressorNode | null = null;
let masterGain: GainNode | null = null;
let unlockBound = false;
let lastTapAt = 0;

function ensureGraph(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!audioCtx) {
    audioCtx = new Ctx();
    compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.12;

    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.75;

    compressor.connect(masterGain);
    masterGain.connect(audioCtx.destination);
  }
  return audioCtx;
}

/**
 * Call once at app startup so the very first tap/click/keydown unlocks Web Audio
 * cleanly in Chrome, Safari, Edge, Firefox, and Android WebView.
 */
export function initAudioUnlock(): void {
  if (typeof window === 'undefined' || unlockBound) return;
  unlockBound = true;

  const detach = () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('click', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };

  const unlock = () => {
    const ctx = ensureGraph();
    if (!ctx) return;
    const playSilentWake = () => {
      try {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      } catch {
        // Ignore
      }
    };

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          playSilentWake();
          if (ctx.state === 'running') detach();
        })
        .catch(() => {});
    } else if (ctx.state === 'running') {
      playSilentWake();
      detach();
    }
  };

  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('click', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

function scheduleTone(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    freq: number;
    endFreq?: number;
    start: number;
    attack?: number;
    duration: number;
    gain: number;
    type?: OscillatorType;
    detune?: number;
    filterFreq?: number;
  }
) {
  const osc = ctx.createOscillator();
  const vGain = ctx.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freq, opts.start);
  if (opts.detune) osc.detune.setValueAtTime(opts.detune, opts.start);
  if (opts.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.endFreq),
      opts.start + opts.duration
    );
  }

  const attack = opts.attack ?? 0.008;
  vGain.gain.setValueAtTime(0.0001, opts.start);
  vGain.gain.linearRampToValueAtTime(opts.gain, opts.start + attack);
  vGain.gain.exponentialRampToValueAtTime(0.0001, opts.start + opts.duration);

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, opts.start);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(320, opts.filterFreq * 0.45),
      opts.start + opts.duration
    );
    osc.connect(filter);
    filter.connect(vGain);
  } else {
    osc.connect(vGain);
  }

  vGain.connect(dest);
  osc.start(opts.start);
  osc.stop(opts.start + opts.duration + 0.05);
}

function renderEffect(
  ctx: AudioContext,
  dest: AudioNode,
  effect: SoundEffect,
  volume: number
) {
  // Clearly audible curve: 50% slider ≈ strong crisp feedback, 100% ≈ full luxury chime
  const v = Math.max(0.05, Math.min(1, volume));
  const t = ctx.currentTime + 0.01;

  switch (effect) {
    case 'tap': {
      // Crisp, velvety modern tactile click
      scheduleTone(ctx, dest, {
        freq: 620,
        endFreq: 190,
        start: t,
        attack: 0.003,
        duration: 0.075,
        gain: 0.48 * v,
        type: 'triangle',
        filterFreq: 2600,
      });
      scheduleTone(ctx, dest, {
        freq: 1480,
        endFreq: 960,
        start: t,
        attack: 0.002,
        duration: 0.05,
        gain: 0.22 * v,
        type: 'sine',
      });
      break;
    }

    case 'switch': {
      // Smooth modern magnetic navigation detent
      scheduleTone(ctx, dest, {
        freq: 440,
        endFreq: 260,
        start: t,
        attack: 0.004,
        duration: 0.07,
        gain: 0.4 * v,
        type: 'triangle',
        filterFreq: 2200,
      });
      scheduleTone(ctx, dest, {
        freq: 880,
        start: t + 0.025,
        attack: 0.006,
        duration: 0.14,
        gain: 0.28 * v,
        type: 'sine',
      });
      break;
    }

    case 'confirm': {
      // Luminous warm major-9th arpeggio (clear & unmistakably luxurious)
      const notes = [523.25, 659.25, 783.99, 1174.66]; // C5 - E5 - G5 - D6
      notes.forEach((freq, i) => {
        const offset = i * 0.055;
        scheduleTone(ctx, dest, {
          freq,
          start: t + offset,
          attack: 0.01,
          duration: 0.48,
          gain: (0.34 - i * 0.04) * v,
          type: 'sine',
          detune: i % 2 === 0 ? -2 : 2,
        });
        scheduleTone(ctx, dest, {
          freq: freq * 2,
          start: t + offset,
          attack: 0.008,
          duration: 0.22,
          gain: 0.1 * v,
          type: 'triangle',
        });
      });
      break;
    }

    case 'notify': {
      // Crisp crystalline luxury bell + subtle echo
      scheduleTone(ctx, dest, {
        freq: 783.99, // G5
        start: t,
        attack: 0.006,
        duration: 0.32,
        gain: 0.42 * v,
        type: 'sine',
      });
      scheduleTone(ctx, dest, {
        freq: 1046.5, // C6
        start: t + 0.095,
        attack: 0.006,
        duration: 0.52,
        gain: 0.48 * v,
        type: 'sine',
      });
      scheduleTone(ctx, dest, {
        freq: 1046.5,
        start: t + 0.28,
        attack: 0.01,
        duration: 0.36,
        gain: 0.16 * v,
        type: 'sine',
      });
      break;
    }

    case 'error': {
      // Soft modern velvet double pulse
      [0, 0.12].forEach((offset, idx) => {
        scheduleTone(ctx, dest, {
          freq: idx === 0 ? 240 : 196,
          endFreq: idx === 0 ? 185 : 150,
          start: t + offset,
          attack: 0.008,
          duration: 0.14,
          gain: 0.48 * v,
          type: 'triangle',
          filterFreq: 900,
        });
      });
      break;
    }

    case 'intro': {
      // Deep obsidian bass bloom + warm champagne chord
      scheduleTone(ctx, dest, {
        freq: 98.0, // G2 (audible even on small laptop/phone speakers)
        start: t,
        attack: 0.16,
        duration: 1.15,
        gain: 0.42 * v,
        type: 'triangle',
        filterFreq: 420,
      });
      const chord = [261.63, 392.0, 493.88, 587.33, 783.99];
      chord.forEach((freq, i) => {
        scheduleTone(ctx, dest, {
          freq,
          start: t + 0.07 + i * 0.065,
          attack: 0.14,
          duration: 1.1,
          gain: (0.24 - i * 0.02) * v,
          type: 'sine',
          detune: (i - 2) * 2.5,
        });
      });
      break;
    }
  }
}

export function playSound(
  effect: SoundEffect,
  options: { muted: boolean; volume: number }
): void {
  if (options.muted || options.volume <= 0) return;

  const nowMs = Date.now();
  if ((effect === 'tap' || effect === 'switch') && nowMs - lastTapAt < 40) return;
  lastTapAt = nowMs;

  const ctx = ensureGraph();
  if (!ctx || !compressor) return;

  const run = () => {
    try {
      renderEffect(ctx, compressor!, effect, options.volume);
    } catch {
      // Ignore audio errors
    }
  };

  if (ctx.state === 'running') {
    run();
  } else {
    // Wait for browser resume BEFORE scheduling tones so audio is never swallowed
    ctx
      .resume()
      .then(run)
      .catch(() => {});
  }
}
