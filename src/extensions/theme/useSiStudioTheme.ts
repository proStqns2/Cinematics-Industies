import { useCallback, useEffect, useState } from 'react';

export type SiStudioThemeMode = 'si-studio' | 'si-spark';

export interface SparkTransitionState {
  active: boolean;
  direction: 'to-spark' | 'to-studio';
  nonce: number;
}

const STORAGE_KEY = 'si_studio_theme_mode_v1';
const PIN_STORAGE_KEY = 'si_studio_theme_pin_spark_v1';
const TRANSITION_MS = 420;

/**
 * Gère le thème dynamique global `SI-Studio` (standard blueprint cyan/obsidian)
 * ↔ `SI-SPARK` (braise/ambre/émeraude énergétique + bordures réactives)
 * avec impulsion d'animation fluide (~420 ms) au clic sur `SI-SPARK`
 * et retour automatique propre vers `SI-Studio` en quittant `SI-SPARK`
 * (sauf si l'utilisateur épingle manuellement le thème).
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

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-si-theme', theme);
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(PIN_STORAGE_KEY, pinSparkTheme ? '1' : '0');
    } catch {
      // Ignore
    }
  }, [pinSparkTheme]);

  const triggerTransition = useCallback((nextTheme: SiStudioThemeMode) => {
    const direction = nextTheme === 'si-spark' ? 'to-spark' : 'to-studio';
    setTransition((prev) => ({ active: true, direction, nonce: prev.nonce + 1 }));
    setThemeState(nextTheme);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        setTransition((prev) => ({ ...prev, active: false }));
      }, TRANSITION_MS);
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
