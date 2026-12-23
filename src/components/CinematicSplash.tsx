import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Volume2, VolumeX } from 'lucide-react';
import { BRAND_ASSETS, useAppStore } from '../data/appStore';
import { DiamondAccent } from './LuxuryIcons';
import { LUXURY_EASE } from './LuxuryUI';

interface SmokePuff {
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  alpha: number;
  hue: 'obsidian' | 'champagne';
  phase: number;
}

interface GoldParticle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  driftX: number;
  depth: 0 | 1 | 2;
  twinklePhase: number;
  baseAlpha: number;
}

/**
 * Lightweight, mobile-optimized volumetric smoke + multi-depth golden dust canvas.
 * Caps DPR and particle count for smooth playback on modest Android devices.
 * Gracefully degrades to static CSS mist when Canvas 2D is unavailable or reduced motion is active.
 */
function VolumetricAtmosphere({ reduced }: { reduced: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallbackOnly, setFallbackOnly] = useState(false);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      setFallbackOnly(true);
      return;
    }

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const isSmall = width < 640;

    // Pre-baked soft radial puff sprites for cheap GPU-friendly compositing
    const createPuffSprite = (colorInner: string, colorMid: string) => {
      const sprite = document.createElement('canvas');
      sprite.width = 256;
      sprite.height = 256;
      const sctx = sprite.getContext('2d');
      if (sctx) {
        const g = sctx.createRadialGradient(128, 128, 8, 128, 128, 124);
        g.addColorStop(0, colorInner);
        g.addColorStop(0.42, colorMid);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, 256, 256);
      }
      return sprite;
    };

    const smokeObsidian = createPuffSprite(
      'rgba(185, 178, 165, 0.22)',
      'rgba(92, 86, 76, 0.08)'
    );
    const smokeChampagne = createPuffSprite(
      'rgba(226, 196, 128, 0.2)',
      'rgba(155, 122, 58, 0.065)'
    );

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const puffCount = isSmall ? 11 : 16;
    const puffs: SmokePuff[] = Array.from({ length: puffCount }, (_, i) => ({
      x: (i / puffCount) * width + (Math.random() - 0.5) * width * 0.25,
      y: height * (0.28 + Math.random() * 0.68),
      radius: (isSmall ? 190 : 280) + Math.random() * (isSmall ? 140 : 220),
      vx: (i % 2 === 0 ? 1 : -1) * (12 + Math.random() * 14),
      vy: -3 - Math.random() * 6,
      alpha: 0.22 + Math.random() * 0.26,
      hue: i % 3 === 0 ? 'champagne' : 'obsidian',
      phase: Math.random() * Math.PI * 2,
    }));

    const particleCount = isSmall ? 24 : 42;
    const particles: GoldParticle[] = Array.from({ length: particleCount }, (_, i) => {
      const depth = (i % 3) as 0 | 1 | 2;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        size: depth === 0 ? 1.1 + Math.random() * 0.9 : depth === 1 ? 1.8 + Math.random() * 1.1 : 2.8 + Math.random() * 1.7,
        speedY: depth === 0 ? 8 + Math.random() * 6 : depth === 1 ? 15 + Math.random() * 10 : 24 + Math.random() * 14,
        driftX: (Math.random() - 0.5) * (depth === 2 ? 18 : 10),
        depth,
        twinklePhase: Math.random() * Math.PI * 2,
        baseAlpha: depth === 0 ? 0.28 : depth === 1 ? 0.5 : 0.72,
      };
    });

    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      // 1. Volumetric smoke wisps
      ctx.globalCompositeOperation = 'screen';
      for (const p of puffs) {
        p.phase += dt * 0.35;
        p.x += (p.vx + Math.sin(p.phase) * 8) * dt;
        p.y += (p.vy + Math.cos(p.phase * 0.7) * 3) * dt;

        if (p.x - p.radius > width + 80) p.x = -p.radius;
        if (p.x + p.radius < -80) p.x = width + p.radius;
        if (p.y + p.radius < -40) p.y = height + p.radius * 0.4;

        ctx.globalAlpha = p.alpha * (0.85 + 0.15 * Math.sin(p.phase));
        const sprite = p.hue === 'champagne' ? smokeChampagne : smokeObsidian;
        const size = p.radius * 2;
        ctx.drawImage(sprite, p.x - p.radius, p.y - p.radius, size, size);
      }

      // 2. Multi-depth golden particles
      for (const pt of particles) {
        pt.twinklePhase += dt * (1.2 + pt.depth * 0.5);
        pt.y -= pt.speedY * dt;
        pt.x += (pt.driftX + Math.sin(pt.twinklePhase * 0.45) * 6) * dt;

        if (pt.y < -20) {
          pt.y = height + 20;
          pt.x = Math.random() * width;
        }
        if (pt.x < -20) pt.x = width + 20;
        if (pt.x > width + 20) pt.x = -20;

        const alpha = pt.baseAlpha * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(pt.twinklePhase)));
        const r = pt.size * (pt.depth === 2 ? 2.4 : 1.8);
        const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
        grad.addColorStop(0, `rgba(255, 240, 196, ${alpha})`);
        grad.addColorStop(0.4, `rgba(226, 196, 128, ${alpha * 0.6})`);
        grad.addColorStop(1, 'rgba(226, 196, 128, 0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    window.addEventListener('resize', resize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [reduced]);

  if (reduced || fallbackOnly) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_45%_at_50%_75%,rgba(226,196,128,0.14)_0%,transparent_70%)]"
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

