import { useCallback, useEffect, useRef, useState } from 'react';

export type SiStudioThemeMode = 'si-studio' | 'si-spark';

export interface SparkTransitionState {
  active: boolean;
  direction: 'to-spark' | 'to-studio';
  nonce: number;
}

const STORAGE_KEY = 'si_studio_theme_mode_v1';
const PIN_STORAGE_KEY = 'si_studio_theme_pin_spark_v1';
const TRANSITION_TO_DOOM_MS = 1150;
const TRANSITION_TO_STUDIO_MS = 620;

/**
 * Gère la bascule de thème & la transition cinématique premium entre
 * `SI-Spark` (mode ingénierie standard cyan/obsidienne) et
 * `Doom Spark — DOOM INTELLIGENCE LAB` (métal brossé / obsidienne / émeraude / or antique).
 */
export function useSiStudioTheme() {
  const [theme, setThemeState] = useState<SiStudioThemeMode>(() => {
    if (typeof window === 'undefined') return 'si-studio';
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved === 'si-spark' ? 'si-spark' : 'si-studio';
    } catch {
      return 'si-studio';
    }
  });

  const [pinSparkTheme, setPinSparkTheme] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(PIN_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [transition, setTransition] = useState<SparkTransitionState>({
    active: false,
    direction: 'to-spark',
    nonce: 0,
  });

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-si-theme', theme);
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(PIN_STORAGE_KEY, pinSparkTheme ? '1' : '0');
    } catch {
      // ignore
    }
  }, [pinSparkTheme]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const triggerTransition = useCallback((nextTheme: SiStudioThemeMode) => {
    const direction = nextTheme === 'si-spark' ? 'to-spark' : 'to-studio';
    if (timerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    setThemeState(nextTheme);
    if (reducedMotion) {
      setTransition((prev) => ({ active: false, direction, nonce: prev.nonce + 1 }));
      return;
    }

    const duration = direction === 'to-spark' ? TRANSITION_TO_DOOM_MS : TRANSITION_TO_STUDIO_MS;
    setTransition((prev) => ({ active: true, direction, nonce: prev.nonce + 1 }));
    if (typeof window !== 'undefined') {
      timerRef.current = window.setTimeout(() => {
        setTransition((prev) => ({ ...prev, active: false }));
        timerRef.current = null;
      }, duration);
    }
  }, []);

  const activateSparkTheme = useCallback(() => {
    triggerTransition('si-spark');
  }, [triggerTransition]);

  const restoreStudioTheme = useCallback(
    (force = false) => {
      if (!force && pinSparkTheme) return;
      if (theme === 'si-spark') {
        triggerTransition('si-studio');
      }
    },
    [pinSparkTheme, theme, triggerTransition]
  );

  const toggleTheme = useCallback(() => {
    if (theme === 'si-spark') {
      setPinSparkTheme(false);
      triggerTransition('si-studio');
    } else {
      triggerTransition('si-spark');
    }
  }, [theme, triggerTransition]);

  return {
    theme,
    isSparkTheme: theme === 'si-spark',
    pinSparkTheme,
    setPinSparkTheme,
    transition,
    activateSparkTheme,
    restoreStudioTheme,
    toggleTheme,
    setThemeSilent: setThemeState,
  };
}
