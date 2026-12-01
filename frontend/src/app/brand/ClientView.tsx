"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { TrustMeshMark, TrustMeshWordmark } from "@/components/TrustMeshLogo";

const PALETTE = [
  { name: "Obsidian Background", token: "--tm-bg", hex: "#11120F", usage: "Primary canvas" },
  { name: "Secondary Surface", token: "--tm-surface", hex: "#191B16", usage: "Operational panels" },
  { name: "Elevated Surface", token: "--tm-elevated", hex: "#22241E", usage: "Dialogs & active controls" },
  { name: "Acid Lime", token: "--tm-accent-primary", hex: "#C7F36B", usage: "Verified trust, primary CTAs" },
  { name: "Industrial Ember", token: "--tm-accent-secondary", hex: "#FF875B", usage: "Elevated caution & warnings" },
  { name: "Warm Stone", token: "--tm-warm-neutral", hex: "#D8D0BE", usage: "Editorial display & body text" },
  { name: "Muted Olive", token: "--tm-muted", hex: "#999A8D", usage: "Technical labels & metadata" },
];

export default function BrandSystemPage() {
  return (
    <div className="min-h-screen bg-obsidian-bg tm-industrial-grid px-6 lg:px-12 py-10">
      <div className="max-w-5xl mx-auto space-y-12">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-obsidian-border pb-6">
          <TrustMeshWordmark />
          <Link href="/" className="tm-btn-secondary">
            <ArrowLeft className="w-4 h-4" />
            Back to Entry
          </Link>
        </div>

        <section className="space-y-4">
          <div className="tm-kicker text-acid">Brand Identity System // v1.0</div>
          <h1 className="tm-headline text-4xl sm:text-5xl font-bold">
            Obsidian Industrial Intelligence
          </h1>
          <p className="text-stone-muted max-w-2xl leading-relaxed">
            TRUSTMESH avoids generic blue/purple AI gradients and decorative lock/shield clichés.
            Its visual system pairs high-contrast obsidian surfaces with acid lime verification
            signals, warm stone typography, and a custom interconnected trust-node geometry.
          </p>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="tm-panel p-6 flex flex-col items-center justify-center gap-4">
            <TrustMeshMark size={72} />
            <div className="tm-kicker">Primary Node Mark</div>
            <p className="text-xs text-stone-muted text-center">
              Six-node hexagonal topology with fractured boundary and pulsing central inspection nexus.
            </p>
          </div>
          <div className="tm-panel p-6 flex flex-col items-center justify-center gap-4 bg-[#D8D0BE] text-[#11120F]">
            <TrustMeshMark size={56} animate={false} />
            <div className="font-mono text-[11px] uppercase tracking-widest text-[#22241E]">
              Light Surface Contrast
            </div>
            <p className="text-xs text-[#3F4337] text-center">
              Maintains crisp silhouette at 16px favicon, 28px compact rail, and print scale.
            </p>
          </div>
          <div className="tm-panel p-6 flex flex-col justify-between">
            <div className="tm-kicker">Usage Rules</div>
            <ul className="text-xs text-stone-muted space-y-2 mt-3 list-disc pl-4">
              <li>Reserve Acid Lime (#C7F36B) strictly for verified states and primary actions.</li>
              <li>Use Industrial Ember (#FF875B) for risk/review attention signals.</li>
              <li>Keep all cryptographic IDs, hashes, and policy rules in JetBrains Mono.</li>
              <li>Respect <code className="text-stone-warm">prefers-reduced-motion</code> at all times.</li>
            </ul>
          </div>
        </section>

        <section className="space-y-4">
          <div className="tm-kicker">Color Tokens</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PALETTE.map((c) => (
              <div key={c.hex} className="tm-panel p-4 space-y-3">
                <div
                  className="h-14 w-full border border-obsidian-borderStrong"
                  style={{ backgroundColor: c.hex }}
                />
                <div>
                  <div className="text-sm font-semibold text-stone-warm">{c.name}</div>
                  <div className="font-mono text-xs text-acid">{c.hex}</div>
                  <div className="font-mono text-[11px] text-stone-muted mt-1">{c.token}</div>
                  <div className="text-xs text-stone-muted mt-1">{c.usage}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="tm-panel p-6 space-y-5">
          <div className="tm-kicker">Typography Hierarchy</div>
          <div className="space-y-4 border-t border-obsidian-border pt-4">
            <div>
              <div className="tm-kicker mb-1">Display // Space Grotesk</div>
              <div className="tm-headline text-3xl font-bold">
                Deterministic Governance For Autonomous Systems
              </div>
            </div>
            <div>
              <div className="tm-kicker mb-1">Interface // IBM Plex Sans</div>
              <div className="text-base text-stone-warm">
                Every agent action is classified, scored against traceable risk factors, and gated by deterministic policy rules.
              </div>
            </div>
            <div>
              <div className="tm-kicker mb-1">Telemetry &amp; Cryptographic IDs // JetBrains Mono</div>
              <div className="font-mono text-sm text-acid break-all">
                ed25519:9f84b2a1c7d0e341 · SHA256:4a91c08d...f19e
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
