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

const SHELL_RADIUS = "rounded-[1.75rem]";
const CORE_RADIUS = "rounded-[calc(1.75rem-0.375rem-1px)]";
const LIFT = "transition-transform duration-300 ease-spring motion-reduce:transition-none";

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
          ? "group/plate flex flex-col border border-dutchOrange/60 bg-bezel p-1.5 text-primary shadow-plate"
          : "group/plate flex flex-col border border-hairline bg-bezel p-1.5 text-primary shadow-plate",
        SHELL_RADIUS,
        "transition-colors duration-300 ease-out-soft motion-reduce:transition-none",
        hoverEffect && "hover:border-dutchOrange/50 focus-visible:border-dutchOrange/50",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dutchOrange focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
        className
      ),
      core: join(
        "relative flex-1 bg-surface shadow-bezel-inset",
        CORE_RADIUS,
        LIFT,
        hoverEffect &&
          "can-hover:group-hover/plate:-translate-y-[2px] group-focus-visible/plate:-translate-y-[2px] motion-reduce:group-hover/plate:translate-y-0 motion-reduce:group-focus-visible/plate:translate-y-0",
        spotlight && "overflow-hidden",
        innerClassName
      ),
    };
  }
  const flat = variant === "outlined" ? "bg-canvas" : "bg-subtle";
  return {
    shell: join(
      "relative rounded-2xl border border-hairline text-primary",
      flat,
      "transition-[transform,border-color] duration-300 ease-spring motion-reduce:transition-none",
      hoverEffect &&
        "can-hover:hover:-translate-y-[2px] hover:border-dutchOrange/50 motion-reduce:hover:translate-y-0",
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
