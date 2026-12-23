import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import { Info, Volume2, VolumeX, X } from 'lucide-react';
import { BRAND_ASSETS, useAppStore } from '../data/appStore';
import { SoundEffect } from '../data/soundEngine';
import { CrownMinimalIcon, DiamondAccent } from './LuxuryIcons';

export const LUXURY_EASE = [0.22, 1, 0.36, 1] as const;

const ScrollItemParentContext = createContext<{
  inside: boolean;
  dir: 1 | -1;
}>({ inside: false, dir: -1 });

interface ScrollChoreographyProps {
  children: React.ReactNode;
  className?: string;
  exitDirection?: 'left' | 'right';
  variant?: 'section' | 'hero' | 'enterOnly';
  distanceY?: number;
  distanceX?: number;
}

function ScrollChoreographyActive({
  children,
  className = '',
  exitDirection = 'left',
  variant = 'section',
  distanceY = 58,
}: ScrollChoreographyProps) {
  const ref = useRef<HTMLDivElement>(null);
  const dir: 1 | -1 = exitDirection === 'right' ? 1 : -1;

  const { scrollYProgress } = useScroll({
    target: ref,
    offset:
      variant === 'hero'
        ? ['start start', 'end start']
        : variant === 'enterOnly'
        ? ['start 1.0', 'start 0.84']
        : ['start 0.98', 'end 0.02'],
  });

  // Direct 1:1 scroll binding — zero spring lag so fades appear and disappear right on time
  const heroOpacity = useTransform(scrollYProgress, [0, 0.06, 0.9, 1], [1, 1, 0, 0]);
  const heroX = useTransform(scrollYProgress, [0, 0.06, 0.96, 1], ['0vw', '0vw', `${dir * 115}vw`, `${dir * 115}vw`]);

  const sectionOpacity = useTransform(scrollYProgress, [0, 0.12, 0.58, 0.94, 1], [0, 1, 1, 0, 0]);
  const sectionY = useTransform(scrollYProgress, [0, 0.14, 1], [distanceY, 0, 0]);
  const sectionX = useTransform(
    scrollYProgress,
    [0, 0.56, 0.96, 1],
    ['0vw', '0vw', `${dir * 115}vw`, `${dir * 115}vw`]
  );

  const enterOpacity = useTransform(scrollYProgress, [0, 0.92], [0, 1]);
  const enterY = useTransform(scrollYProgress, [0, 0.92], [Math.round(distanceY * 0.72), 0]);

  const style =
    variant === 'hero'
      ? { opacity: heroOpacity, x: heroX }
      : variant === 'enterOnly'
      ? { opacity: enterOpacity, y: enterY }
      : { opacity: sectionOpacity, y: sectionY, x: sectionX };

  return (
    <motion.div
      ref={ref}
      style={style}
      className={`min-w-0 will-change-transform ${className}`}
    >
      {children}
    </motion.div>
  );
}

/**
 * Scroll-linked editorial choreography:
 * - Enters from bottom with an immediate vertical fade-in.
 * - Stays crisp in the reading zone.
 * - Exits completely off the side of the screen (±115vw) with horizontal fade-out.
 * Controlled by the in-app reduceMotion toggle without ever leaving an unhydrated useScroll ref.
 */
export function ScrollChoreography(props: ScrollChoreographyProps) {
  const { state } = useAppStore();
  const prefersReduced = state.accessibility.reduceMotion;

  if (prefersReduced) {
    return <div className={`min-w-0 ${props.className ?? ''}`}>{props.children}</div>;
  }

  return <ScrollChoreographyActive {...props} />;
}

interface ScrollItemProps {
  children: React.ReactNode;
  className?: string;
  kind?: 'card' | 'text' | 'value';
  exitDirection?: 'left' | 'right';
  index?: number;
  variant?: 'section' | 'hero' | 'enterOnly';
}

