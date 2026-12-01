import React from "react";

interface TrustMeshMarkProps {
  size?: number;
  className?: string;
  animate?: boolean;
}

/**
 * Custom TRUSTMESH geometric topology mark:
 * Interconnected asymmetric hex-mesh nodes with a central verification nexus.
 * Deliberately avoids generic shields, locks, robots, or brains.
 */
export function TrustMeshMark({
  size = 32,
  className = "",
  animate = true,
}: TrustMeshMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="TRUSTMESH Topology Mark"
    >
      {/* Outer fractured industrial frame */}
      <path
        d="M20 3L34.7 11.5V28.5L20 37L5.3 28.5V11.5L20 3Z"
        stroke="#3F4337"
        strokeWidth="1.25"
      />
      {/* Interlocking mesh vectors */}
      <path
        d="M20 6.5L31.5 13.2M31.5 13.2L20 20M31.5 13.2V26.8M20 20L8.5 13.2M20 20V33.5M8.5 26.8L20 20M8.5 26.8L20 33.5"
        stroke="#D8D0BE"
        strokeOpacity="0.45"
        strokeWidth="1.25"
      />
      {/* Verified active trust pathway */}
      <path
        d="M8.5 13.2L20 6.5L20 20L31.5 26.8"
        stroke="#C7F36B"
        strokeWidth="1.8"
        strokeLinecap="square"
      />
      {/* Peripheral trust nodes */}
      <rect x="18" y="4.5" width="4" height="4" fill="#D8D0BE" />
      <rect x="29.5" y="11.2" width="4" height="4" fill="#D8D0BE" />
      <rect x="29.5" y="24.8" width="4" height="4" fill="#FF875B" />
      <rect x="18" y="31.5" width="4" height="4" fill="#D8D0BE" />
      <rect x="6.5" y="24.8" width="4" height="4" fill="#D8D0BE" />
      <rect x="6.5" y="11.2" width="4" height="4" fill="#C7F36B" />
      {/* Central inspection nexus */}
      <polygon
        points="20,15.5 24,20 20,24.5 16,20"
        fill="#C7F36B"
        className={animate ? "tm-node-pulse" : undefined}
      />
    </svg>
  );
}

export function TrustMeshWordmark({
  compact = false,
  animate = true,
}: {
  compact?: boolean;
  animate?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <TrustMeshMark size={compact ? 28 : 34} animate={animate} />
      <div className="flex flex-col leading-none">
        <span className="font-display text-[15px] font-bold tracking-[0.16em] text-stone-warm">
          TRUSTMESH
        </span>
        {!compact && (
          <span className="font-mono text-[9px] uppercase tracking-[0.22em] text-stone-muted mt-1">
            Agent Governance
          </span>
        )}
      </div>
    </div>
  );
}
