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
      className="flex items-center gap-1 overflow-x-auto border-b border-hairline pb-2"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeSection;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            role="tab"
            aria-selected={isActive}
            className={`shrink-0 cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
              isActive
                ? "bg-dutchOrange/12 text-dutchOrange ring-1 ring-inset ring-dutchOrange/30"
                : "text-secondary hover:bg-subtle hover:text-primary"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
