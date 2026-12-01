import React from "react";
import Link from "next/link";
import { TrustMeshWordmark } from "@/components/TrustMeshLogo";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-obsidian-bg tm-industrial-grid flex items-center justify-center p-6">
      <div className="tm-panel-elevated max-w-md w-full p-8 space-y-5 text-center">
        <div className="flex justify-center">
          <TrustMeshWordmark compact />
        </div>
        <div className="tm-kicker text-ember">404 // Route Not Found</div>
        <h1 className="tm-headline text-2xl font-bold">Unknown Control Plane Path</h1>
        <p className="text-sm text-stone-muted">
          The requested workspace or resource route does not exist.
        </p>
        <Link href="/command" className="tm-btn-primary w-full">
          Return to Command Center
        </Link>
      </div>
    </div>
  );
}
