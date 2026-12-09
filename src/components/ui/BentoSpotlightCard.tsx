import React from 'react';

interface BentoSpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  spotlightColor?: string;
  onClick?: () => void;
}

/** A calm, accessible card; the hover tint is CSS-only and does not trigger pointer-driven React renders. */
export const BentoSpotlightCard: React.FC<BentoSpotlightCardProps> = ({
  children,
  className = '',
  spotlightColor = 'rgba(75, 196, 210, 0.10)',
  onClick,
}) => {
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onClick || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    onClick();
  };

  return (
    <div
      onClick={onClick}
      onKeyDown={handleKeyDown}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      style={{ '--si-card-accent': spotlightColor } as React.CSSProperties}
      className={`si-bento-card group relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#080d14] transition-colors duration-200 hover:border-white/[0.18] ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};

export default BentoSpotlightCard;
