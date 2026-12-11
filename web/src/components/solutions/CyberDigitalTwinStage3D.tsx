"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ArrowUpRight, Box, Pause, Play, Sparkles } from "lucide-react";
import {
  CDT_SCENE_BLUEPRINTS,
  type CdtSceneSlug,
} from "@/components/solutions/commercialStoryConfig";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type CdtArchMode = "legacy" | "jit" | "oneway";

interface CyberDigitalTwinStage3DProps {
  defaultScene: CdtSceneSlug;
  allowSceneSwitcher?: boolean;
  onExploreCdtPilot?: (summaryText: string) => void;
}

const DEMO_SANDBOX_URL =
  process.env.NEXT_PUBLIC_DEMO_SANDBOX_URL || "https://demo.eigenia.nl";

/**
 * Interactive WebGL Three.js facility walkthrough loading genuine Eigenia Cyber Digital Twin
 * (CDT) `.glb` equipment models, synchronized 2D Purdue pathway rows, and live OneWay diode streams.
 */
export function CyberDigitalTwinStage3D({
  defaultScene,
  allowSceneSwitcher = false,
  onExploreCdtPilot,
}: CyberDigitalTwinStage3DProps) {
  const [sceneSlug, setSceneSlug] = useState<CdtSceneSlug>(defaultScene);
  const [archMode, setArchMode] = useState<CdtArchMode>("oneway");
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [softFrozen, setSoftFrozen] = useState(false);
  const [modelsLoadedCount, setModelsLoadedCount] = useState(0);
  const [webglFallback, setWebglFallback] = useState(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const archModeRef = useRef<CdtArchMode>(archMode);
  const softFrozenRef = useRef<boolean>(softFrozen);
  const targetCamRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const targetLookRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const shouldLerpCamRef = useRef(false);

  const blueprint = CDT_SCENE_BLUEPRINTS[sceneSlug];
  const activeChapter = blueprint.chapters[activeChapterIdx] ?? blueprint.chapters[0];

  useEffect(() => {
    setSceneSlug(defaultScene);
    setActiveChapterIdx(0);
  }, [defaultScene]);

  useEffect(() => {
    archModeRef.current = archMode;
  }, [archMode]);

  useEffect(() => {
    softFrozenRef.current = softFrozen;
  }, [softFrozen]);

  useEffect(() => {
    const chap = blueprint.chapters[activeChapterIdx] ?? blueprint.chapters[0];
    targetCamRef.current.set(...chap.cameraPosition);
    targetLookRef.current.set(...chap.lookAt);
    shouldLerpCamRef.current = true;
  }, [blueprint, activeChapterIdx]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    setModelsLoadedCount(0);
    setWebglFallback(false);

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglFallback(true);
      return;
    }

    const width = Math.max(320, host.clientWidth || 760);
    const height = Math.max(320, host.clientHeight || 480);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.className = "h-full w-full block cursor-grab active:cursor-grabbing";
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x090b10, 0.045);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    const initialChap = blueprint.chapters[0];
    camera.position.set(...initialChap.cameraPosition);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 4;
    controls.maxDistance = 16;
    controls.target.set(...initialChap.lookAt);

    const stopCamLerp = () => {
      shouldLerpCamRef.current = false;
    };
    controls.addEventListener("start", stopCamLerp);

    // Studio Lighting
    const hemi = new THREE.HemisphereLight(0xc8dcff, 0x161412, 1.35);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffb478, 2.1);
    keyLight.position.set(6, 10, 7);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x34d399, 1.3);
    rimLight.position.set(-7, 5, -6);
    scene.add(rimLight);

    // Architectural Grid Floor
    const grid = new THREE.GridHelper(18, 24, 0x2a3140, 0x181c26);
    scene.add(grid);

    const groupRoot = new THREE.Group();
    scene.add(groupRoot);

    // Equipment nodes + glowing status plinths
    const loader = new GLTFLoader();
    let disposed = false;

    blueprint.equipment.forEach((node) => {
      const nodeGroup = new THREE.Group();
      nodeGroup.position.set(...node.position);
      groupRoot.add(nodeGroup);

      // Glowing obsidian pedestal ring
      const ringGeo = new THREE.RingGeometry(0.68, 0.78, 40);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(node.accentHex),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.02;
      nodeGroup.add(ring);

      // Placeholder wireframe box until GLB resolves
      const placeholderGeo = new THREE.BoxGeometry(0.95, 1.0, 0.95);
      const placeholderEdges = new THREE.EdgesGeometry(placeholderGeo);
      const placeholder = new THREE.LineSegments(
        placeholderEdges,
        new THREE.LineBasicMaterial({ color: new THREE.Color(node.accentHex), transparent: true, opacity: 0.45 })
      );
      placeholder.position.y = 0.55;
      nodeGroup.add(placeholder);

      loader.load(
        node.modelUrl,
        (gltf) => {
          if (disposed) return;
          nodeGroup.remove(placeholder);
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z, 0.01);
          const scale = node.targetScale / maxDim;
          model.scale.setScalar(scale);

          const scaledBox = new THREE.Box3().setFromObject(model);
          const center = new THREE.Vector3();
          scaledBox.getCenter(center);
          model.position.x -= center.x;
          model.position.z -= center.z;
          model.position.y -= scaledBox.min.y - 0.04;
          nodeGroup.add(model);
          setModelsLoadedCount((c) => c + 1);
        },
        undefined,
        () => {
          // Keep clean wireframe fallback if GLB fails
        }
      );
    });

    // Dynamic Connection Curves & Flowing Telemetry Pulses
    const pEdge = new THREE.Vector3(...blueprint.equipment[0].position).setY(0.7);
    const pAirlock = new THREE.Vector3(...blueprint.equipment[1].position).setY(0.8);
    const pAsset = new THREE.Vector3(...blueprint.equipment[2].position).setY(0.85);
    const pDiode = new THREE.Vector3(...blueprint.equipment[3].position).setY(0.65);

    const accessCurve = new THREE.CatmullRomCurve3([pEdge, pAirlock, pAsset]);
    const accessGeo = new THREE.TubeGeometry(accessCurve, 40, 0.035, 8, false);
    const accessMat = new THREE.MeshBasicMaterial({
      color: 0xe05a10,
      transparent: true,
      opacity: 0.8,
    });
    const accessTube = new THREE.Mesh(accessGeo, accessMat);
    groupRoot.add(accessTube);

    const diodeCurve = new THREE.CatmullRomCurve3([
      pAsset,
      pDiode,
      new THREE.Vector3(-4.2, 1.35, -3.1),
    ]);
    const diodeGeo = new THREE.TubeGeometry(diodeCurve, 40, 0.035, 8, false);
    const diodeMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.9,
    });
    const diodeTube = new THREE.Mesh(diodeGeo, diodeMat);
    groupRoot.add(diodeTube);

    const pulseGeo = new THREE.SphereGeometry(0.11, 14, 14);
    const accessPulseMat = new THREE.MeshBasicMaterial({ color: 0xffb36b });
    const diodePulseMat = new THREE.MeshBasicMaterial({ color: 0x6ee7b7 });
    const accessPulses = [0, 0.33, 0.66].map((offset) => {
      const m = new THREE.Mesh(pulseGeo, accessPulseMat);
      groupRoot.add(m);
      return { mesh: m, offset };
    });
    const diodePulses = [0.1, 0.55].map((offset) => {
      const m = new THREE.Mesh(pulseGeo, diodePulseMat);
      groupRoot.add(m);
      return { mesh: m, offset };
    });

    const handleResize = () => {
      if (!host || !renderer) return;
      const w = Math.max(320, host.clientWidth);
      const h = Math.max(320, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(host);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      if (disposed || !renderer) return;
      rafId = window.requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      if (shouldLerpCamRef.current) {
        camera.position.lerp(targetCamRef.current, 0.07);
        controls.target.lerp(targetLookRef.current, 0.08);
        if (camera.position.distanceTo(targetCamRef.current) < 0.06) {
          shouldLerpCamRef.current = false;
        }
      }
      controls.update();

      const mode = archModeRef.current;
      const frozen = softFrozenRef.current;

      accessMat.color.setHex(mode === "legacy" ? 0xef4444 : frozen ? 0xf59e0b : 0xe05a10);
      accessPulseMat.color.setHex(mode === "legacy" ? 0xfca5a5 : frozen ? 0xfde68a : 0xffb36b);

      const showDiode = mode === "oneway";
      diodeTube.visible = showDiode;
      diodePulses.forEach((p) => {
        p.mesh.visible = showDiode;
      });

      const speed = frozen ? 0.08 : 0.28;
      accessPulses.forEach((p) => {
        const u = (elapsed * speed + p.offset) % 1;
        p.mesh.position.copy(accessCurve.getPointAt(u));
      });
      diodePulses.forEach((p) => {
        const u = (elapsed * 0.34 + p.offset) % 1;
        p.mesh.position.copy(diodeCurve.getPointAt(u));
      });

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener("start", stopCamLerp);
      controls.dispose();
      renderer?.dispose();
    };
  }, [blueprint]);

  return (
    <section
      id="cdt-stage"
      className="border-b border-hairline bg-[#0b0d12] py-20 text-[#f8fafc]"
    >
      <div className="mx-auto max-w-7xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-dutchOrange">
              POWERED BY EIGENIA CYBER DIGITAL TWIN (CDT) · 3D FACILITY WALKTHROUGH
            </p>
            <h2 className="mt-2 font-serif text-4xl font-normal leading-tight tracking-tight sm:text-5xl">
              Real 3D equipment twins meet 90-second Airlock containment.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">
              {blueprint.facilityTitle} — inspect genuine Cyber Digital Twin 3D OT equipment
              models, switch between Flat VPN vs. Airlock vs. Eigenia OneWay, and drag anywhere to
              orbit.
            </p>
          </div>

          {/* 3-State Architecture Toggle */}
          <div className="flex flex-wrap rounded-xl border border-white/10 bg-[#12151c] p-1">
            {(
              [
                { id: "legacy", label: "Before (Flat VPN)" },
                { id: "jit", label: "Airlock JIT" },
                { id: "oneway", label: "Airlock + OneWay Diode" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setArchMode(opt.id)}
                className={`rounded-lg px-3.5 py-2 font-mono text-xs transition ${
                  archMode === opt.id
                    ? "bg-[#1a1f2b] text-white ring-1 ring-dutchOrange/70"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Hub Switcher across Grid / Factory / Water */}
        {allowSceneSwitcher ? (
          <div className="mt-6 flex flex-wrap gap-2">
            {(Object.keys(CDT_SCENE_BLUEPRINTS) as CdtSceneSlug[]).map((slugKey) => (
              <Button
                key={slugKey}
                type="button"
                size="sm"
                variant={sceneSlug === slugKey ? "default" : "outline"}
                onClick={() => {
                  setSceneSlug(slugKey);
                  setActiveChapterIdx(0);
                }}
              >
                <Box className="size-3.5" data-icon="inline-start" />
                {CDT_SCENE_BLUEPRINTS[slugKey].tabLabel}
              </Button>
            ))}
          </div>
        ) : null}

        {/* Dual Synchronized 3D Viewport + 2D Pathway Inspector */}
        <div className="mt-6 grid gap-5 lg:grid-cols-12">
          <div className="relative flex min-h-[500px] flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#0f131b] to-[#080a0f] lg:col-span-8">
            {webglFallback ? (
              <div className="flex h-[500px] flex-col items-center justify-center p-8 text-center">
                <Box className="size-10 text-dutchOrange" />
                <p className="mt-3 text-sm font-semibold text-white">
                  3D Cyber Digital Twin Blueprint ({blueprint.facilityTitle})
                </p>
                <p className="mt-1 max-w-md text-xs text-zinc-400">
                  Interactive WebGL requires hardware acceleration in your browser. All 4 CDT models
                  and camera chapters remain inspectable in the pathway panel.
                </p>
              </div>
            ) : (
              <div ref={canvasHostRef} className="h-[500px] w-full" />
            )}

            {/* Top HUD Pill */}
            <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap items-center gap-2 rounded-full border border-white/10 bg-[#0b0d12]/80 px-3.5 py-1.5 font-mono text-[11px] text-zinc-300 backdrop-blur-md">
              <span className="size-2 rounded-full bg-emerald-400" />
              <span>
                DRAG TO ORBIT · {modelsLoadedCount}/{blueprint.equipment.length} CDT GLB MODELS LOADED
              </span>
            </div>

            {/* Bottom 4 Camera Chapters */}
            <div className="grid grid-cols-2 gap-2 border-t border-white/10 bg-[#0b0d12]/90 p-3 sm:grid-cols-4">
              {blueprint.chapters.map((chap, idx) => (
                <button
                  key={chap.id}
                  type="button"
                  onClick={() => setActiveChapterIdx(idx)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition ${
                    activeChapterIdx === idx
                      ? "border-dutchOrange bg-dutchOrange/15 text-white"
                      : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/25"
                  }`}
                >
                  <span className="block font-mono text-[10px] font-semibold text-dutchOrange">
                    {chap.shortTag}
                  </span>
                  <span className="mt-0.5 block text-xs font-semibold text-white">
                    {chap.title}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-zinc-400">{chap.subtitle}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Right Synchronized 2D Inspector + CDT Promotion */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#12151c] p-5 lg:col-span-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                <span>SYNCHRONIZED 2D PATHWAY</span>
                <span className="text-emerald-400">{activeChapter.pathwayBadge}</span>
              </div>
              <div className="space-y-2 rounded-xl border border-white/10 bg-[#0b0d12] p-3">
                {blueprint.chapters.map((chap, idx) => (
                  <button
                    key={chap.id}
                    type="button"
                    onClick={() => setActiveChapterIdx(idx)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition ${
                      activeChapterIdx === idx
                        ? "border-dutchOrange bg-dutchOrange/15 text-white"
                        : "border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/20"
                    }`}
                  >
                    <span className="leading-snug">{chap.pathwayTitle}</span>
                    <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] font-semibold text-dutchOrange">
                      {chap.pathwayBadge}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Live Soft-Freeze Action on 3D Model */}
            <div
              className={`rounded-xl border p-4 transition-colors ${
                softFrozen
                  ? "border-amber-400/60 bg-amber-950/30"
                  : "border-dutchOrange/35 bg-[#161a24]"
              }`}
            >
              <div className="flex items-center justify-between font-mono text-[10.5px]">
                <span className={softFrozen ? "text-amber-300" : "text-emerald-400"}>
                  {softFrozen ? "STEP-UP FREEZE · STREAM HELD" : "LIVE 3D TELEMETRY STREAM"}
                </span>
                <span className="text-zinc-400">{blueprint.cdtMetricBadge}</span>
              </div>
              <p className="mt-2 text-xs text-zinc-300">
                {softFrozen
                  ? "Packet writes slowed cleanly inside the 3D twin—target OT link stays alive."
                  : "Green optical packets flow strictly outbound via Eigenia OneWay while JIT tokens expire automatically."}
              </p>
              <div className="mt-3 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setSoftFrozen((prev) => !prev)}
                  className="flex-1"
                >
                  {softFrozen ? (
                    <>
                      <Play className="size-3.5" data-icon="inline-start" />
                      Resume 3D Flow
                    </>
                  ) : (
                    <>
                      <Pause className="size-3.5" data-icon="inline-start" />
                      Test Soft-Freeze in 3D
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Cyber Digital Twin Cross-Promotion */}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-emerald-400" />
                <Badge variant="success">EIGENIA CYBER DIGITAL TWIN</Badge>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-300">{blueprint.cdtSummary}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {onExploreCdtPilot ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      onExploreCdtPilot(
                        `Requesting combined Eigenia Airlock + Eigenia Cyber Digital Twin (CDT) + OneWay walkthrough for ${blueprint.facilityTitle}.`
                      )
                    }
                  >
                    Bundle Airlock + CDT Twin
                  </Button>
                ) : (
                  <Button asChild size="sm" variant="outline">
                    <a href={`${DEMO_SANDBOX_URL}/audits`} target="_blank" rel="noreferrer">
                      Inspect CDT Merkle Ledger
                      <ArrowUpRight className="size-3.5" data-icon="inline-end" />
                    </a>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
