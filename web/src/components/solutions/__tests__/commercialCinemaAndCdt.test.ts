import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  COMMERCIAL_STORIES,
  DEMO_VIDEO_CLIPS,
  DOWNLOADABLE_LIBRARY_ITEMS,
  REAL_CDT_MODELS,
} from "@/components/solutions/commercialStoryConfig";

describe("Eigenia design system, interactive Airlock components & no-italics rules", () => {
  const publicRoot = path.resolve(process.cwd(), "public");
  const appRoot = path.resolve(process.cwd(), "src/app");
  const solutionsRoot = path.resolve(process.cwd(), "src/components/solutions");
  const airlockRoot = path.resolve(process.cwd(), "src/components/airlock");

  it("removes legacy GLB toys and installs standard Eigenia fonts (Inter, Charter, JetBrains Mono)", () => {
    expect(existsSync(path.join(publicRoot, "models", "cdt"))).toBe(false);
    expect(existsSync(path.join(appRoot, "fonts/inter-latin.woff2"))).toBe(true);
    expect(existsSync(path.join(appRoot, "fonts/charter/charter_regular.woff2"))).toBe(true);
    expect(existsSync(path.join(appRoot, "fonts/jetbrains-mono-latin.woff2"))).toBe(true);

    const layoutSrc = readFileSync(path.join(appRoot, "layout.tsx"), "utf8");
    expect(layoutSrc).toContain("inter-latin.woff2");
    expect(layoutSrc).toContain("charter_regular.woff2");
    expect(layoutSrc).toContain("--font-charter");
    expect(layoutSrc).not.toContain("italic");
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

  it("ships v2.6 specs, Diode+PAM sheet, both Jim McKenney whitepapers, and interactive routes", () => {
    const localDownloads = DOWNLOADABLE_LIBRARY_ITEMS.filter((item) =>
      item.href.startsWith("/downloads/")
    );
    expect(localDownloads.length).toBe(6);
    for (const doc of localDownloads) {
      expect(existsSync(path.join(publicRoot, doc.href.replace(/^\//, "")))).toBe(true);
    }
    expect(
      existsSync(
        path.join(publicRoot, "downloads/PAM-Comparison-Whitepaper-Without-Airlock-Jim-McKenney.pdf")
      )
    ).toBe(true);
    expect(existsSync(path.join(appRoot, "compare/page.tsx"))).toBe(true);
    expect(existsSync(path.join(appRoot, "whitepaper/page.tsx"))).toBe(true);
    expect(existsSync(path.join(appRoot, "airlock/whitepaper/page.tsx"))).toBe(true);
  });

  it("wires complete interactive Eigenia Airlock components, double-bezel cards, and global motion tokens", () => {
    const globalsSrc = readFileSync(path.join(appRoot, "globals.css"), "utf8");
    expect(globalsSrc).toContain("--ease-spring");
    expect(globalsSrc).toContain(".alf .react-flow");
    expect(globalsSrc).toContain(".tr-flow");
    expect(globalsSrc).toContain(".quiver-progress");
    expect(globalsSrc).toContain(".how-spot");

    const heroSrc = readFileSync(path.join(solutionsRoot, "CommercialCinemaHero.tsx"), "utf8");
    expect(heroSrc).toContain("AirlockConsole");
    expect(heroSrc).toContain("/airlock/whitepaper");
    expect(heroSrc).not.toContain("Sign In");
    expect(heroSrc).not.toContain("domainHost");

    const explainerSrc = readFileSync(path.join(airlockRoot, "PamExplainer.tsx"), "utf8");
    expect(explainerSrc).toContain("PamDiagram");
    expect(explainerSrc).toContain("EigeniaCard");

    const showcaseSrc = readFileSync(
      path.join(solutionsRoot, "AirlockProductShowcaseSections.tsx"),
      "utf8"
    );
    expect(showcaseSrc).toContain("PamExplainer");
    expect(showcaseSrc).not.toContain("textOnly");
    expect(showcaseSrc).toContain("DeployFailover");
    expect(showcaseSrc).toContain("PilotWeeks");
    expect(showcaseSrc).toContain("CompareTabs");
    expect(showcaseSrc).toContain("showComparisonCards={false}");
    expect(showcaseSrc).not.toContain("autoCycle");

    const consoleSrc = readFileSync(path.join(airlockRoot, "AirlockConsole.tsx"), "utf8");
    expect(consoleSrc).toContain("Water Plant Clearwell");
    expect(consoleSrc).toContain("Live Glass");

    const componentsRoot = path.resolve(solutionsRoot, "..");
    const loginSrc = readFileSync(path.join(componentsRoot, "AirlockLoginPage.tsx"), "utf8");
    expect(loginSrc).toContain("EigeniaCard");
    expect(loginSrc).toContain("Continue with Enterprise SSO");

    const homeSrc = readFileSync(path.join(componentsRoot, "RoleHomeDashboard.tsx"), "utf8");
    expect(homeSrc).toContain("LiveOpenAccessMonitor");
    expect(homeSrc).toContain("LabConnectionMatrix");
    expect(homeSrc).toContain("Visual Flow Designer");

    const shellSrc = readFileSync(path.join(componentsRoot, "AirlockShell.tsx"), "utf8");
    expect(shellSrc).toContain("ADMIN_HUB_SECTIONS");
    expect(shellSrc).toContain("Airlock Command Bar");

    const navSrc = readFileSync(path.join(solutionsRoot, "CommercialTopNav.tsx"), "utf8");
    expect(navSrc).not.toContain("Sign In");
    expect(navSrc).not.toContain("domainHost");
    expect(navSrc).toContain("/airlock/whitepaper");

    const hubSrc = readFileSync(path.join(solutionsRoot, "SolutionsHubView.tsx"), "utf8");
    expect(hubSrc).not.toContain("domainHost");
    expect(hubSrc).toContain("EigeniaCard");
    expect(hubSrc).toContain("AirlockPamAndMapBand");
    expect(hubSrc).toContain("AirlockCompareAndValueBand");
  });

  it("enforces cohesive obsidian styling and zero italics across all commercial and Airlock kit files", () => {
    const commercialFiles = [
      "CommercialCinemaHero.tsx",
      "CommercialTopNav.tsx",
      "AirlockProductShowcaseSections.tsx",
      "AirlockComparePageView.tsx",
      "AirlockWhitepaperView.tsx",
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
      expect(src).not.toMatch(/(?<!not-)\bitalic\b/);
      expect(src).not.toContain("<em");
    }

    const componentsRoot = path.resolve(solutionsRoot, "..");
    for (const relPath of [
      "AirlockLoginPage.tsx",
      "RoleHomeDashboard.tsx",
      "AirlockShell.tsx",
      "shared/AirlockLiveGlassCard.tsx",
      "shared/FacilityGlassRoomCard.tsx",
    ]) {
      const src = readFileSync(path.join(componentsRoot, relPath), "utf8");
      expect(src).not.toMatch(/(?<!not-)\bitalic\b/);
      expect(src).not.toContain("<em");
    }

    const airlockFiles = [
      "AirlockConsole.tsx",
      "ArchitectureMap.tsx",
      "ControlStepper.tsx",
      "EigeniaCard.tsx",
      "PamDiagram.tsx",
      "PamExplainer.tsx",
      "SessionJourney.tsx",
      "SoftExitSim.tsx",
      "CompareTabs.tsx",
      "ValueCards.tsx",
      "product/ProductParts.tsx",
    ];
    for (const file of airlockFiles) {
      const src = readFileSync(path.join(airlockRoot, file), "utf8");
      expect(src).not.toMatch(/(?<!not-)\bitalic\b/);
    }
  });
});
