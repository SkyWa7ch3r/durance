import { beforeEach, describe, expect, it } from "vitest";
import { applyMedia, forget, playbackOf } from "../../src/game/playback";

beforeEach(() => forget("s1"));

describe("playback", () => {
  it("starts paused", () => {
    expect(playbackOf("s1", "q1", "preview")).toEqual({
      status: "paused",
      rev: 0,
      restarts: 0,
    });
  });

  it("plays and pauses the current question", () => {
    applyMedia("s1", "q1", "mediaPlay");
    expect(playbackOf("s1", "q1", "question")).toMatchObject({
      status: "playing",
      rev: 1,
    });
    applyMedia("s1", "q1", "mediaPause");
    expect(playbackOf("s1", "q1", "question")).toMatchObject({
      status: "paused",
      rev: 2,
    });
  });

  it("restart plays and bumps both counters", () => {
    applyMedia("s1", "q1", "mediaRestart");
    expect(playbackOf("s1", "q1", "preview")).toEqual({
      status: "playing",
      rev: 1,
      restarts: 1,
    });
  });

  it("is paused for a different question", () => {
    applyMedia("s1", "q1", "mediaPlay");
    expect(playbackOf("s1", "q2", "preview").status).toBe("paused");
  });

  it("is paused outside preview and question", () => {
    applyMedia("s1", "q1", "mediaPlay");
    for (const phase of [
      "lobby",
      "locked",
      "reveal",
      "leaderboard",
      "finished",
    ] as const) {
      expect(playbackOf("s1", "q1", phase).status).toBe("paused");
    }
  });

  it("keeps counting across questions", () => {
    applyMedia("s1", "q1", "mediaRestart");
    applyMedia("s1", "q2", "mediaPlay");
    expect(playbackOf("s1", "q2", "preview")).toEqual({
      status: "playing",
      rev: 2,
      restarts: 1,
    });
  });
});
