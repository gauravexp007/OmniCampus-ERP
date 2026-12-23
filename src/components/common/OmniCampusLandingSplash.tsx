import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { safeStorageGet } from '../../utils/authHelpers';

interface OmniCampusLandingSplashProps {
  onComplete: () => void;
  onExitStart?: () => void;
  holdExit?: boolean;
}

type SplashPhase = 'intro' | 'morph' | 'logo' | 'shine' | 'write' | 'exit';

const SMOOTH_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const FLOW_EASE: [number, number, number, number] = [0.65, 0, 0.35, 1];

/**
 * Custom 3D-shaded student & study emblem for OmniCampus.
 * Plays its entrance animation once and settles cleanly into place.
 */
export const OmniCampusStudyEmblem: React.FC<{
  animateEntrance?: boolean;
  className?: string;
}> = ({ animateEntrance = true, className = 'w-[90px] h-[90px]' }) => (
  <svg
    viewBox="0 0 120 120"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="oc-book-left" x1="20" y1="68" x2="60" y2="96" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="55%" stopColor="#F5F0FF" />
        <stop offset="100%" stopColor="#DFD2FF" />
      </linearGradient>
      <linearGradient id="oc-book-right" x1="60" y1="68" x2="100" y2="96" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F8F5FF" />
        <stop offset="55%" stopColor="#E9DEFF" />
        <stop offset="100%" stopColor="#CBB6F7" />
      </linearGradient>
      <linearGradient id="oc-book-cover" x1="20" y1="90" x2="100" y2="98" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#4F35A3" />
        <stop offset="50%" stopColor="#6B47C7" />
        <stop offset="100%" stopColor="#3B237E" />
      </linearGradient>
      <linearGradient id="oc-cap-top" x1="24" y1="26" x2="96" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="48%" stopColor="#F1EAFF" />
        <stop offset="100%" stopColor="#CBB9F8" />
      </linearGradient>
      <linearGradient id="oc-cap-crown" x1="40" y1="48" x2="80" y2="68" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#EEE6FF" />
        <stop offset="55%" stopColor="#D3C2F7" />
        <stop offset="100%" stopColor="#B299EB" />
      </linearGradient>
      <linearGradient id="oc-tassel-gold" x1="90" y1="61" x2="96" y2="73" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FEF9C3" />
        <stop offset="48%" stopColor="#FACC15" />
        <stop offset="100%" stopColor="#D97706" />
      </linearGradient>
      <linearGradient id="oc-orbit" x1="22" y1="64" x2="98" y2="26" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="rgba(255,255,255,0.12)" />
        <stop offset="50%" stopColor="rgba(255,255,255,0.94)" />
        <stop offset="100%" stopColor="rgba(255,255,255,0.2)" />
      </linearGradient>
      <radialGradient id="oc-soft-shadow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="rgba(45, 22, 108, 0.38)" />
        <stop offset="100%" stopColor="rgba(45, 22, 108, 0)" />
      </radialGradient>
    </defs>

    {/* Unifying campus orbit arc — draws once */}
    <motion.path
      d="M23 64C23 39 40 20 60 18C77 16.5 92 26 97 42"
      stroke="url(#oc-orbit)"
      strokeWidth="2.4"
      strokeLinecap="round"
      initial={animateEntrance ? { pathLength: 0, opacity: 0 } : { pathLength: 1, opacity: 0.78 }}
      animate={{ pathLength: 1, opacity: 0.8 }}
      transition={{ duration: 0.72, delay: 0.14, ease: SMOOTH_OUT }}
    />

    {/* Golden orbital beacon — pops in once */}
    <motion.circle
      cx="95"
      cy="34"
      r="3.4"
      fill="#FEF08A"
      initial={animateEntrance ? { scale: 0, opacity: 0 } : { scale: 1, opacity: 0.95 }}
      animate={{ scale: 1, opacity: 0.95 }}
      transition={{ duration: 0.38, delay: 0.42, ease: SMOOTH_OUT }}
    />

    {/* Open 3D study book — enters once */}
    <motion.g
      style={{ transformOrigin: '60px 84px' }}
      initial={animateEntrance ? { scale: 0.82, y: 10, opacity: 0 } : { scale: 1, y: 0, opacity: 1 }}
      animate={{ scale: 1, y: 0, opacity: 1 }}
      transition={{ duration: 0.56, delay: 0.06, ease: SMOOTH_OUT }}
    >
      <path
        d="M19.5 75C31.5 70.8 47 71.5 60 80.5C73 71.5 88.5 70.8 100.5 75V94.5C88 90.2 72.5 90.8 60 99C47.5 90.8 32 90.2 19.5 94.5V75Z"
        fill="url(#oc-book-cover)"
        fillOpacity="0.62"
        transform="translate(0 2.6)"
      />
      <ellipse cx="60" cy="79.5" rx="22" ry="4.5" fill="url(#oc-soft-shadow)" />
      <motion.path
        d="M22 72.5C33.5 68 48 68.8 60 77.5V94.5C47.5 86.2 33 85.4 22 89.5V72.5Z"
        fill="url(#oc-book-left)"
        style={{ transformOrigin: '60px 84px' }}
        initial={animateEntrance ? { rotate: -10 } : { rotate: 0 }}
        animate={{ rotate: 0 }}
        transition={{ duration: 0.58, delay: 0.1, ease: SMOOTH_OUT }}
      />
      <motion.path
        d="M98 72.5C86.5 68 72 68.8 60 77.5V94.5C72.5 86.2 87 85.4 98 89.5V72.5Z"
        fill="url(#oc-book-right)"
        style={{ transformOrigin: '60px 84px' }}
        initial={animateEntrance ? { rotate: 10 } : { rotate: 0 }}
        animate={{ rotate: 0 }}
        transition={{ duration: 0.58, delay: 0.1, ease: SMOOTH_OUT }}
      />
      <path
        d="M23.5 73.2C34 69.2 48 69.9 60 78.2C72 69.9 86 69.2 96.5 73.2"
        stroke="#FFFFFF"
        strokeOpacity="0.88"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M31 76.5C38 74.5 45.5 75.2 52 79.2M31 82C38 80 45.5 80.7 52 84.7M89 76.5C82 74.5 74.5 75.2 68 79.2M89 82C82 80 74.5 80.7 68 84.7"
        stroke="#6C4BC4"
        strokeOpacity="0.48"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M60 77.5V95"
        stroke="#6F4FC8"
        strokeOpacity="0.6"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </motion.g>

    {/* 3D graduation cap — drops smoothly once */}
    <motion.g
      style={{ transformOrigin: '60px 46px' }}
      initial={animateEntrance ? { y: -16, scale: 0.84, rotate: -10, opacity: 0 } : { y: 0, scale: 1, rotate: 0, opacity: 1 }}
      animate={{ y: 0, scale: 1, rotate: 0, opacity: 1 }}
      transition={{ duration: 0.62, delay: 0.04, ease: SMOOTH_OUT }}
    >
      <path
        d="M41 48.5V60.2C41 65 49.5 68.8 60 68.8C70.5 68.8 79 65 79 60.2V48.5L60 57.5L41 48.5Z"
        fill="url(#oc-cap-crown)"
      />
      <path
        d="M41 56C46 60.5 52.8 62.6 60 62.6C67.2 62.6 74 60.5 79 56V60.2C79 65 70.5 68.8 60 68.8C49.5 68.8 41 65 41 60.2V56Z"
        fill="#6C4BC4"
        fillOpacity="0.22"
      />
      <path
        d="M23 44.8L60 60L97 44.8L97 43.2L60 58.2L23 43.2V44.8Z"
        fill="#704EC9"
        fillOpacity="0.45"
      />
      <path
        d="M60 28L23 43.2L60 58.2L97 43.2L60 28Z"
        fill="url(#oc-cap-top)"
      />
      <path
        d="M60 29.8L29.5 43.1L60 44.4L90.5 43.1L60 29.8Z"
        fill="#FFFFFF"
        fillOpacity="0.62"
      />
      <ellipse cx="60" cy="43.5" rx="4.4" ry="2.7" fill="#5D3BA8" fillOpacity="0.45" />
      <ellipse cx="60" cy="42.8" rx="4.1" ry="2.3" fill="#8B6BE6" />
      <ellipse cx="59.2" cy="42.2" rx="1.6" ry="0.8" fill="#FFFFFF" fillOpacity="0.75" />

      {/* Tassel — swings once and settles */}
      <motion.g
        style={{ transformOrigin: '92.5px 45px' }}
        initial={animateEntrance ? { rotate: 24 } : { rotate: 0 }}
        animate={animateEntrance ? { rotate: [24, -12, 6, 0] } : { rotate: 0 }}
        transition={{ duration: 0.9, delay: 0.14, ease: FLOW_EASE }}
      >
        <path d="M92.5 45V62.5" stroke="#FEF3C7" strokeWidth="2.8" strokeLinecap="round" />
        <circle cx="92.5" cy="65.2" r="3.6" fill="url(#oc-tassel-gold)" />
        <circle cx="91.6" cy="64.1" r="1.1" fill="#FFFFFF" fillOpacity="0.8" />
        <path
          d="M92.5 65.4L90 72M92.5 65.4L95 72"
          stroke="url(#oc-tassel-gold)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </motion.g>
    </motion.g>
  </svg>
);

