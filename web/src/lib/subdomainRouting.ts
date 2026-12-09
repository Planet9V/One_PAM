const SLUG_TO_PATH: Record<string, string> = {
  "electric-coop": "/solutions/electric-coop",
  "critical-manufacturing": "/solutions/critical-manufacturing",
  "water-utility": "/solutions/water-utility",
  hub: "/solutions",
  solutions: "/solutions",
};

const HOST_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(grid|coop|electric-coop|airlock-grid)([.-]|$)/, "/solutions/electric-coop"],
  [
    /^(factory|manufacturing|critical-manufacturing|airlock-factory)([.-]|$)/,
    "/solutions/critical-manufacturing",
  ],
  [/^(water|water-utility|airlock-water)([.-]|$)/, "/solutions/water-utility"],
  [/^(solutions|airlock-solutions)([.-]|$)/, "/solutions"],
  [/^airlock(?:\.|$)/, "/solutions"],
];

/**
 * Return `true` when the given path (and host for subdomain-rewritten `/`)
 * is a public unauthenticated commercial or onboarding-auth route that must
 * never bounce visitors to `/login` on HTTP 401.
 */
export function isPublicUnauthenticatedRoute(
  pathname: string,
  hostname?: string | null
): boolean {
  if (
    pathname === "/login" ||
    pathname === "/setup" ||
    pathname.startsWith("/share/") ||
    pathname === "/solutions" ||
    pathname.startsWith("/solutions/")
  ) {
    return true;
  }
  if (pathname === "/" && resolveSubdomainPath(hostname) !== null) {
    return true;
  }
  return false;
}

/**
 * Resolve an incoming request Host header (or explicit Railway service slug)
 * to the corresponding vertical Airlock product website route when serving `/`
 * on a dedicated product subdomain. Returns `null` for the standard Airlock console.
 */
export function resolveSubdomainPath(
  hostHeader: string | null | undefined,
  defaultSlug?: string | null
): string | null {
  const normalizedSlug = (defaultSlug ?? "").trim().toLowerCase();
  if (normalizedSlug && normalizedSlug in SLUG_TO_PATH) {
    return SLUG_TO_PATH[normalizedSlug];
  }

  const rawHost = (hostHeader ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  const hostname = rawHost.split(":")[0] ?? "";
  if (!hostname) {
    return null;
  }

  for (const [pattern, targetPath] of HOST_PATTERNS) {
    if (pattern.test(hostname)) {
      return targetPath;
    }
  }
  return null;
}
