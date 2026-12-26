import React, { useEffect, useState } from 'react';
import { DoomInfernoCanvas, type DoomVisualStyle } from '../../spark/DoomInfernoCanvas';

export type SparkBackgroundTheme = 'grid' | 'cathedral' | 'sanctum' | 'inferno';

export function isCathedralBackgroundFeatureEnabled(): boolean {
  // The cathedral is a decorative, non-secret asset. Keep it available in production
  // unless the integrator explicitly opts out; the old development-only gate made the
  // requested full-page background impossible on the deployed SI-Spark page.
  return import.meta.env.DEV || import.meta.env.VITE_SI_SPARK_CATHEDRAL_BG !== 'false';
}

interface AnimatedBackgroundProps {
  theme: SparkBackgroundTheme;
  motionEnabled: boolean;
  reducedMotion: boolean;
  quality: 'low' | 'medium' | 'high';
  intensity: number;
  workerLoad?: number;
  workbenchOpen: boolean;
  parallax: { x: number; y: number };
  onAutoPause?: () => void;
}

/** SI-Spark-only atmosphere layer. Decorative assets and effects never carry product state. */
export const AnimatedBackground: React.FC<AnimatedBackgroundProps> = ({
  theme,
  motionEnabled,
  reducedMotion,
  quality,
  intensity,
  workerLoad = 0,
  workbenchOpen,
  parallax,
  onAutoPause,
}) => {
  const [afterLcp, setAfterLcp] = useState(false);
  const [environmentActive, setEnvironmentActive] = useState(false);
  const [coarsePointer, setCoarsePointer] = useState(false);
  const [autoPaused, setAutoPaused] = useState(false);

  useEffect(() => {
    let fallbackTimer = 0;
    let lcpTimer = 0;
    let observer: PerformanceObserver | undefined;
    const allowImage = () => {
      window.clearTimeout(lcpTimer);
      lcpTimer = window.setTimeout(() => setAfterLcp(true), 700);
    };

    if (typeof PerformanceObserver !== 'undefined') {
      try {
        observer = new PerformanceObserver((list) => {
          if (list.getEntries().length) allowImage();
        });
        observer.observe({ type: 'largest-contentful-paint', buffered: true } as PerformanceObserverInit);
      } catch {
        // Browsers without buffered LCP still take the conservative post-load fallback below.
      }
    }
    const onLoad = () => {
      fallbackTimer = window.setTimeout(() => setAfterLcp(true), 1200);
    };
    if (document.readyState === 'complete') onLoad();
    else window.addEventListener('load', onLoad, { once: true });
    // A page without a reportable LCP must not leave the intended theme as a placeholder forever.
    const lastResortTimer = window.setTimeout(() => setAfterLcp(true), 5000);
    return () => {
      observer?.disconnect();
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(lcpTimer);
      window.clearTimeout(lastResortTimer);
      window.removeEventListener('load', onLoad);
    };
  }, []);

  useEffect(() => {
    const pointerQuery = window.matchMedia('(pointer: coarse)');
    const updatePointer = () => setCoarsePointer(pointerQuery.matches || window.innerWidth < 700);
    updatePointer();
    pointerQuery.addEventListener?.('change', updatePointer);
    window.addEventListener('resize', updatePointer, { passive: true });

    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    let routeVisible = true;
    let lowBattery = false;
    const updateEnvironment = () => {
      setEnvironmentActive(routeVisible && document.visibilityState === 'visible' && connection?.saveData !== true && !lowBattery);
    };
    updateEnvironment();
    document.addEventListener('visibilitychange', updateEnvironment);

    let battery: { level: number; charging: boolean; addEventListener: (name: string, handler: () => void) => void; removeEventListener: (name: string, handler: () => void) => void } | undefined;
    let disposed = false;
    const onBatteryChange = () => {
      if (!battery) return;
      lowBattery = battery.level <= 0.18 && !battery.charging;
      updateEnvironment();
    };
    const batteryNavigator = navigator as Navigator & { getBattery?: () => Promise<typeof battery> };
    batteryNavigator.getBattery?.().then((value) => {
      if (!value || disposed) return;
      battery = value;
      battery.addEventListener('levelchange', onBatteryChange);
      battery.addEventListener('chargingchange', onBatteryChange);
      onBatteryChange();
    }).catch(() => undefined);

    const root = document.querySelector('.doom-shell');
    const intersection = typeof IntersectionObserver !== 'undefined' && root
      ? new IntersectionObserver(([entry]) => {
          routeVisible = entry.isIntersecting;
          updateEnvironment();
        }, { threshold: 0.01 })
      : undefined;
    if (root) intersection?.observe(root);

    return () => {
      disposed = true;
      pointerQuery.removeEventListener?.('change', updatePointer);
      window.removeEventListener('resize', updatePointer);
      document.removeEventListener('visibilitychange', updateEnvironment);
      battery?.removeEventListener('levelchange', onBatteryChange);
      battery?.removeEventListener('chargingchange', onBatteryChange);
      intersection?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!motionEnabled || reducedMotion || !environmentActive) setAutoPaused(false);
  }, [motionEnabled, reducedMotion, environmentActive]);

  const moving = motionEnabled && !reducedMotion && environmentActive && !autoPaused;
  const cathedral = theme === 'cathedral';
  const legacyStyle: DoomVisualStyle = theme === 'inferno' ? 'inferno' : 'sanctum';

  return (
    <div
      aria-hidden="true"
      className={`si-spark-background si-spark-background--${theme}${moving ? ' si-spark-background--moving' : ''}${workbenchOpen ? ' si-spark-background--workbench' : ''}`}
      data-theme={theme}
      data-feature-flag={isCathedralBackgroundFeatureEnabled() ? 'on' : 'off'}
    >
      {cathedral ? (
        <>
          <div className="si-spark-cathedral-placeholder" />
          {afterLcp && (
            <div className="si-spark-cathedral-art" style={{ transform: `translate3d(${parallax.x}px, ${parallax.y}px, 0)` }}>
              <picture>
                <source
                  type="image/avif"
                  srcSet="/media/spark-bg/si-spark-throne.fullbleed-1280.avif 1280w, /media/spark-bg/si-spark-throne.fullbleed-1920.avif 1920w, /media/spark-bg/si-spark-throne.fullbleed-2560.avif 2560w, /media/spark-bg/si-spark-throne.fullbleed-3840.avif 3840w"
                  sizes="100vw"
                />
                <source
                  type="image/webp"
                  srcSet="/media/spark-bg/si-spark-throne.fullbleed-720.webp 720w, /media/spark-bg/si-spark-throne.fullbleed-1024.webp 1024w, /media/spark-bg/si-spark-throne.fullbleed-1440.webp 1440w"
                  sizes="100vw"
                />
                <img
                  src="/doom-spark-cathedral-fullbleed.jpg"
                  alt=""
                  width={3840}
                  height={1624}
                  loading="lazy"
                  fetchPriority="low"
                  decoding="async"
                />
              </picture>
            </div>
          )}
          {moving && quality !== 'low' && (
            <div className="si-spark-cathedral-rays">
              <span />
              <span />
              <span />
            </div>
          )}
          {moving && (
            <DoomInfernoCanvas
              enabled={!coarsePointer}
              playing={!coarsePointer}
              intensity={quality === 'high' ? 68 : 42}
              style="cathedral"
              particleCount={coarsePointer || quality === 'low' ? 0 : Math.round(60 + Math.min(100, Math.max(0, intensity)) * 0.6)}
              workerLoad={workerLoad}
              onAutoPause={() => {
                setAutoPaused(true);
                onAutoPause?.();
              }}
            />
          )}
          {moving && <div className="si-spark-cathedral-ground" />}
          <div className="si-spark-background-veil" />
        </>
      ) : theme === 'grid' ? (
        <div className="si-spark-perspective-grid" />
      ) : (
        <>
          <div className="si-spark-legacy-atmosphere" />
          {moving && quality !== 'low' && (
            <DoomInfernoCanvas
              enabled={!coarsePointer}
              playing={!coarsePointer}
              intensity={Math.min(70, Math.max(0, intensity))}
              style={legacyStyle}
              particleCount={coarsePointer ? 0 : undefined}
              workerLoad={workerLoad}
              onAutoPause={() => setAutoPaused(true)}
            />
          )}
          <div className="si-spark-background-veil" />
        </>
      )}
    </div>
  );
};
