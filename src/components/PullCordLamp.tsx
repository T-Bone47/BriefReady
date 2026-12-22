import React, { useRef, useState } from 'react';

interface PullCordLampProps {
  theme: 'light' | 'dark';
  onToggle: () => void;
}

export const PullCordLamp: React.FC<PullCordLampProps> = ({ theme, onToggle }) => {
  const [pullOffset, setPullOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [swayKey, setSwayKey] = useState(0);
  const startYRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);

  const isLightOn = theme === 'light';

  const triggerSwitch = () => {
    setSwayKey((k) => k + 1);
    onToggle();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    startYRef.current = e.clientY;
    triggeredRef.current = false;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || startYRef.current === null) return;
    const delta = Math.max(0, Math.min(46, e.clientY - startYRef.current));
    setPullOffset(delta);
    if (delta >= 26 && !triggeredRef.current) {
      triggeredRef.current = true;
      triggerSwitch();
    }
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    const wasClick = pullOffset < 6 && !triggeredRef.current;
    setIsDragging(false);
    startYRef.current = null;

    if (wasClick) {
      setPullOffset(24);
      triggerSwitch();
      setTimeout(() => setPullOffset(0), 170);
    } else {
      setPullOffset(0);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.repeat) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setPullOffset(24);
      triggerSwitch();
      setTimeout(() => setPullOffset(0), 170);
    }
  };

  return (
    <div
      className="relative flex items-start select-none"
      title={
        isLightOn
          ? 'Pull cord down to turn desk lamp OFF (Night Desk Mode)'
          : 'Pull cord down to turn desk lamp ON (Wheat Paper Mode)'
      }
    >
      <div
        className="lamp-aura pointer-events-none absolute -top-2 right-0 w-32 h-32 rounded-full"
        style={{ opacity: isLightOn ? 1 : 0 }}
      />

      <div
        role="button"
        tabIndex={0}

        aria-label={isLightOn ? 'Use dark mode' : 'Use light mode'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          startYRef.current = null;
          setIsDragging(false);
          setPullOffset(0);
        }}
        onKeyDown={handleKeyDown}
        className="cord-handle group relative flex items-start gap-2.5 px-2.5 py-1 rounded-sm border border-transparent hover:border-[var(--border-subtle)] transition-colors"
      >
        <div className="hidden sm:flex flex-col items-end pt-1 leading-tight">
          <span className="font-condensed text-[11px] font-bold tracking-[0.13em] uppercase text-[var(--ink-secondary)]">
            {isLightOn ? 'DESK LAMP ON' : 'NIGHT DESK'}
          </span>
          <span className="font-mono text-[10px] text-[var(--ink-muted)] group-hover:text-[var(--accent-warm)] transition-colors">
            pull cord ↓
          </span>
        </div>

        <svg
          width="48"
          height="80"
          viewBox="0 0 48 80"
          className="overflow-visible shrink-0 -mt-1"
          aria-hidden="true"
        >
          {/* Brass Ceiling Canopy */}
          <path d="M9 0 H27 L25 4.5 H11 Z" fill="#8C6D46" />

          {/* Pendulum Group (Sways softly when toggled) */}
          <g key={swayKey} className={swayKey > 0 ? 'lamp-sway' : ''}>
            <line x1="18" y1="4.5" x2="18" y2="11" stroke="#6E5536" strokeWidth="2.1" />

            {/* Knurled Brass Socket */}
            <path d="M12.5 11 H23.5 L25 18.5 H11 Z" fill="#AE8852" stroke="#5A4428" strokeWidth="1" />
            <line x1="12" y1="14.5" x2="24" y2="14.5" stroke="#6E5536" strokeWidth="1" />

            {/* Edison Glass Bulb */}
            <path
              d="M11 18.5 C6.8 24, 8.2 35, 18 36.8 C27.8 35, 29.2 24, 25 18.5 Z"
              fill={isLightOn ? '#FCE5A6' : '#2A2520'}
              stroke={isLightOn ? '#C98C2B' : '#5D5246'}
              strokeWidth="1.4"
              className="transition-all duration-300"
            />

            {/* Glass Specular Highlight */}
            <path
              d="M12.5 22.5 C11.5 26, 12 30, 14 32"
              fill="none"
              stroke={isLightOn ? '#FFFDF5' : '#4E443A'}
              strokeWidth="1.1"
              strokeLinecap="round"
              opacity="0.7"
            />

            {/* Tungsten Filament */}
            <path
              d="M15 20.5 L16.2 28.5 L18 26.2 L19.8 28.5 L21 20.5"
              fill="none"
              stroke={isLightOn ? '#DB6814' : '#655A4E'}
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Subtle Warm Rays when ON */}
            {isLightOn && (
              <g stroke="#D99B2B" strokeWidth="1.25" strokeLinecap="round" opacity="0.82">
                <line x1="3.5" y1="27" x2="6" y2="27" />
                <line x1="30" y1="27" x2="32.5" y2="27" />
                <line x1="7.5" y1="37" x2="9.8" y2="35" />
                <line x1="26.2" y1="35" x2="28.5" y2="37" />
                <line x1="18" y1="39.5" x2="18" y2="42.5" />
              </g>
            )}
          </g>

          {/* Animated Beaded Pull-Chain Cord */}
          <g
            style={{
              transform: `translateY(${pullOffset}px)`,
              transition: isDragging ? 'none' : 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1)',
            }}
          >
            <line
              x1="35"
              y1={-pullOffset + 15}
              x2="35"
              y2="57"
              stroke="#B89056"
              strokeWidth="1.7"
              strokeDasharray="2.5 2.5"
              strokeLinecap="round"
            />
            <line
              x1="24.5"
              y1={-pullOffset + 15}
              x2="35"
              y2={-pullOffset + 15}
              stroke="#8C6D46"
              strokeWidth="1.5"
            />
            {/* Brass Acorn Weight */}
            <circle cx="35" cy="60.5" r="5" fill="#C99E5C" stroke="#5E4627" strokeWidth="1.2" />
            <circle cx="33.5" cy="58.8" r="1.5" fill="#F6DFB0" opacity="0.88" />
          </g>
        </svg>
      </div>
    </div>
  );
};