function ScrollItemActive({
  children,
  className = '',
  kind = 'card',
  exitDirection = 'left',
  index = 0,
  variant = 'section',
}: ScrollItemProps) {
  const ref = useRef<HTMLDivElement>(null);
  const parent = useContext(ScrollItemParentContext);
  const isNested = parent.inside;

  // Inherit parent direction when nested so inner text/values accelerate further off-screen instead of canceling out
  const ownDir: 1 | -1 = exitDirection === 'right' ? 1 : -1;
  const dir: 1 | -1 = isNested ? parent.dir : ownDir;

  // Vertical entrance distance (instant, decisive reveal)
  const enterY = isNested
    ? kind === 'value'
      ? 14
      : 20
    : kind === 'card'
    ? 60
    : kind === 'text'
    ? 38
    : 28;

  // Full off-screen lateral travel for top-level items; extra lead for nested items in same direction
  const exitVw = isNested
    ? kind === 'value'
      ? 26
      : kind === 'text'
      ? 16
      : 10
    : 115;

  const enterScale = kind === 'card' ? 0.96 : kind === 'value' ? 0.93 : 1;

  // Tight stagger so siblings peel away one after another without delaying entry
  const stagger = Math.min(index * 0.025, 0.1);

  const { scrollYProgress } = useScroll({
    target: ref,
    offset:
      variant === 'hero'
        ? ['start start', 'end start']
        : variant === 'enterOnly'
        ? ['start 1.0', 'start 0.84']
        : ['start 0.98', 'end 0.02'],
  });

  // Hero: visible immediately at scrollY=0, slides completely off-screen laterally as you scroll past
  const heroStart = Math.min(0.04 + stagger * 0.5, 0.16);
  const heroOpacity = useTransform(
    scrollYProgress,
    [0, heroStart, 0.88, 1],
    isNested ? [1, 1, 0.6, 0] : [1, 1, 0, 0]
  );
  const heroX = useTransform(
    scrollYProgress,
    [0, heroStart, 0.95, 1],
    ['0vw', '0vw', `${dir * exitVw}vw`, `${dir * exitVw}vw`]
  );
  const heroScale = useTransform(scrollYProgress, [0, heroStart, 1], [1, 1, kind === 'card' ? 0.95 : 1]);

  // Section: immediate vertical fade-in on enter, crisp reading zone, full off-screen horizontal exit on scroll
  const sInEnd = isNested ? Math.min(0.1 + stagger * 0.4, 0.14) : Math.min(0.12 + stagger * 0.4, 0.18);
  const sOutStart = Math.max((isNested ? 0.6 : 0.56) - stagger * 0.25, 0.48);

  const secOpacity = useTransform(
    scrollYProgress,
    [0, sInEnd, sOutStart, 0.94, 1],
    isNested ? [0.15, 1, 1, 0.45, 0] : [0, 1, 1, 0, 0]
  );
  const secY = useTransform(scrollYProgress, [0, sInEnd, 1], [enterY, 0, 0]);
  const secX = useTransform(
    scrollYProgress,
    [0, sOutStart, 0.96, 1],
    ['0vw', '0vw', `${dir * exitVw}vw`, `${dir * exitVw}vw`]
  );
  const secScale = useTransform(scrollYProgress, [0, sInEnd, 1], [enterScale, 1, 1]);

  // Bottom/enterOnly items: complete vertical fade-in immediately upon entering the viewport bottom
  const eOpacity = useTransform(scrollYProgress, [0, 0.88], [0, 1]);
  const eY = useTransform(scrollYProgress, [0, 0.88], [Math.round(enterY * 0.72), 0]);
  const eScale = useTransform(scrollYProgress, [0, 0.88], [enterScale, 1]);

  const style =
    variant === 'hero'
      ? { opacity: heroOpacity, x: heroX, scale: heroScale }
      : variant === 'enterOnly'
      ? { opacity: eOpacity, y: eY, scale: eScale }
      : { opacity: secOpacity, y: secY, x: secX, scale: secScale };

  return (
    <ScrollItemParentContext.Provider value={{ inside: true, dir }}>
      <motion.div
        ref={ref}
        style={style}
        className={`min-w-0 will-change-transform ${className}`}
      >
        {children}
      </motion.div>
    </ScrollItemParentContext.Provider>
  );
}

/**
 * Individual scroll-choreographed animation unit for cards, text blocks, and KPI values.
 * Enters immediately with vertical fade-in and exits completely off-screen laterally on scroll.
 */
