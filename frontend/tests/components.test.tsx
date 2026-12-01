import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TrustMeshWordmark } from "@/components/TrustMeshLogo";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PostureGauge, RiskDistributionBars } from "@/components/Charts";

describe("TRUSTMESH UI Primitives", () => {
  it("renders custom TrustMesh geometric logo without generic icons", () => {
    render(<TrustMeshWordmark />);
    expect(screen.getByText("TRUSTMESH")).toBeInTheDocument();
    expect(screen.getByLabelText("TRUSTMESH Topology Mark")).toBeInTheDocument();
  });

  it("shows honest unset state on PostureGauge when score is null", () => {
    render(<PostureGauge score={null} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("Unset")).toBeInTheDocument();
  });

  it("renders RiskDistributionBars with exact counts and percentages", () => {
    render(
      <RiskDistributionBars
        distribution={{ critical: 1, high: 1, medium: 2, low: 0 }}
      />
    );
    expect(screen.getByText("Critical")).toBeInTheDocument();
    expect(screen.getByText("(50%)")).toBeInTheDocument();
  });

  it("requires explicit confirmation on ConfirmDialog", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open={true}
        title="Quarantine Agent?"
        description="Stops all actions immediately."
        confirmLabel="Quarantine"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    fireEvent.click(screen.getByText("Quarantine"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
