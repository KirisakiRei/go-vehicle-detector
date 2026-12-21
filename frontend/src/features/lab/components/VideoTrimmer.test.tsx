import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VideoTrimmer, formatVideoTime } from "./VideoTrimmer";

describe("VideoTrimmer", () => {
  it("formats seconds into MM:SS and MM:SS.d cleanly", () => {
    expect(formatVideoTime(0)).toBe("00:00");
    expect(formatVideoTime(65.4)).toBe("01:05");
    expect(formatVideoTime(65.4, true)).toBe("01:05.4");
    expect(formatVideoTime(-3)).toBe("00:00");
  });

  it("supports keyboard nudging on start and end trim handles with min gap clamping", () => {
    const onChangeRange = vi.fn();
    const onSeek = vi.fn();

    render(
      <VideoTrimmer
        duration={120}
        currentTime={20}
        startSec={10}
        endSec={40}
        isPlaying={false}
        onTogglePlay={vi.fn()}
        onSeek={onSeek}
        onChangeRange={onChangeRange}
      />,
    );

    const startHandle = screen.getByRole("slider", { name: /trim start time/i });
    fireEvent.keyDown(startHandle, { key: "ArrowRight", shiftKey: true });
    expect(onChangeRange).toHaveBeenLastCalledWith(15, 40);
    expect(onSeek).toHaveBeenLastCalledWith(15);

    const endHandle = screen.getByRole("slider", { name: /trim end time/i });
    fireEvent.keyDown(endHandle, { key: "ArrowLeft" });
    expect(onChangeRange).toHaveBeenLastCalledWith(10, 39);
  });

  it("sets trim In/Out from current playhead and resets full range", () => {
    const onChangeRange = vi.fn();

    render(
      <VideoTrimmer
        duration={100}
        currentTime={25}
        startSec={10}
        endSec={60}
        isPlaying={false}
        onTogglePlay={vi.fn()}
        onSeek={vi.fn()}
        onChangeRange={onChangeRange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /set in/i }));
    expect(onChangeRange).toHaveBeenLastCalledWith(25, 60);

    fireEvent.click(screen.getByRole("button", { name: /set out/i }));
    expect(onChangeRange).toHaveBeenLastCalledWith(10, 25);

    fireEvent.click(screen.getByRole("button", { name: /full/i }));
    expect(onChangeRange).toHaveBeenLastCalledWith(0, 100);
  });
});