export function ScrollItem(props: ScrollItemProps) {
  const { state } = useAppStore();
  if (state.accessibility.reduceMotion) {
    return <div className={`min-w-0 ${props.className ?? ''}`}>{props.children}</div>;
  }
  return <ScrollItemActive {...props} />;
}

/**
 * Editorial opacity-gradient fade-in reveal.
 * Uses a soft vertical gradient mask wipe + gentle rise so elements emerge like luxury print.
 */
export function GradientFade({
  children,
  className = '',
  delay = 0,
  duration = 0.72,
  y = 18,
  inView = false,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  y?: number;
  inView?: boolean;
}) {
  const hiddenMask =
    'linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 100%)';
  const visibleMask =
    'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 100%)';

  const initial = {
    opacity: 0,
    y,
    clipPath: 'inset(0% 0% 24% 0%)',
    WebkitMaskImage: hiddenMask,
    maskImage: hiddenMask,
  };
  const visible = {
    opacity: 1,
    y: 0,
    clipPath: 'inset(0% 0% 0% 0%)',
    WebkitMaskImage: visibleMask,
    maskImage: visibleMask,
  };

  if (inView) {
    return (
      <motion.div
        initial={initial}
        whileInView={visible}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration, delay, ease: LUXURY_EASE }}
        className={className}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={initial}
      animate={visible}
      transition={{ duration, delay, ease: LUXURY_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Hero headline rise revealed behind a clean horizontal overflow mask.
 */
export function MaskLine({
  children,
  delay = 0,
  duration = 0.78,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  className?: string;
}) {
  return (
    <span className={`block overflow-hidden ${className}`}>
      <motion.span
        initial={{ y: '105%', opacity: 0 }}
        animate={{ y: '0%', opacity: 1 }}
        transition={{ duration, delay, ease: LUXURY_EASE }}
        className="block"
      >
        {children}
      </motion.span>
    </span>
  );
}

/**
 * Editorial section heading with balanced alignment and optional right action.
 */
export function SectionHeader({
  eyebrow,
  title,
  description,
  action,
  className = '',
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between ${className}`}
    >
      <div className="max-w-2xl">
        <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.26em] text-[#E2C480]">
          <span className="h-px w-6 bg-[#E2C480]/70" />
          <span>{eyebrow}</span>
        </div>
        <h2 className="font-display mt-2.5 text-2xl font-bold tracking-[0.02em] text-[#F7F4EE] sm:text-3xl">
          {title}
        </h2>
        {description && (
          <p className="mt-2 text-sm leading-relaxed text-[#A09D96]">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function BrandCrest({
  size = 44,
  className = '',
  showSweep = false,
}: {
  size?: number;
  className?: string;
  showSweep?: boolean;
}) {
  const [err, setErr] = useState(false);

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl border border-[#E2C480]/30 bg-[#050506] shadow-[0_10px_28px_-14px_rgba(226,196,128,0.45)] ${className}`}
      style={{ width: size, height: size }}
    >
      {!err ? (
        <img
          src={BRAND_ASSETS.crest}
          alt="Brasão Roger's Barber"
          referrerPolicy="no-referrer"
          onError={() => setErr(true)}
          className="h-full w-full scale-[1.08] object-cover"
        />
      ) : (
        <div className="surface-gold-sheen flex h-full w-full items-center justify-center font-display text-sm font-bold text-[#050506]">
          RB
        </div>
      )}
      {showSweep && (
        <div
          aria-hidden="true"
          className="animate-crest-sweep pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#FFF7DE]/45 to-transparent"
        />
      )}
    </div>
  );
}

/**
 * Smoked obsidian card with subtle cursor-tracking champagne spotlight sheen.
 */
export function SpotlightCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mouseX = useMotionValue(-320);
  const mouseY = useMotionValue(-320);
  const background = useMotionTemplate`radial-gradient(300px circle at ${mouseX}px ${mouseY}px, rgba(226, 196, 128, 0.1), transparent 72%)`;

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    mouseX.set(e.clientX - rect.left);
    mouseY.set(e.clientY - rect.top);
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={() => {
        mouseX.set(-320);
        mouseY.set(-320);
      }}
      className={`surface-obsidian group relative overflow-hidden transition-colors duration-300 ${className}`}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

/**
 * Smooth animated numeric display for modern KPI counters.
 */
export function AnimatedNumber({
  value,
  format = (n) => String(Math.round(n)),
}: {
  value: number;
  format?: (n: number) => string;
}) {
  const spring = useSpring(0, { stiffness: 75, damping: 20, mass: 0.7 });
  const [display, setDisplay] = useState(format(value));

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  useEffect(() => {
    return spring.on('change', (latest) => {
      setDisplay(format(latest));
    });
  }, [spring, format]);

  return <span className="tabular-nums">{display}</span>;
}

export function StatusText({ status }: { status: string }) {
  const color =
    status === 'Confirmado' || status === 'Concluído'
      ? 'text-[#79CFA0]'
      : status === 'Recusado' || status === 'Cancelado'
      ? 'text-[#E97C72]'
      : status === 'Aguardando cliente'
      ? 'text-[#79BFE6]'
      : 'text-[#EBB85E]';

  return <span className={`text-xs font-semibold ${color}`}>{status}</span>;
}

export function EnvironmentNote({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-[#0E0E11]/90 p-4 text-xs leading-relaxed text-[#A09D96]">
      <Info size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[#E2C480]" />
      <p>{text}</p>
    </div>
  );
}

export function LuxuryIntro({ children }: { children: React.ReactNode }) {
  const { state, sfx } = useAppStore();
  const [visible, setVisible] = useState(() => !state.accessibility.reduceMotion);

  const dismiss = () => {
    if (state.accessibility.soundEnabled) {
      sfx('switch');
    }
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setVisible(false), 2100);
    return () => window.clearTimeout(timer);
    // Run only once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {children}
      <AnimatePresence>
        {visible && (
          <motion.div
            key="luxury-intro"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65, ease: LUXURY_EASE }}
            onClick={dismiss}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#050506] px-6"
          >
            {/* Subtle obsidian radial wash */}
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 0.85, scale: 1.12 }}
              transition={{ duration: 1.6, ease: LUXURY_EASE }}
              className="pointer-events-none absolute h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(226,196,128,0.14)_0%,rgba(226,196,128,0.03)_48%,transparent_72%)]"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 14, clipPath: 'inset(0% 0% 35% 0%)' }}
              animate={{ opacity: 1, scale: 1, y: 0, clipPath: 'inset(0% 0% 0% 0%)' }}
              transition={{ duration: 0.95, ease: LUXURY_EASE }}
              className="relative"
            >
              <BrandCrest
                size={136}
                showSweep
                className="rounded-[26px] border-[#E2C480]/45 shadow-[0_32px_80px_-20px_rgba(226,196,128,0.28)]"
              />
            </motion.div>

            <motion.div
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{ duration: 0.85, delay: 0.28, ease: LUXURY_EASE }}
              className="mt-7 flex items-center gap-3"
            >
              <span className="h-px w-12 bg-gradient-to-r from-transparent to-[#E2C480]/70" />
              <DiamondAccent size={7} className="text-[#E2C480]" />
              <span className="h-px w-12 bg-gradient-to-l from-transparent to-[#E2C480]/70" />
            </motion.div>

            <div className="mt-4 overflow-hidden">
              <motion.h1
                initial={{ y: '105%', opacity: 0 }}
                animate={{ y: '0%', opacity: 1 }}
                transition={{ duration: 0.88, delay: 0.24, ease: LUXURY_EASE }}
                className="font-display text-center text-2xl font-bold tracking-[0.2em] text-[#F7E4B4] sm:text-3xl"
              >
                ROGER&apos;S BARBER
              </motion.h1>
            </div>

            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.72, delay: 0.48, ease: LUXURY_EASE }}
              className="mt-2.5 text-center text-[11px] font-medium uppercase tracking-[0.28em] text-[#A09D96]"
            >
              Black Gold Luxury Experience
            </motion.p>

            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.68 }}
              onClick={(e) => {
                e.stopPropagation();
                dismiss();
              }}
              className="relative z-10 mt-9 min-h-[40px] cursor-pointer px-4 text-xs font-medium tracking-[0.14em] text-[#A09D96] transition-colors hover:text-[#F7E4B4]"
            >
              Entrar agora
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

