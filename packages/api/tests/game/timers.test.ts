import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cancel, hasPending, scheduleAt } from "../../src/game/timers";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-04T10:00:00Z"));
});

afterEach(() => {
  cancel("s1");
  vi.useRealTimers();
});

describe("scheduleAt", () => {
  it("fires at the deadline and not before", () => {
    const fn = vi.fn();
    scheduleAt("s1", new Date("2026-12-04T10:00:30Z"), fn);

    vi.advanceTimersByTime(29_999);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(hasPending("s1")).toBe(false);
  });

  it("fires straight away when the deadline has already passed", () => {
    const fn = vi.fn();
    scheduleAt("s1", new Date("2026-12-04T09:59:00Z"), fn);
    vi.advanceTimersByTime(0);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("can be cancelled", () => {
    const fn = vi.fn();
    scheduleAt("s1", new Date("2026-12-04T10:00:30Z"), fn);
    cancel("s1");
    vi.advanceTimersByTime(60_000);
    expect(fn).not.toHaveBeenCalled();
  });

  it("scheduling again replaces the earlier timer", () => {
    const first = vi.fn();
    const second = vi.fn();
    scheduleAt("s1", new Date("2026-12-04T10:00:10Z"), first);
    scheduleAt("s1", new Date("2026-12-04T10:00:20Z"), second);

    vi.advanceTimersByTime(30_000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