export const OmniCampusLandingSplash: React.FC<OmniCampusLandingSplashProps> = ({
  onComplete,
  onExitStart,
  holdExit = false,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<SplashPhase>('intro');
  const [animReadyForExit, setAnimReadyForExit] = useState(false);
  const [viewport, setViewport] = useState(() =>
    typeof window === 'undefined' ? { w: 1440, h: 900 } : { w: window.innerWidth, h: window.innerHeight }
  );

  const isDarkTheme = useMemo(() => {
    if (typeof document === 'undefined') return false;
    return (
      document.documentElement.classList.contains('dark') ||
      safeStorageGet('omnicampus_dark_mode') === 'true'
    );
  }, []);

  useEffect(() => {
    const updateSize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', updateSize, { passive: true });
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const squircleSize = viewport.w < 640 ? 116 : 138;
  const squircleRadius = viewport.w < 640 ? 28 : 34;
  const insetY = Math.max(0, (viewport.h - squircleSize) / 2);
  const insetX = Math.max(0, (viewport.w - squircleSize) / 2);
  const squircleClip = `inset(${insetY}px ${insetX}px ${insetY}px ${insetX}px round ${squircleRadius}px)`;

  const completedRef = useRef(false);
  const exitStartedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  const onExitStartRef = useRef(onExitStart);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onExitStartRef.current = onExitStart;
  }, [onExitStart]);

  const finishOnce = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onCompleteRef.current();
  }, []);

  const beginExit = useCallback(
    (exitDurationMs: number) => {
      if (exitStartedRef.current || completedRef.current) return;
      exitStartedRef.current = true;
      setPhase('exit');
      onExitStartRef.current?.();
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        finishOnce();
      }, exitDurationMs);
    },
    [finishOnce]
  );

  // Single clean, snappy timeline — plays once on load with zero drag or looping
  useEffect(() => {
    const timers: number[] = [];

    if (prefersReducedMotion) {
      setPhase('write');
      timers.push(window.setTimeout(() => setAnimReadyForExit(true), 450));
      return () => timers.forEach((t) => window.clearTimeout(t));
    }

    timers.push(window.setTimeout(() => setPhase('morph'), 90));
    timers.push(window.setTimeout(() => setPhase('logo'), 440));
    timers.push(window.setTimeout(() => setPhase('shine'), 820));
    timers.push(window.setTimeout(() => setPhase('write'), 1080));
    timers.push(window.setTimeout(() => setAnimReadyForExit(true), 1720));

    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [prefersReducedMotion]);

  // Wait briefly for auth check if still restoring so logged-in users enter ERP directly
  useEffect(() => {
    if (!animReadyForExit || exitStartedRef.current) return;
    const exitDurationMs = prefersReducedMotion ? 220 : 380;

    if (!holdExit) {
      beginExit(exitDurationMs);
      return;
    }

    const safetyTimer = window.setTimeout(() => beginExit(exitDurationMs), 1600);
    return () => window.clearTimeout(safetyTimer);
  }, [animReadyForExit, holdExit, beginExit, prefersReducedMotion]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  const handleSkip = useCallback(() => {
    beginExit(prefersReducedMotion ? 280 : 460);
  }, [beginExit, prefersReducedMotion]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') handleSkip();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSkip]);

  const isMorphed = phase !== 'intro';
  const isLogoVisible = phase === 'logo' || phase === 'shine' || phase === 'write' || phase === 'exit';
  const isShineActive = phase === 'shine';
  const isWriting = phase === 'write' || phase === 'exit';
  const isExiting = phase === 'exit';

  return (
    <motion.div
      role="status"
      aria-label="Welcome to OmniCampus"
      onClick={handleSkip}
      initial={{ opacity: 1 }}
      animate={isExiting ? { opacity: 0, scale: prefersReducedMotion ? 1 : 1.02 } : { opacity: 1, scale: 1 }}
      transition={{ duration: prefersReducedMotion ? 0.28 : 0.48, ease: SMOOTH_OUT }}
      className="fixed inset-0 z-[9999] overflow-hidden select-none transform-gpu"
      style={{
        pointerEvents: isExiting ? 'none' : 'auto',
        background: isDarkTheme
          ? 'radial-gradient(circle at 50% 44%, #241c3c 0%, #151123 60%, #0d0b16 100%)'
          : 'radial-gradient(circle at 50% 44%, #ffffff 0%, #f5f0fd 58%, #ebe2fa 100%)',
      }}
    >
      {/* Full-bleed stretched lavender background shrinking smoothly (no pinch/squeeze) to exact logo bounds */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 transform-gpu"
        style={{
          background:
            'radial-gradient(circle at 26% 22%, #dfd2ff 0%, #b193f5 32%, #7c56d9 70%, #5233a8 100%)',
        }}
        initial={{ clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 }}
        animate={
          isMorphed
            ? { clipPath: squircleClip, opacity: isLogoVisible ? 0 : 1 }
            : { clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 }
        }
        transition={{
          clipPath: { duration: 0.42, ease: SMOOTH_OUT },
          opacity: { duration: 0.2, ease: 'easeOut' },
        }}
      />

      {/* Soft zero-cost radial glow behind the centered logo (no CSS blur shader needed) */}
      <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
        <motion.div
          aria-hidden="true"
          className="rounded-full transform-gpu"
          style={{
            width: squircleSize * 2.5,
            height: squircleSize * 2.5,
            background:
              'radial-gradient(circle, rgba(167,139,250,0.48) 0%, rgba(192,132,252,0.22) 36%, rgba(129,140,248,0.08) 58%, rgba(129,140,248,0) 76%)',
          }}
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: isMorphed && !isExiting ? 1 : 0, scale: isExiting ? 1.12 : 1 }}
          transition={{ duration: 0.52, ease: SMOOTH_OUT }}
        />
      </div>

      {/* Exact dead-center 3D rounded-square logo — keeps exact proportions, never squeezes or closes */}
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
        <motion.div
          className="relative overflow-hidden flex items-center justify-center transform-gpu"
          style={{
            width: squircleSize,
            height: squircleSize,
            borderRadius: squircleRadius,
            background:
              'linear-gradient(145deg, #d7c7ff 0%, #a584f4 35%, #734ed2 72%, #4a2d9e 100%)',
            boxShadow: isDarkTheme
              ? '0 22px 48px -10px rgba(139, 92, 246, 0.65), 0 0 24px 1px rgba(192, 132, 252, 0.32), inset 0 2px 3px rgba(255,255,255,0.72), inset 0 -6px 12px rgba(42,18,104,0.5)'
              : '0 24px 50px -12px rgba(103, 72, 198, 0.48), 0 0 22px 1px rgba(167, 139, 250, 0.36), inset 0 2px 3px rgba(255,255,255,0.78), inset 0 -6px 12px rgba(49,25,114,0.38)',
          }}
          initial={{ opacity: 0, scale: 1 }}
          animate={
            isExiting
              ? { opacity: 0, scale: prefersReducedMotion ? 1 : 0.96, y: prefersReducedMotion ? 0 : -10 }
              : isLogoVisible
              ? { opacity: 1, scale: 1, y: 0 }
              : { opacity: 0, scale: 1, y: 0 }
          }
          transition={{ duration: isExiting ? 0.4 : 0.36, ease: SMOOTH_OUT }}
        >
          {/* 3D glass highlight dome */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 26% 20%, rgba(255,255,255,0.58) 0%, rgba(226,214,255,0.18) 38%, rgba(255,255,255,0) 65%)',
            }}
          />

          {/* 3D lower bounce rim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3"
            style={{
              background:
                'linear-gradient(0deg, rgba(216,180,254,0.32) 0%, rgba(255,255,255,0) 100%)',
            }}
          />

          {/* OmniCampus 3D Student & Study Emblem — animates in strictly once */}
          {isLogoVisible && (
            <div className="relative z-10 flex items-center justify-center">
              <OmniCampusStudyEmblem
                animateEntrance={!prefersReducedMotion}
                className={viewport.w < 640 ? 'w-[76px] h-[76px]' : 'w-[92px] h-[92px]'}
              />
            </div>
          )}

          {/* Single diagonal shine sweep */}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-y-10 w-[56%] z-20 transform-gpu"
            style={{
              background:
                'linear-gradient(105deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.2) 32%, rgba(255,255,255,0.84) 50%, rgba(255,255,255,0.2) 68%, rgba(255,255,255,0) 100%)',
            }}
            initial={{ x: '-210%', skewX: -22, opacity: 0 }}
            animate={
              isShineActive
                ? { x: ['-210%', '230%'], skewX: -22, opacity: [0, 1, 1, 0] }
                : { x: '230%', skewX: -22, opacity: 0 }
            }
            transition={{ duration: 0.42, ease: FLOW_EASE, times: [0, 0.14, 0.84, 1] }}
          />
        </motion.div>
      </div>

      {/* Cursive brand name revealed cleanly below the dead-center logo */}
      <motion.div
        className="pointer-events-none fixed inset-x-0 z-20 flex flex-col items-center transform-gpu"
        style={{
          top: `calc(50% + ${Math.round(squircleSize / 2) + (viewport.w < 640 ? 22 : 26)}px)`,
        }}
        initial={{ opacity: 0, y: 10 }}
        animate={
          isExiting
            ? { opacity: 0, y: prefersReducedMotion ? 0 : 12 }
            : isWriting
            ? { opacity: 1, y: 0 }
            : { opacity: 0, y: 10 }
        }
        transition={{ duration: 0.42, ease: SMOOTH_OUT }}
      >
        <div className="relative px-3 py-1">
          <motion.h1
            className="font-cursive font-bold tracking-[0.01em] whitespace-nowrap leading-[1.2] pr-1"
            style={{
              fontSize: viewport.w < 640 ? '2.65rem' : '3.6rem',
              backgroundImage: isDarkTheme
                ? 'linear-gradient(120deg, #ffffff 0%, #dfd2ff 48%, #b398f7 100%)'
                : 'linear-gradient(120deg, #472d91 0%, #6d4bc9 50%, #906ee8 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}
            initial={{ clipPath: 'inset(-20% 100% -20% -6%)' }}
            animate={
              isWriting
                ? { clipPath: 'inset(-20% -6% -20% -6%)' }
                : { clipPath: 'inset(-20% 100% -20% -6%)' }
            }
            transition={{ duration: prefersReducedMotion ? 0.22 : 0.48, ease: FLOW_EASE }}
          >
            OmniCampus
          </motion.h1>

          <svg
            viewBox="0 0 260 18"
            fill="none"
            className="w-[82%] max-w-[230px] h-4 mx-auto -mt-1.5 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="oc-pen-flourish" x1="0" y1="9" x2="260" y2="9" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={isDarkTheme ? '#a78bfa' : '#7c5cd6'} stopOpacity="0.18" />
                <stop offset="50%" stopColor={isDarkTheme ? '#e4dbff' : '#8b6be6'} stopOpacity="0.95" />
                <stop offset="100%" stopColor={isDarkTheme ? '#c4b5fd' : '#a78bfa'} stopOpacity="0.2" />
              </linearGradient>
            </defs>
            <motion.path
              d="M12 10C62 2 118 16 178 8C208 4 232 6 248 9"
              stroke="url(#oc-pen-flourish)"
              strokeWidth="2.4"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={isWriting ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
              transition={{
                pathLength: { duration: prefersReducedMotion ? 0.2 : 0.44, delay: 0.1, ease: FLOW_EASE },
                opacity: { duration: 0.16, delay: 0.08 },
              }}
            />
          </svg>
        </div>
      </motion.div>

      {/* Quiet unboxed skip affordance */}
      <motion.button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleSkip();
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: isExiting ? 0 : 0.65 }}
        whileHover={{ opacity: 1 }}
        transition={{ duration: 0.28, delay: 0.4 }}
        className={`fixed bottom-6 right-7 text-xs font-medium tracking-wide cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded-md px-2 py-1 ${
          isDarkTheme ? 'text-violet-200' : 'text-violet-900'
        }`}
      >
        Skip intro
      </motion.button>
    </motion.div>
  );
};
