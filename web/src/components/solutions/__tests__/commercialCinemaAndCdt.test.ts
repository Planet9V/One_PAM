import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  COMMERCIAL_STORIES,
  DEMO_VIDEO_CLIPS,
  DOWNLOADABLE_LIBRARY_ITEMS,
  REAL_CDT_MODELS,
} from "@/components/solutions/commercialStoryConfig";

describe("commercialStoryConfig & real CDT/collateral assets", () => {
  const publicRoot = path.resolve(process.cwd(), "public");

  it("removes legacy toy GLB models directory", () => {
    expect(existsSync(path.join(publicRoot, "models", "cdt"))).toBe(false);
  });

  it("ships genuine full-facility CDT HTML engines in public/cdt-twins", () => {
    expect(REAL_CDT_MODELS.length).toBeGreaterThanOrEqual(3);
    for (const model of REAL_CDT_MODELS) {
      const cleanPath = model.embedUrl.split("?")[0].replace(/^\//, "");
      expect(existsSync(path.join(publicRoot, cleanPath))).toBe(true);
    }
  });

  it("ships real captured demo MP4 clips and unique editorial hero/vignette assets", () => {
    expect(DEMO_VIDEO_CLIPS.length).toBeGreaterThanOrEqual(2);
    for (const clip of DEMO_VIDEO_CLIPS) {
      expect(existsSync(path.join(publicRoot, clip.videoSrc.replace(/^\//, "")))).toBe(
        true
      );
    }

    for (const story of Object.values(COMMERCIAL_STORIES)) {
      expect(existsSync(path.join(publicRoot, story.heroImageSrc.replace(/^\//, "")))).toBe(
        true
      );
      expect(existsSync(path.join(publicRoot, story.heroVideoSrc.replace(/^\//, "")))).toBe(
        true
      );
      expect(story.vignettes[0].imageSrc).not.toBe(story.heroImageSrc);
      expect(story.vignettes[1].imageSrc).not.toBe(story.vignettes[0].imageSrc);
      for (const vig of story.vignettes) {
        expect(existsSync(path.join(publicRoot, vig.imageSrc.replace(/^\//, "")))).toBe(
          true
        );
      }
    }
  });

  it("ships v2.6 specs, Diode+PAM sheet, and verbatim Jim McKenney whitepapers in public/downloads", () => {
    const localDownloads = DOWNLOADABLE_LIBRARY_ITEMS.filter((item) =>
      item.href.startsWith("/downloads/")
    );
    expect(localDownloads.length).toBe(5);
    for (const doc of localDownloads) {
      expect(existsSync(path.join(publicRoot, doc.href.replace(/^\//, "")))).toBe(true);
    }
  });
});
