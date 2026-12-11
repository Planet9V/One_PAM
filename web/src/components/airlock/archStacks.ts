/**
 * The server stacks ArchitectureStack draws for the five models of Table 1 and Figure 2: what a buyer has to stand
 * up, as the approved mockup drew it (3 Dec 2026). Labels are component and product names, so they are not
 * translated. "paid": a paid OS, database or appliance licence; "cloud": the vendor's cloud. Drawn bottom up.
 */
export type ServerKind = "paid" | "cloud" | "plain";
export const ARCH_STACKS: Record<1 | 2 | 3 | 4 | 5, readonly (readonly [string, ServerKind])[]> = {
  1: [["Vault", "paid"], ["PVWA / IIS", "paid"], ["CPM", "paid"], ["PSM / RDSH", "paid"], ["DR Vault / MSSQL", "paid"]],
  2: [["B-Series primary", "paid"], ["ATLAS traffic node", "paid"], ["ATLAS traffic node", "paid"]],
  3: [["Site edge RSA-4096", "plain"], ["Site edge RSA-4096", "plain"], ["AWS / Aurora Access Manager", "cloud"]],
  4: [["Auth", "plain"], ["Proxy", "plain"], ["CA / host agents", "plain"]],
  5: [["Linux host A · PG18 · Valkey 8", "plain"], ["Linux host B · PG18 · Valkey 8", "plain"]],
};

/** How much of each transparency band's source a buyer can read, for the bar above its card (Figure 2's spectrum). */
export const TRANSPARENCY_FILL = [1, 0.5, 0] as const;
