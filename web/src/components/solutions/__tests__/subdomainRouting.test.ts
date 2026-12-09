import { describe, expect, it } from "vitest";
import { isPublicUnauthenticatedRoute, resolveSubdomainPath } from "@/lib/subdomainRouting";

describe("resolveSubdomainPath", () => {
  it("maps vertical product subdomains to their corresponding business microsite paths", () => {
    expect(resolveSubdomainPath("grid.eigenia.nl")).toBe("/solutions/electric-coop");
    expect(resolveSubdomainPath("airlock-grid-production.up.railway.app")).toBe(
      "/solutions/electric-coop"
    );
    expect(resolveSubdomainPath("factory.eigenia.nl")).toBe("/solutions/critical-manufacturing");
    expect(resolveSubdomainPath("airlock-factory-production.up.railway.app")).toBe(
      "/solutions/critical-manufacturing"
    );
    expect(resolveSubdomainPath("water.eigenia.nl")).toBe("/solutions/water-utility");
    expect(resolveSubdomainPath("airlock-water-production.up.railway.app")).toBe(
      "/solutions/water-utility"
    );
    expect(resolveSubdomainPath("solutions.eigenia.nl")).toBe("/solutions");
    expect(resolveSubdomainPath("airlock.eigenia.nl")).toBe("/solutions");
  });

  it("identifies public unauthenticated commercial routes cleanly", () => {
    expect(isPublicUnauthenticatedRoute("/solutions", "airlock.eigenia.nl")).toBe(true);
    expect(isPublicUnauthenticatedRoute("/solutions/electric-coop", "airlock.eigenia.nl")).toBe(
      true
    );
    expect(isPublicUnauthenticatedRoute("/", "airlock.eigenia.nl")).toBe(true);
    expect(isPublicUnauthenticatedRoute("/", "grid.eigenia.nl")).toBe(true);
    expect(isPublicUnauthenticatedRoute("/", "factory.eigenia.nl")).toBe(true);
    expect(isPublicUnauthenticatedRoute("/", "water.eigenia.nl")).toBe(true);
    expect(isPublicUnauthenticatedRoute("/", "demo.eigenia.nl")).toBe(false);
    expect(isPublicUnauthenticatedRoute("/graph", "demo.eigenia.nl")).toBe(false);
    expect(isPublicUnauthenticatedRoute("/login", "demo.eigenia.nl")).toBe(true);
  });

  it("returns null for the primary Airlock console hosts and localhost", () => {
    expect(resolveSubdomainPath("airlock-web-production.up.railway.app")).toBeNull();
    expect(resolveSubdomainPath("demo.eigenia.nl")).toBeNull();
    expect(resolveSubdomainPath("localhost:4600")).toBeNull();
    expect(resolveSubdomainPath("")).toBeNull();
    expect(resolveSubdomainPath(null)).toBeNull();
  });

  it("honors explicit AIRLOCK_DEFAULT_SOLUTION_SLUG overrides", () => {
    expect(resolveSubdomainPath("custom.example.com", "electric-coop")).toBe(
      "/solutions/electric-coop"
    );
    expect(resolveSubdomainPath("custom.example.com", "critical-manufacturing")).toBe(
      "/solutions/critical-manufacturing"
    );
    expect(resolveSubdomainPath("custom.example.com", "water-utility")).toBe(
      "/solutions/water-utility"
    );
    expect(resolveSubdomainPath("custom.example.com", "hub")).toBe("/solutions");
  });
});
