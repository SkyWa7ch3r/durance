import { describe, expect, it } from "vitest";
import { mediaKind, youtubeIdFrom } from "../../src/media/kind";

const ID = "dQw4w9WgXcQ";

describe("youtubeIdFrom", () => {
  it("reads the common link forms", () => {
    for (const link of [
      `https://www.youtube.com/watch?v=${ID}`,
      `https://www.youtube.com/watch?v=${ID}&t=42s`,
      `https://youtu.be/${ID}?si=abc`,
      `https://www.youtube.com/embed/${ID}`,
      `https://www.youtube.com/shorts/${ID}`,
      `https://m.youtube.com/watch?v=${ID}`,
      `https://music.youtube.com/watch?v=${ID}`,
      `youtube.com/watch?v=${ID}`,
      ID,
    ]) {
      expect(youtubeIdFrom(link), link).toBe(ID);
    }
  });

  it("rejects other sites and junk", () => {
    expect(youtubeIdFrom(`https://example.com/watch?v=${ID}`)).toBeNull();
    expect(youtubeIdFrom("https://www.youtube.com/watch?v=short")).toBeNull();
    expect(youtubeIdFrom("https://www.youtube.com/")).toBeNull();
    expect(youtubeIdFrom("not a url")).toBeNull();
    expect(youtubeIdFrom("")).toBeNull();
  });
});

describe("mediaKind", () => {
  it("tells the three kinds apart", () => {
    expect(mediaKind({ mime: "audio/mpeg", youtubeId: null })).toBe("audio");
    expect(mediaKind({ mime: "video/mp4", youtubeId: null })).toBe("video");
    expect(mediaKind({ mime: null, youtubeId: ID })).toBe("youtube");
    expect(mediaKind({ mime: "image/png", youtubeId: null })).toBe("image");
  });
});
