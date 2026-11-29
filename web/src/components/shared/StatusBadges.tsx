import React from "react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import type { CardStatus, SentinelPolicy } from "@/lib/api";

export function getRiskVariant(score: number): NonNullable<BadgeProps["variant"]> {
  if (score >= 90) return "danger";
  if (score >= 70) return "accent";
  if (score >= 40) return "warning";
  return "success";
}

export function getPolicyVariant(
  policy: SentinelPolicy | string
): NonNullable<BadgeProps["variant"]> {
  switch (policy) {
    case "AUTO_KILL":
      return "danger";
    case "STEP_UP":
      return "accent";
    case "WARN":
      return "warning";
    default:
      return "success";
  }
}

export function getCardStatusVariant(status: CardStatus): NonNullable<BadgeProps["variant"]> {
  switch (status) {
    case "active":
      return "success";
    case "configured":
      return "info";
    case "onboarding":
      return "warning";
    default:
      return "default";
  }
}

export function RiskBadge({
  score,
  label,
}: {
  score: number;
  label?: string;
}) {
  return <Badge variant={getRiskVariant(score)}>{label ?? `risk ${score}`}</Badge>;
}

export function PolicyBadge({ policy }: { policy: SentinelPolicy | string }) {
  return <Badge variant={getPolicyVariant(policy)}>{policy}</Badge>;
}

export function CardStatusBadge({ status }: { status: CardStatus }) {
  return <Badge variant={getCardStatusVariant(status)}>{status}</Badge>;
}
