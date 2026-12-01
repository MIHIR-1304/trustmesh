"use client";

import React from "react";

export function PostureGauge({ score }: { score: number | null }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const pct = score === null ? 0 : Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (pct / 100) * circumference;
  const strokeColor =
    score === null
      ? "#3F4337"
      : score >= 75
      ? "#C7F36B"
      : score >= 50
      ? "#E2A336"
      : "#E5534B";

  return (
    <div className="relative inline-flex items-center justify-center">
      <svg width="116" height="116" viewBox="0 0 116 116" className="-rotate-90">
        <circle
          cx="58"
          cy="58"
          r={radius}
          fill="none"
          stroke="#2E3128"
          strokeWidth="8"
        />
        <circle
          cx="58"
          cy="58"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="8"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="butt"
          style={{ transition: "stroke-dashoffset 450ms ease, stroke 300ms ease" }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="font-mono text-2xl font-bold text-stone-warm">
          {score === null ? "—" : score.toFixed(0)}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-widest text-stone-muted">
          {score === null ? "Unset" : "Index"}
        </span>
      </div>
    </div>
  );
}

export function RiskDistributionBars({
  distribution,
}: {
  distribution: { low: number; medium: number; high: number; critical: number };
}) {
  const total =
    distribution.low + distribution.medium + distribution.high + distribution.critical;
  const rows = [
    { key: "critical", label: "Critical", value: distribution.critical, color: "#E5534B" },
    { key: "high", label: "High", value: distribution.high, color: "#FF875B" },
    { key: "medium", label: "Medium", value: distribution.medium, color: "#E2A336" },
    { key: "low", label: "Low", value: distribution.low, color: "#C7F36B" },
  ];

  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const pct = total > 0 ? Math.round((r.value / total) * 100) : 0;
        return (
          <div key={r.key} className="space-y-1">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="uppercase tracking-wider text-stone-muted">{r.label}</span>
              <span className="text-stone-warm">
                {r.value} <span className="text-stone-dim">({pct}%)</span>
              </span>
            </div>
            <div className="h-2 w-full bg-[#131510] border border-obsidian-border overflow-hidden">
              <div
                className="h-full transition-all duration-300"
                style={{ width: `${pct}%`, backgroundColor: r.color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function RiskTrendChart({
  points,
}: {
  points: Array<{ id: string; score: number; severity: string; created_at: string }>;
}) {
  if (points.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center border border-dashed border-obsidian-border text-xs font-mono text-stone-muted">
        No risk assessments recorded yet. Evaluate an agent action to populate trend telemetry.
      </div>
    );
  }

  const width = 560;
  const height = 160;
  const padX = 24;
  const padY = 18;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padX + innerW / 2
        : padX + (idx / (points.length - 1)) * innerW;
    const y = padY + innerH - (Math.max(0, Math.min(100, p.score)) / 100) * innerH;
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");

  return (
    <div className="w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-44"
        role="img"
        aria-label="Historical risk score trend"
      >
        {[25, 50, 75].map((mark) => {
          const y = padY + innerH - (mark / 100) * innerH;
          return (
            <g key={mark}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#2E3128"
                strokeDasharray="3 3"
              />
              <text x="2" y={y + 3} fill="#68695F" fontSize="9" fontFamily="monospace">
                {mark}
              </text>
            </g>
          );
        })}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke="#FF875B"
            strokeWidth="2"
            points={polyline}
          />
        )}
        {coords.map((c) => {
          const dotColor =
            c.severity === "critical"
              ? "#E5534B"
              : c.severity === "high"
              ? "#FF875B"
              : c.severity === "medium"
              ? "#E2A336"
              : "#C7F36B";
          return (
            <circle
              key={c.id}
              cx={c.x}
              cy={c.y}
              r="3.8"
              fill={dotColor}
              stroke="#11120F"
              strokeWidth="1.2"
            />
          );
        })}
      </svg>
    </div>
  );
}

export function PolicyTrendBars({
  series,
}: {
  series: Array<{ date: string; allow: number; require_approval: number; deny: number }>;
}) {
  if (series.length === 0) {
    return (
      <div className="h-36 flex items-center justify-center border border-dashed border-obsidian-border text-xs font-mono text-stone-muted">
        No authorization trend history yet.
      </div>
    );
  }

  const maxTotal = Math.max(
    1,
    ...series.map((s) => s.allow + s.require_approval + s.deny)
  );

  return (
    <div className="flex items-end gap-3 h-36 pt-4 overflow-x-auto">
      {series.map((bucket) => {
        const total = bucket.allow + bucket.require_approval + bucket.deny;
        const hPct = Math.max(8, Math.round((total / maxTotal) * 100));
        return (
          <div key={bucket.date} className="flex flex-col items-center flex-1 min-w-[44px] h-full justify-end">
            <div className="text-[10px] font-mono text-stone-muted mb-1">{total}</div>
            <div
              className="w-full max-w-[34px] flex flex-col justify-end border border-obsidian-border bg-[#131510]"
              style={{ height: `${hPct}%` }}
            >
              {bucket.deny > 0 && (
                <div
                  style={{ flexGrow: bucket.deny, backgroundColor: "#E5534B" }}
                  title={`Denied: ${bucket.deny}`}
                />
              )}
              {bucket.require_approval > 0 && (
                <div
                  style={{ flexGrow: bucket.require_approval, backgroundColor: "#E2A336" }}
                  title={`Approval Required: ${bucket.require_approval}`}
                />
              )}
              {bucket.allow > 0 && (
                <div
                  style={{ flexGrow: bucket.allow, backgroundColor: "#C7F36B" }}
                  title={`Allowed: ${bucket.allow}`}
                />
              )}
            </div>
            <div className="text-[10px] font-mono text-stone-dim mt-1.5">
              {bucket.date.slice(5)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
