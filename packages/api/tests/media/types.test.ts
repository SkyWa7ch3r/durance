import { describe, expect, it } from "vitest";
import { fileNameOf } from "../../src/media/storage";
import {
  extensionForMime,
  extensionOf,
  isMediaExtension,
  MEDIA_TYPES,
} from "../../src/media/types";

describe("media types", () => {
  it("gives every extension its own mime type, so the mapping reverses", () => {
    for (const [ext, mime] of Object.entries(MEDIA_TYPES)) {
      expect(extensionForMime(mime)).toBe(ext);
    }
  });

  it("reads extensions from file names", () => {
    expect(extensionOf("Clip.MP3")).toBe("mp3");
    expect(extensionOf("a.b.mp4")).toBe("mp4");
    expect(extensionOf("noextension")).toBeNull();
    expect(extensionOf("Photo.JPEG")).toBe("jpg");
  });

  it("only accepts listed extensions", () => {
    expect(isMediaExtension("mp3")).toBe(true);
    expect(isMediaExtension("opus")).toBe(true);
    expect(isMediaExtension("exe")).toBe(false);
    expect(isMediaExtension("toString")).toBe(false);
    expect(isMediaExtension("svg")).toBe(false);
  });

  it("names files by hash and extension", () => {
    expect(fileNameOf({ hash: "abc", mime: "audio/mpeg" })).toBe("abc.mp3");
    expect(fileNameOf({ hash: null, mime: null })).toBeNull();
    expect(fileNameOf({ hash: "abc", mime: "text/html" })).toBeNull();
  });
});
