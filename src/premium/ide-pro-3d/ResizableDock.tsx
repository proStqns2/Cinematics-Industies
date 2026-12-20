import React, { useCallback, useRef, type ReactNode } from 'react';
import './idePro3DDock.css';

export type DockDirection = 'horizontal' | 'vertical';

/** A Blender / Godot / VS Code style resizable split between two panes (children). */
export interface ResizableDockProps {
  direction: DockDirection;
  /** First pane size as a fraction (0..1) of the container. */
  ratio: number;
  onRatioChange: (next: number) => void;
  /** Minimum / maximum fraction allowed for the first pane. */
  min?: number;
  max?: number;
  className?: string;
  firstClassName?: string;
  secondClassName?: string;
  children: ReactNode;
}

export const ResizableDock: React.FC<ResizableDockProps> = ({
  direction,
  ratio,
  onRatioChange,
  min = 0.2,
  max = 0.85,
  className = '',
  firstClassName = '',
  secondClassName = '',
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const isHorizontal = direction === 'horizontal';

  const [first, second] = React.Children.toArray(children);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const raw = isHorizontal
        ? (e.clientX - rect.left) / Math.max(1, rect.width)
        : (e.clientY - rect.top) / Math.max(1, rect.height);
      const clamped = Math.min(max, Math.max(min, raw));
      onRatioChange(clamped);
    },
    [isHorizontal, max, min, onRatioChange]
  );

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  const firstStyle: React.CSSProperties = isHorizontal
    ? { width: `${ratio * 100}%` }
    : { height: `${ratio * 100}%` };

  return (
    <div
      ref={containerRef}
      className={`flex min-h-0 min-w-0 ${isHorizontal ? 'flex-row' : 'flex-col'} ${className}`}
      style={{ minHeight: 0 }}
    >
      <div
        className={`min-h-0 min-w-0 overflow-hidden ${firstClassName}`}
        style={{ ...firstStyle, flexShrink: 0 }}
      >
        {first}
      </div>

      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={isHorizontal ? 'resizable-dock-splitter-x' : 'resizable-dock-splitter-y'}
        role="separator"
        aria-orientation={isHorizontal ? 'vertical' : 'horizontal'}
        aria-valuenow={Math.round(ratio * 100)}
      >
        <span className="resizable-dock-grip" />
      </div>

      <div className={`min-h-0 min-w-0 flex-1 ${secondClassName}`}>{second}</div>
    </div>
  );
};
