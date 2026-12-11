import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  COMMERCIAL_STORIES,
  DEMO_VIDEO_CLIPS,
  DOWNLOADABLE_LIBRARY_ITEMS,
  REAL_CDT_MODELS,
} from "@/components/solutions/commercialStoryConfig";

describe("commercialStoryConfig, obsidian tokens & real CDT/collateral assets", () => {
  const publicRoot = path.resolve(process.cwd(), "public");
  const solutionsRoot = path.resolve(process.cwd(), "src/components/solutions");

  it("removes legacy toy GLB models directory and installs local Space Grotesk font", () => {
    expect(existsSync(path.join(publicRoot, "models", "cdt"))).toBe(false);
    expect(
      existsSync(path.resolve(process.cwd(), "src/app/fonts/space-grotesk-latin.woff2"))
    ).toBe(true);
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
      expect(existsSync(path.join(publicRoot, clip.videoSrc.replace(/^\//, "")))).toBe(true);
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
        expect(existsSync(path.join(publicRoot, vig.imageSrc.replace(/^\//, "")))).toBe(true);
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

  it("enforces cohesive obsidian styling, upright display font, and clean navbar chrome", () => {
    const commercialFiles = [
      "CommercialCinemaHero.tsx",
      "EngineeringDiodePamDiagram.tsx",
      "RealCyberDigitalTwinEmbed.tsx",
      "SoftExitAndProductProof.tsx",
      "SovereignEconomicsPaper.tsx",
      "WhitepaperDownloadLibrary.tsx",
      "SolutionsHubView.tsx",
      "SolutionMicrositeView.tsx",
    ];
    for (const file of commercialFiles) {
      const src = readFileSync(path.join(solutionsRoot, file), "utf8");
      expect(src).not.toMatch(/#e5a952/i);
      expect(src).not.toMatch(/#faf8f5/i);
      expect(src).not.toMatch(/#f2ede4/i);
      expect(src).not.toContain("font-serif");
      expect(src).not.toContain("<em");
    }

    const heroSrc = readFileSync(path.join(solutionsRoot, "CommercialCinemaHero.tsx"), "utf8");
    expect(heroSrc).not.toContain("Sign In");
    expect(heroSrc).not.toContain("domainHost");

    const hubSrc = readFileSync(path.join(solutionsRoot, "SolutionsHubView.tsx"), "utf8");
    expect(hubSrc).not.toContain("domainHost");
  });
});
