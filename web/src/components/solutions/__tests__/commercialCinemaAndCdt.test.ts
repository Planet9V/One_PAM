import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CDT_SCENE_BLUEPRINTS,
  COMMERCIAL_STORIES,
  type CdtSceneSlug,
} from "@/components/solutions/commercialStoryConfig";

const PUBLIC_ROOT = path.resolve(process.cwd(), "public");

describe("Commercial Nocturnal Cinema & Cyber Digital Twin 3D config", () => {
  it("defines storytelling profiles for hub and all 3 commercial sectors", () => {
    expect(Object.keys(COMMERCIAL_STORIES)).toEqual([
      "hub",
      "electric-coop",
      "critical-manufacturing",
      "water-utility",
    ]);
    expect(COMMERCIAL_STORIES["water-utility"].beforeAfter.afterStatValue).toBe("~$6,000");
    expect(COMMERCIAL_STORIES["electric-coop"].beforeAfter.afterStatValue).toBe("~$10,000");
    expect(COMMERCIAL_STORIES["critical-manufacturing"].beforeAfter.afterStatValue).toBe("~$12,000");
  });

  it("ensures every hero photo, video, vignette, and CDT .glb model exists in web/public", () => {
    for (const profile of Object.values(COMMERCIAL_STORIES)) {
      const heroImg = path.join(PUBLIC_ROOT, profile.heroImageSrc.replace(/^\//, ""));
      const heroVid = path.join(PUBLIC_ROOT, profile.heroVideoSrc.replace(/^\//, ""));
      expect(existsSync(heroImg), `Missing hero image ${heroImg}`).toBe(true);
      expect(existsSync(heroVid), `Missing hero video ${heroVid}`).toBe(true);
      for (const v of profile.vignettes) {
        const vigImg = path.join(PUBLIC_ROOT, v.imageSrc.replace(/^\//, ""));
        expect(existsSync(vigImg), `Missing vignette image ${vigImg}`).toBe(true);
      }
    }

    for (const slug of Object.keys(CDT_SCENE_BLUEPRINTS) as CdtSceneSlug[]) {
      const bp = CDT_SCENE_BLUEPRINTS[slug];
      expect(bp.equipment.length).toBeGreaterThanOrEqual(4);
      expect(bp.chapters).toHaveLength(4);
      expect(bp.cdtSummary).toContain("Cyber Digital Twin");
      for (const node of bp.equipment) {
        const glbPath = path.join(PUBLIC_ROOT, node.modelUrl.replace(/^\//, ""));
        expect(existsSync(glbPath), `Missing CDT model ${glbPath}`).toBe(true);
      }
    }
  });
});
