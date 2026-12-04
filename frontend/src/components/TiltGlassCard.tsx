import React, { useRef, useState } from 'react';

interface TiltGlassCardProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  liftScale?: number;
  sheenColor?: string;
}

export const TiltGlassCard: React.FC<TiltGlassCardProps> = ({
  children,
  className = '',
  maxTilt = 12,
  liftScale = 1.022,
  sheenColor = 'rgba(214, 178, 107, 0.34)',
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 2 * maxTilt;
    const rx = -(py - 0.5) * 2 * maxTilt;

    setTilt({
      rx: Number(rx.toFixed(2)),
      ry: Number(ry.toFixed(2)),
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  return (
    <div style={{ perspective: '1000px' }} className="h-full">
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          transform: tilt.active
            ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale3d(${liftScale}, ${liftScale}, 1)`
            : 'rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)',
          transition: tilt.active
            ? 'transform 95ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 160ms ease'
            : 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 300ms ease',
          transformStyle: 'preserve-3d',
        }}
        className={`relative overflow-hidden backdrop-blur-md transition-shadow ${
          tilt.active
            ? 'ring-1 ring-[#D6B26B]/60 shadow-[0_18px_38px_rgba(29,55,84,0.18)]'
            : 'shadow-[0_4px_14px_rgba(29,55,84,0.06)]'
        } ${className}`}
      >
        {/* Crisp glass top-edge highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent"
        />
        {/* Dynamic specular light sheen following cursor */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
          style={{
            opacity: tilt.active ? 1 : 0,
            background: `radial-gradient(circle 240px at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.42), ${sheenColor} 42%, transparent 72%)`,
          }}
        />
        <div className="relative z-0">{children}</div>
      </div>
    </div>
  );
};
