"use client";

import React from "react";
import Link from "next/link";
import type { AirlockSection, SectionTabItem } from "@/lib/navigation";

export function SectionTabs({
  tabs,
  activeSection,
}: {
  tabs: SectionTabItem[];
  activeSection: AirlockSection;
}) {
  if (tabs.length <= 1) return null;

  return (
    <div
      role="tablist"
      aria-label="Section Views"
      className="flex items-center gap-1.5 overflow-x-auto border-b border-hairline/70 pb-3"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeSection;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            role="tab"
            aria-selected={isActive}
            className={`shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
              isActive
                ? "border-dutchOrange bg-action text-white shadow-sm"
                : "border-transparent text-secondary hover:border-hairline hover:bg-subtle hover:text-primary"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
