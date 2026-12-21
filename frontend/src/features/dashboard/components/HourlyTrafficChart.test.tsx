import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HourlyTrafficChart, buildMonotoneCurvePath } from "./HourlyTrafficChart";

describe("HourlyTrafficChart", () => {
  it("renders empty message when there are no buckets", () => {
    render(<HourlyTrafficChart buckets={[]} />);
    expect(screen.getByText(/No traffic recorded for this filter yet/i)).toBeInTheDocument();
  });

  it("builds monotone cubic Bezier curves across multiple points", () => {
    const path = buildMonotoneCurvePath([
      { x: 0, y: 100 },
      { x: 100, y: 20 },
      { x: 200, y: 100 },
      { x: 300, y: 60 },
    ]);
    expect(path.startsWith("M 0.00 100.00")).toBe(true);
    expect(path).toContain(" C ");
  });

  it("renders curved chart and reveals bucket readout on hover", () => {
    render(
      <HourlyTrafficChart
        buckets={[
          { hour: "2026-11-30T08:00:00Z", count_in: 12, count_out: 3 },
          { hour: "2026-11-30T09:00:00Z", count_in: 48, count_out: 19 },
          { hour: "2026-11-30T10:00:00Z", count_in: 25, count_out: 11 },
        ]}
      />,
    );

    const chart = screen.getByRole("img", {
      name: /Hourly vehicle inflow and outflow curved line chart/i,
    });
    expect(chart).toBeInTheDocument();

    const hitTarget = screen.getByLabelText(/48 in, 19 out/i);
    fireEvent.mouseEnter(hitTarget);

    expect(screen.getByText("IN 48")).toBeInTheDocument();
    expect(screen.getByText("OUT 19")).toBeInTheDocument();
  });
});
