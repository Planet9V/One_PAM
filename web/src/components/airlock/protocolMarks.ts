/**
 * ProtocolMatrix marks: the approved mockup's reading of each Table 4 cell (3 Dec 2026), not the paper's. "f" carried
 * as described, "h" the paper's cell notes a limit, "n" not carried natively. The cell text itself is the paper's
 * (PROTOCOLS in lib/airlock/whitepaper.ts). Rows in the mockup's order, Airlock first.
 */
import type { PlatformId } from "@/lib/airlock/whitepaper";

export type Mark = "f" | "h" | "n";
export const PROTOCOL_ROWS: { id: PlatformId; marks: readonly [Mark, Mark, Mark, Mark, Mark, Mark] }[] = [
  { id: "airlock", marks: ["f", "f", "f", "f", "f", "f"] },
  { id: "diy", marks: ["h", "h", "h", "h", "h", "n"] },
  { id: "teleport", marks: ["f", "f", "h", "f", "f", "f"] },
  { id: "claroty", marks: ["f", "f", "f", "h", "f", "f"] },
  { id: "beyondtrust", marks: ["f", "f", "f", "f", "f", "f"] },
  { id: "cyberark", marks: ["f", "f", "h", "f", "f", "f"] },
  { id: "delinea", marks: ["f", "f", "h", "h", "f", "f"] },
];