interface CinematicSplashProps {
  onComplete: () => void;
}

export function CinematicSplash({ onComplete }: CinematicSplashProps) {
  const { state, updateAccessibility, sfx } = useAppStore();
  const { reduceMotion, soundEnabled, soundVolume } = state.accessibility;
  const [volumeOpen, setVolumeOpen] = useState(false);

  useEffect(() => {
    const duration = reduceMotion ? 2200 : 4800;
    const timer = window.setTimeout(onComplete, duration);
    return () => window.clearTimeout(timer);
  }, [onComplete, reduceMotion]);

  const handleToggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !soundEnabled;
    updateAccessibility({ soundEnabled: next });
    if (next) {
      // Respect browser autoplay policy: plays strictly on explicit user tap
      window.setTimeout(() => sfx('intro'), 20);
    }
  };

  return (
    <motion.div
      key="cinematic-splash"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.03 }}
      transition={{ duration: reduceMotion ? 0.25 : 0.72, ease: LUXURY_EASE }}
      onClick={() => {
        if (soundEnabled) sfx('intro');
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#040405] px-5"
    >
      {/* Subtle brushed-obsidian surface texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 85% 65% at 50% 42%, rgba(28, 25, 20, 0.9) 0%, #050506 62%, #020203 100%)',
        }}
      />

      {/* Golden Horizon Sunrise */}
      <motion.div
        aria-hidden="true"
        initial={reduceMotion ? { opacity: 0.7 } : { opacity: 0, y: 48, scale: 0.85 }}
        animate={{ opacity: 0.9, y: 0, scale: 1.08 }}
        transition={{ duration: reduceMotion ? 0.2 : 2.8, ease: LUXURY_EASE }}
        className="pointer-events-none absolute inset-x-[-20%] bottom-[-22%] h-[58vh]"
        style={{
          background:
            'radial-gradient(50% 100% at 50% 100%, rgba(247, 228, 180, 0.22) 0%, rgba(226, 196, 128, 0.1) 34%, rgba(184, 146, 70, 0.03) 58%, transparent 78%)',
        }}
      />

      {/* Fine horizontal horizon glint line */}
      <motion.div
        aria-hidden="true"
        initial={reduceMotion ? { opacity: 0.5, scaleX: 1 } : { opacity: 0, scaleX: 0.08 }}
        animate={{ opacity: 0.55, scaleX: 1 }}
        transition={{ duration: reduceMotion ? 0.2 : 2.2, delay: 0.25, ease: LUXURY_EASE }}
        className="pointer-events-none absolute bottom-[19%] h-px w-[min(86vw,780px)] bg-gradient-to-r from-transparent via-[#F7E4B4]/65 to-transparent"
      />

      {/* Cinematic diagonal volumetric light beams */}
      {!reduceMotion && (
        <>
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, x: -90, rotate: -26 }}
            animate={{ opacity: [0, 0.22, 0.12], x: [0, 35, 10] }}
            transition={{ duration: 4.2, ease: LUXURY_EASE }}
            className="pointer-events-none absolute top-[-30%] left-[8%] h-[150vh] w-[22vw] max-w-[280px] blur-2xl"
            style={{
              background:
                'linear-gradient(180deg, rgba(247,228,180,0.45) 0%, rgba(226,196,128,0.08) 55%, transparent 100%)',
            }}
          />
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, x: 90, rotate: 24 }}
            animate={{ opacity: [0, 0.18, 0.1], x: [0, -30, -8] }}
            transition={{ duration: 4.5, delay: 0.2, ease: LUXURY_EASE }}
            className="pointer-events-none absolute top-[-30%] right-[10%] h-[150vh] w-[20vw] max-w-[260px] blur-2xl"
            style={{
              background:
                'linear-gradient(180deg, rgba(247,228,180,0.38) 0%, rgba(226,196,128,0.07) 52%, transparent 100%)',
            }}
          />
        </>
      )}

      {/* Volumetric Smoke & Multi-depth Golden Particles Canvas */}
      <VolumetricAtmosphere reduced={reduceMotion} />

      {/* Top-right compact audio control */}
      <div
        className="absolute right-4 top-4 z-20 flex items-center gap-2 sm:right-6 sm:top-6"
        onClick={(e) => e.stopPropagation()}
      >
        <AnimatePresence>
          {volumeOpen && soundEnabled && (
            <motion.div
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2 }}
              className="flex items-center gap-2 rounded-xl border border-white/[0.1] bg-[#0B0B0D]/85 px-3 py-2 backdrop-blur-md"
            >
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(soundVolume * 100)}
                onChange={(e) =>
                  updateAccessibility({ soundVolume: Number(e.target.value) / 100 })
                }
                aria-label="Volume dos efeitos sonoros"
                className="luxury-slider w-20 cursor-pointer"
              />
              <span className="w-8 text-right text-[11px] font-semibold text-[#F7E4B4] tabular-nums">
                {Math.round(soundVolume * 100)}%
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setVolumeOpen((v) => !v)}
          className="hidden min-h-[44px] cursor-pointer items-center rounded-xl border border-white/[0.1] bg-[#0B0B0D]/75 px-3 text-xs font-medium text-[#C8C4BC] backdrop-blur-md transition-colors hover:border-[#E2C480]/55 hover:text-[#F7E4B4] sm:inline-flex"
        >
          Volume
        </button>

        <button
          type="button"
          onClick={handleToggleSound}
          aria-label={soundEnabled ? 'Silenciar abertura' : 'Ativar som da abertura'}
          className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-white/[0.12] bg-[#0B0B0D]/75 text-[#E2C480] backdrop-blur-md transition-colors hover:border-[#E2C480]"
        >
          {soundEnabled ? <Volume2 size={18} strokeWidth={1.6} /> : <VolumeX size={18} strokeWidth={1.6} className="text-[#A09D96]" />}
        </button>
      </div>

      {/* Central 3D Metallic RB Crest */}
      <div className="relative z-10 flex flex-col items-center">
        <div className="relative [perspective:900px]">
          {/* Dynamic golden rim halo behind emblem */}
          <motion.div
            aria-hidden="true"
            initial={reduceMotion ? { opacity: 0.45 } : { opacity: 0, scale: 0.6 }}
            animate={reduceMotion ? { opacity: 0.45 } : { opacity: [0, 0.72, 0.45], scale: [0.65, 1.16, 1.04] }}
            transition={{ duration: reduceMotion ? 0.2 : 2.6, ease: LUXURY_EASE }}
            className="pointer-events-none absolute -inset-10 rounded-full blur-2xl"
            style={{
              background:
                'radial-gradient(circle, rgba(247,228,180,0.34) 0%, rgba(226,196,128,0.12) 45%, transparent 72%)',
            }}
          />

          <motion.div
            initial={
              reduceMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.78, rotateX: 16, rotateY: -12, y: 24 }
            }
            animate={
              reduceMotion
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, rotateX: 0, rotateY: 0, y: 0 }
            }
            transition={{ duration: reduceMotion ? 0.2 : 1.5, ease: LUXURY_EASE }}
            className="relative overflow-hidden rounded-[30px] p-[2px] shadow-[0_38px_100px_-18px_rgba(226,196,128,0.38),0_20px_50px_rgba(0,0,0,0.95)]"
            style={{
              background:
                'linear-gradient(145deg, #F9E8BC 0%, #B89246 32%, #47381B 52%, #E2C480 80%, #FFF1C9 100%)',
            }}
          >
            <div className="relative h-36 w-36 overflow-hidden rounded-[28px] bg-[#08080A] sm:h-44 sm:w-44">
              <img
                src={BRAND_ASSETS.crest}
                alt="Brasão oficial Roger's Barber"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              {/* Specular light sweep across metallic crest */}
              {!reduceMotion && (
                <motion.div
                  aria-hidden="true"
                  initial={{ x: '-140%', opacity: 0 }}
                  animate={{ x: '200%', opacity: [0, 0.9, 0] }}
                  transition={{ duration: 1.55, delay: 0.65, ease: LUXURY_EASE }}
                  className="pointer-events-none absolute inset-y-[-20%] w-1/2 -skew-x-[22deg] bg-gradient-to-r from-transparent via-white/45 to-transparent"
                />
              )}
            </div>

            {/* Secondary subtle edge gleam */}
            {!reduceMotion && (
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.75, 0.28] }}
                transition={{ duration: 2.2, delay: 0.9, ease: LUXURY_EASE }}
                className="pointer-events-none absolute inset-0 rounded-[30px] ring-1 ring-inset ring-[#FFF2CC]/60"
              />
            )}
          </motion.div>
        </div>

        {/* Ornamental divider */}
        <motion.div
          initial={reduceMotion ? { opacity: 1 } : { scaleX: 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{ duration: reduceMotion ? 0.2 : 1.05, delay: reduceMotion ? 0 : 0.7, ease: LUXURY_EASE }}
          className="mt-8 flex items-center gap-3.5"
        >
          <span className="h-px w-14 bg-gradient-to-r from-transparent to-[#E2C480]/80 sm:w-20" />
          <DiamondAccent size={8} className="text-[#F7E4B4]" />
          <span className="h-px w-14 bg-gradient-to-l from-transparent to-[#E2C480]/80 sm:w-20" />
        </motion.div>

        {/* Brand wordmark */}
        <div className="mt-5 overflow-hidden">
          <motion.h1
            initial={reduceMotion ? { opacity: 1 } : { y: '110%', opacity: 0 }}
            animate={{ y: '0%', opacity: 1 }}
            transition={{ duration: reduceMotion ? 0.2 : 1.0, delay: reduceMotion ? 0 : 0.62, ease: LUXURY_EASE }}
            className="font-display text-center text-[clamp(1.65rem,6.5vw,2.75rem)] font-bold tracking-[0.2em] text-[#F7E4B4] [text-wrap:balance]"
          >
            ROGER&apos;S BARBER
          </motion.h1>
        </div>

        <motion.p
          initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0.2 : 0.85, delay: reduceMotion ? 0 : 0.98, ease: LUXURY_EASE }}
          className="mt-2.5 text-center text-[11px] font-medium uppercase tracking-[0.28em] text-[#C8C4BC] sm:text-xs"
        >
          Alta Barbearia · Experiência Exclusiva
        </motion.p>

        {/* Primary enter button */}
        <motion.button
          type="button"
          initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0.2 : 0.75, delay: reduceMotion ? 0 : 1.35, ease: LUXURY_EASE }}
          onClick={(e) => {
            e.stopPropagation();
            sfx('switch');
            onComplete();
          }}
          className="btn-gold-luxury mt-10 inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-xl px-7 text-xs font-bold uppercase tracking-[0.16em]"
        >
          Acessar Roger&apos;s Barber
          <ArrowRight size={15} strokeWidth={2} />
        </motion.button>
      </div>
    </motion.div>
  );
}
