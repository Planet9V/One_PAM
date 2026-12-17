"use client";

import React, { useEffect, useState } from "react";

interface AmbientHeroMediaProps {
  imageSrc: string;
  imageAlt: string;
  videoSrc?: string | null;
}

/**
 * Renders the Nano Banana high-resolution hero image immediately and progressively
 * cross-fades in a muted, looping ambient Gemini video when reduced motion is off.
 */
export function AmbientHeroMedia({
  imageSrc,
  imageAlt,
  videoSrc = null,
}: AmbientHeroMediaProps) {
  const [allowVideo, setAllowVideo] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    if (!videoSrc) {
      setAllowVideo(false);
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (!reduced) {
      setAllowVideo(true);
      setVideoError(false);
    }
  }, [videoSrc]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <img
        src={imageSrc}
        alt={imageAlt}
        className={`h-full w-full object-cover object-center scale-[1.02] transition-opacity duration-700 ${
          allowVideo && videoReady && !videoError ? "opacity-0" : "opacity-75"
        }`}
      />
      {allowVideo && videoSrc && !videoError ? (
        <video
          src={videoSrc}
          poster={imageSrc}
          autoPlay
          muted
          loop
          playsInline
          onLoadedData={() => setVideoReady(true)}
          onError={() => setVideoError(true)}
          className={`absolute inset-0 h-full w-full object-cover object-center scale-[1.02] transition-opacity duration-700 ${
            videoReady ? "opacity-75" : "opacity-0"
          }`}
        />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-r from-[#07080A] via-[#07080A]/75 to-[#07080A]/30" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#07080A]/60 via-transparent to-[#07080A]" />
      <div className="al-ambient-vignette absolute inset-0" />
      <div className="al-cinema-grain absolute inset-0" />
    </div>
  );
}
