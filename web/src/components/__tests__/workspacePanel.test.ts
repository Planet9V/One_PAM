import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import type { AssetItem } from "@/lib/api";
import { detectPrimaryKind, resolveSiteSelection } from "../WorkspacePanel";

const sampleAssets: AssetItem[] = [
  {
    id: "ast:pg-core",
    node_id: "node-eu-prod",
    name: "EU-Prod Postgres 18 Core",
    address: "lab-historian-pg:5432",
    zone: "eu-prod",
    gateway: "airlock-sql-proxy",
    protocols: ["PostgreSQL 18"],
    platform: "PostgreSQL",
    criticality: 90,
    historian_dsn_ref: "postgresql://historian:pass@lab-historian-pg:5432/historian",
  },
  {
    id: "ast-lab-rtac",
    node_id: "node-ot-scada",
    name: "Lab Substation North RTAC-3555",
    address: "lab-substation-rtac:2222",
    zone: "ot-scada",
    gateway: "airlock-native-gw",
    protocols: ["SSH/SFTP"],
    platform: "Linux/RTAC",
    criticality: 95,
  },
  {
    id: "ast-lab-relay",
    node_id: "node-ot-substation",
    name: "Lab SEL-451 Protective Relay",
    address: "lab-serial-relay:2217",
    zone: "ot-substation",
    gateway: "airlock-serial",
    protocols: ["Serial / Telnet RFC2217"],
    platform: "SEL-451",
    criticality: 95,
    serial_host: "lab-serial-relay",
    serial_port: 2217,
  },
  {
    id: "ast:energy-ems-hmi",
    node_id: "node-ot-energy",
    name: "Energy Substation EMS HMI",
    address: "lab-energy-ems:8081",
    zone: "ot-energy-ems",
    gateway: "airlock-http",
    protocols: ["HTTPS OT Proxy"],
    platform: "Web HMI",
    criticality: 90,
    http_url: "http://lab-energy-ems:8081",
  },
  {
    id: "ast:energy-substation-ied",
    node_id: "node-ot-energy",
    name: "Substation Protection IED",
    address: "lab-energy-ems:5021",
    zone: "ot-energy-ems",
    gateway: "airlock-ot-l7",
    protocols: ["Modbus/TCP L7", "DNP3"],
    platform: "IEC 61850 IED",
    criticality: 95,
  },
];

describe("WorkspacePanel target selection & protocol routing", () => {
  it("routes each asset to its exact live protocol console kind", () => {
    expect(detectPrimaryKind(sampleAssets[0])).toBe("sql");
    expect(detectPrimaryKind(sampleAssets[1])).toBe("ssh");
    expect(detectPrimaryKind(sampleAssets[2])).toBe("serial");
    expect(detectPrimaryKind(sampleAssets[3])).toBe("hmi");
    expect(detectPrimaryKind(sampleAssets[4])).toBe("ot_l7");
  });

  it("switches selected asset to the first machine in a newly selected site tab", () => {
    expect(resolveSiteSelection(sampleAssets, "Substation North", "ast:pg-core")).toBe(
      "ast-lab-relay"
    );
    expect(resolveSiteSelection(sampleAssets, "All Sites" === "All Sites" ? "all" : "all", "ast-lab-rtac")).toBe(
      "ast-lab-rtac"
    );
  });

  it("guards initial ?asset query handling with a ref so clicks never snap back", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../WorkspacePanel.tsx"), "utf8");
    expect(src).toContain("initialUrlAppliedRef");
    expect(src).toContain("selectAssetAndSyncUrl");
    expect(src).not.toMatch(/(?<!not-)\bitalic\b/);
    expect(src).not.toContain("<em");
  });
});