const SOUND_SAMPLES: { id: SoundEffect; label: string }[] = [
  { id: 'tap', label: 'Toque' },
  { id: 'switch', label: 'Navegação' },
  { id: 'confirm', label: 'Confirmação' },
  { id: 'notify', label: 'Notificação' },
  { id: 'intro', label: 'Abertura' },
];

export function PreferencesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { state, updateAccessibility, sfx } = useAppStore();
  const { soundEnabled, soundVolume, reduceMotion } = state.accessibility;
  const [lastPlayed, setLastPlayed] = useState<SoundEffect | null>(null);

  const testSound = (id: SoundEffect) => {
    sfx(id);
    setLastPlayed(id);
    window.setTimeout(() => {
      setLastPlayed((curr) => (curr === id ? null : curr));
    }, 650);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="prefs-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={onClose}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <motion.div
            key="prefs-panel"
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.32, ease: LUXURY_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="surface-obsidian w-full max-w-md rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div className="flex items-center gap-2.5">
                <CrownMinimalIcon size={19} className="text-[#E2C480]" />
                <h2 className="font-display text-lg font-bold text-[#F7E4B4]">
                  Som e Experiência
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar preferências"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#A09D96] transition-colors hover:bg-[#1D1D22] hover:text-[#F7F4EE]"
              >
                <X size={19} strokeWidth={1.5} />
              </button>
            </div>

            <div className="mt-5 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {soundEnabled ? (
                    <Volume2 size={19} strokeWidth={1.5} className="text-[#E2C480]" />
                  ) : (
                    <VolumeX size={19} strokeWidth={1.5} className="text-[#A09D96]" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-[#F7F4EE]">
                      Efeitos sonoros
                    </div>
                    <div className="text-xs text-[#A09D96]">
                      Feedback tátil ao tocar, navegar e receber avisos
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundEnabled;
                    updateAccessibility({ soundEnabled: next });
                    if (next) sfx('switch');
                  }}
                  className={`min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-lg border px-4 text-xs font-semibold transition-colors ${
                    soundEnabled
                      ? 'border-[#E2C480] bg-[#E2C480] text-[#050506]'
                      : 'border-white/[0.1] bg-[#151519] text-[#A09D96]'
                  }`}
                >
                  {soundEnabled ? 'Ativo' : 'Silenciado'}
                </button>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#A09D96]">Volume</span>
                  <span className="tabular-nums font-semibold text-[#F7E4B4]">
                    {Math.round(soundVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(soundVolume * 100)}
                  disabled={!soundEnabled}
                  onChange={(e) => {
                    updateAccessibility({ soundVolume: Number(e.target.value) / 100 });
                  }}
                  onMouseUp={() => sfx('tap')}
                  onTouchEnd={() => sfx('tap')}
                  className="luxury-slider w-full cursor-pointer disabled:opacity-40"
                />

                <div className="pt-1">
                  <p className="mb-2 text-[11px] text-[#A09D96]">
                    Clique para testar agora (o navegador ativa o áudio no primeiro toque):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SOUND_SAMPLES.map((s) => {
                      const active = lastPlayed === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          disabled={!soundEnabled}
                          onClick={() => testSound(s.id)}
                          className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                            active
                              ? 'border-[#F7E4B4] bg-[#E2C480] text-[#050506]'
                              : 'border-white/[0.1] bg-[#151519] text-[#F7E4B4] hover:border-[#E2C480]/70'
                          }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-white/[0.08] pt-5">
                <div>
                  <div className="text-sm font-semibold text-[#F7F4EE]">
                    Reduzir animações
                  </div>
                  <div className="text-xs text-[#A09D96]">
                    Ative para maior conforto ou aparelhos modestos
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    sfx('tap');
                    updateAccessibility({ reduceMotion: !reduceMotion });
                  }}
                  className={`min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-lg border px-4 text-xs font-semibold transition-colors ${
                    reduceMotion
                      ? 'border-[#E2C480] bg-[#E2C480] text-[#050506]'
                      : 'border-white/[0.1] bg-[#151519] text-[#A09D96]'
                  }`}
                >
                  {reduceMotion ? 'Ativo' : 'Fluido'}
                </button>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  sfx('confirm');
                  onClose();
                }}
                className="btn-gold-luxury min-h-[44px] cursor-pointer rounded-xl px-6 text-sm font-bold"
              >
                Concluir
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
