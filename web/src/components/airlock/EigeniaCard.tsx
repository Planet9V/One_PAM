"use client";

import React from "react";
import Link from "next/link";

type Variant = "elevated" | "outlined" | "subtle";

interface EigeniaCardBaseProps {
  variant?: Variant;
  hoverEffect?: boolean;
  /** Elevated only: Dutch Orange shell border to highlight the lead plate in a row. */
  accent?: boolean;
  /** Enables a subtle cursor-following radial Dutch Orange spotlight inside the core. */
  spotlight?: boolean;
  className?: string;
  innerClassName?: string;
  children: React.ReactNode;
}

export interface EigeniaCardProps
  extends EigeniaCardBaseProps,
    Omit<React.HTMLAttributes<HTMLElement>, "children" | "className"> {
  href?: undefined;
  as?: "div" | "article" | "li" | "section";
}

export interface EigeniaCardLinkProps
  extends EigeniaCardBaseProps,
    Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "className" | "href"> {
  href: string;
  external?: boolean;
}

const SHELL_RADIUS = "rounded-xl";
const CORE_RADIUS = "rounded-xl";
const LIFT = "transition-transform duration-200 ease-out motion-reduce:transition-none";

function join(...parts: Array<string | false | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function plateClasses(
  variant: Variant,
  hoverEffect: boolean,
  className: string,
  innerClassName: string,
  accent = false,
  spotlight = false
) {
  if (variant === "elevated") {
    return {
      shell: join(
        accent
          ? "group/plate flex flex-col border border-dutchOrange/50 bg-surface text-primary shadow-card"
          : "group/plate flex flex-col border border-hairline bg-surface text-primary shadow-card",
        SHELL_RADIUS,
        "transition-colors duration-200 motion-reduce:transition-none",
        hoverEffect && "hover:border-dutchOrange/40 focus-visible:border-dutchOrange/50",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dutchOrange focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
        className
      ),
      core: join(
        "relative flex-1 bg-transparent",
        CORE_RADIUS,
        LIFT,
        spotlight && "overflow-hidden",
        innerClassName
      ),
    };
  }
  const surfaceKind =
    variant === "outlined"
      ? "border border-hairline bg-surface"
      : "border border-hairline bg-subtle";
  return {
    shell: join(
      "relative rounded-xl text-primary",
      surfaceKind,
      "transition-colors duration-200 motion-reduce:transition-none",
      hoverEffect && "hover:border-dutchOrange/40",
      className,
      innerClassName
    ),
    core: null,
  };
}

function handlePointerMove(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--mx", `${Math.round(e.clientX - r.left)}px`);
  el.style.setProperty("--my", `${Math.round(e.clientY - r.top)}px`);
}

/**
 * Concentric double-bezel plate with spring hover lift and optional cursor spotlight.
 */
export function EigeniaCard({
  variant = "elevated",
  hoverEffect = true,
  accent = false,
  spotlight = false,
  className = "",
  innerClassName = "",
  children,
  as: Tag = "div",
  onPointerMove,
  ...rest
}: EigeniaCardProps) {
  const { shell, core } = plateClasses(
    variant,
    hoverEffect,
    className,
    innerClassName,
    accent,
    spotlight
  );
  const spotLayer = spotlight ? (
    <span
      aria-hidden
      className="how-spot pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover/plate:opacity-100"
    />
  ) : null;

  return (
    <Tag
      {...rest}
      className={shell}
      onPointerMove={(e: React.PointerEvent<HTMLElement>) => {
        if (spotlight) handlePointerMove(e);
        onPointerMove?.(e);
      }}
    >
      {core === null ? (
        <>
          {spotLayer}
          {children}
        </>
      ) : (
        <div className={core}>
          {spotLayer}
          {children}
        </div>
      )}
    </Tag>
  );
}

/**
 * Link variant of the Eigenia double-bezel plate.
 */
export function EigeniaCardLink({
  variant = "elevated",
  hoverEffect = true,
  accent = false,
  spotlight = true,
  className = "",
  innerClassName = "",
  children,
  href,
  external = false,
  onPointerMove,
  ...anchorProps
}: EigeniaCardLinkProps) {
  const { shell, core } = plateClasses(
    variant,
    hoverEffect,
    className,
    innerClassName,
    accent,
    spotlight
  );
  const spotLayer = spotlight ? (
    <span
      aria-hidden
      className="how-spot pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover/plate:opacity-100"
    />
  ) : null;

  const body =
    core === null ? (
      <>
        {spotLayer}
        {children}
      </>
    ) : (
      <div className={core}>
        {spotLayer}
        {children}
      </div>
    );

  const moveHandler = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (spotlight) handlePointerMove(e);
    onPointerMove?.(e);
  };

  if (external) {
    return (
      <a
        {...anchorProps}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={shell}
        onPointerMove={moveHandler}
      >
        {body}
      </a>
    );
  }
  return (
    <Link {...anchorProps} href={href} className={shell} onPointerMove={moveHandler}>
      {body}
    </Link>
  );
}
