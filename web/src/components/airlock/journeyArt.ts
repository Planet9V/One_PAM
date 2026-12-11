/**
 * SessionJourney's console lines: what the Airlock console shows at each of the seven steps of one vendor session
 * (the approved mockup's example: one vendor, one SEL-451 relay, ticket CHG-1182). Console output is shown as the
 * product prints it, in English, so it is kept here rather than in the locale files. Tones: "w" label, "g" ok,
 * "o" attention, "" plain.
 */
export type ArtTone = "" | "w" | "g" | "o";
export type ArtLine = [ArtTone, string][];

export const JOURNEY_ART: ArtLine[][] = [
  [
    [["w", "request "], ["", " R. Alvarez (vendor)"]],
    [["w", "asset   "], ["", " SEL-451 Feeder 1 · serial"]],
    [["w", "window  "], ["", " 45 min · ticket CHG-1182"]],
    [["o", "status   waiting for two approvals"]],
  ],
  [
    [["g", "✓"], ["", " approver 1  OT lead"]],
    [["g", "✓"], ["", " approver 2  shift supervisor"]],
    [["w", "self-approval"], ["", "  blocked"]],
    [["g", "vendor pass   single use · valid 60 s"]],
  ],
  [
    [["w", "transport  "], ["", " serial bridge (RFC 2217)"]],
    [["w", "credential "], ["", " injected from vault · never shown"]],
    [["w", "host key   "], ["", " SHA-256 pin "], ["g", "match"]],
    [["g", "session open · recording on"]],
  ],
  [
    [["w", ">"], ["", " SHO SET 1"]],
    [["g", "  allow · read-only"]],
    [["w", ">"], ["", " echo c2h1dGRvd24= | base64 -d | sh"]],
    [["o", '  decoded: "shutdown" · blocked before execution']],
  ],
  [
    [["o", "00:00"], ["", "  window ended during a settings write"]],
    [["o", "input locked"], ["", " · "], ["g", "relay link alive"]],
    [["g", "write verified 100%"]],
    [["w", "gated E-stop"], ["", "  armed · not used"]],
  ],
  [
    [["w", "rotate"], ["", "   target first"]],
    [["w", "verify"], ["", "   new credential signs in "], ["g", "ok"]],
    [["w", "commit"], ["", "   vault updated"]],
    [["g", "old credential no longer valid"]],
  ],
  [
    [["w", "event"], ["", "  #48213  prev 9f2c…a41e"]],
    [["w", "hash"], ["", "   997f…5361  "], ["g", "chain verified"]],
    [["w", "batch"], ["", "  Ed25519 signed · Merkle root 4be1…"]],
    [["g", "exported: SIEM (OCSF) · Cyber Digital Twin"]],
  ],
];
