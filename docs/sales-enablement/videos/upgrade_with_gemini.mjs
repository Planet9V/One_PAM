#!/usr/bin/env node
/**
 * @file upgrade_with_gemini.mjs
 * Upgrades all 4 Eigenia Airlock explainer videos with real Gemini Cinema media:
 *   1. 1080p seamless architectural motion loops via `gemini-omni-1.2-flash`
 *   2. 24 kHz neural executive narration via `gemini-3.8-flash-tts`
 *   3. Bespoke dark-obsidian instrumental score via `lyria-3.5`
 *   4. Automatic 1080p H.264/AAC composite + .srt rebuild via build_explainer_videos.mjs
 *
 * Dual transport:
 *   - Uses macOS Keychain credentials via `gemini-api` CLI by default (zero .env needed)
 *   - Automatically uses Node.js REST `fetch` if `GEMINI_API_KEY` is exported or set in `.env`
 */

import { execFile as execFileCb, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { GEMINI_ASSETS_DIR, VIDEOS } from "./build_explainer_videos.mjs";

const execFileAsync = promisify(execFileCb);

const VIDEOS_DIR = path.dirname(new URL(import.meta.url).pathname);
const REPO_ROOT = path.resolve(VIDEOS_DIR, "../../..");
const NANO_STILLS_DIR = path.join(VIDEOS_DIR, "nano-banana-stills");
const MOTION_DIR = path.join(GEMINI_ASSETS_DIR, "motion");
const TTS_DIR = path.join(GEMINI_ASSETS_DIR, "tts");
const MUSIC_DIR = path.join(GEMINI_ASSETS_DIR, "music");

const MOTION_SPECS = [
  {
    videoId: "airlock-core-explainer",
    still: "airlock-core-hero.png",
    outFile: "airlock-core-bg.mp4",
    prompt:
      "Ultra-slow architectural camera glide inside a dark obsidian security airlock corridor illuminated by subtle warm Dutch-orange perimeter glass reflections and soft volumetric haze. Maintain structural precision, zero text, zero logos, zero people. Smooth imperceptible 10-second seamless ambient loop.",
  },
  {
    videoId: "airlock-grid-explainer",
    still: "airlock-grid-hero.png",
    outFile: "airlock-grid-bg.mp4",
    prompt:
      "Subtle atmospheric dusk cinematography across a high-voltage electric cooperative substation architectural bay behind dark tinted acoustic glass, gentle warm amber indicator shimmer and faint evening mist drifting calmly. Zero text, zero logos, zero people. Smooth imperceptible 10-second seamless ambient loop.",
  },
  {
    videoId: "airlock-factory-explainer",
    still: "airlock-factory-hero.png",
    outFile: "airlock-factory-bg.mp4",
    prompt:
      "Slow precision dolly along a sleek dark-glass industrial automation observation gallery overlooking softly lit brushed-steel robotic cells with warm amber light reflections. Zero text, zero logos, zero people. Smooth imperceptible 10-second seamless ambient loop.",
  },
  {
    videoId: "airlock-water-explainer",
    still: "airlock-water-hero.png",
    outFile: "airlock-water-bg.mp4",
    prompt:
      "Serene slow-motion optical glass perspective overlooking a pristine dark municipal water treatment clearwell basin with delicate emerald-cyan caustic water light ripples below warm amber architectural accents. Zero text, zero logos, zero people. Smooth imperceptible 10-second seamless ambient loop.",
  },
];

const MUSIC_PROMPT =
  "Minimalist modern architectural electronic ambient underscore for an enterprise engineering keynote. Warm deep analog bass drone, subtle muted glass harmonic pulses, calm authoritative precision mood, zero percussion, zero vocals, seamless continuous instrumental texture.";

/**
 * Parse command-line flags cleanly.
 */
function parseArgs(argv) {
  const getVal = (prefix, fallback = null) => {
    const hit = argv.find((a) => a.startsWith(prefix));
    return hit ? hit.slice(prefix.length) : fallback;
  };
  return {
    dryRun: argv.includes("--dry-run"),
    force: argv.includes("--force"),
    skipVideo: argv.includes("--skip-video"),
    skipTts: argv.includes("--skip-tts"),
    skipMusic: argv.includes("--skip-music"),
    assetsOnly: argv.includes("--assets-only"),
    useCli: argv.includes("--use-cli"),
    onlyId: getVal("--only="),
    voice: getVal("--voice=", "Alnilam"),
    style: getVal(
      "--style=",
      "Calm, authoritative, crisp executive keynote narration at a measured confident pace"
    ),
    resolution: getVal("--resolution=", "1080p"),
    ttsConcurrency: Math.max(1, parseInt(getVal("--tts-concurrency=", "3"), 10) || 3),
  };
}

/**
 * Read optional GEMINI_API_KEY from environment or gitignored repo `.env` without logging it.
 */
function resolveOptionalApiKey() {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return process.env.GEMINI_API_KEY.trim();
  }
  const dotenvPath = path.join(REPO_ROOT, ".env");
  if (!fs.existsSync(dotenvPath)) {
    return null;
  }
  try {
    const lines = fs.readFileSync(dotenvPath, "utf8").split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      if (key === "GEMINI_API_KEY") {
        const val = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
        return val || null;
      }
    }
  } catch (err) {
    console.error(`[WARN] Could not inspect ${dotenvPath}: ${err.message}`);
  }
  return null;
}

/**
 * Resolve installed `gemini-api` CLI binary path.
 */
function resolveGeminiCliBin() {
  const candidates = [
    process.env.GEMINI_API_BIN,
    path.join(os.homedir(), ".local/bin/gemini-api"),
    "/opt/homebrew/bin/gemini-api",
    "/usr/local/bin/gemini-api",
    "gemini-api",
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin === "gemini-api" || fs.existsSync(bin)) {
      const check = spawnSync(bin, ["version"], { encoding: "utf8" });
      if (check.status === 0) {
        return bin;
      }
    }
  }
  return null;
}

/**
 * Execute an async function with up to 3 attempts and exponential backoff.
 */
async function withRetries(label, fn, maxAttempts = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = sanitizeSecretText(err?.message || String(err));
      console.error(`[ERR] ${label} (attempt ${attempt}/${maxAttempts}): ${msg}`);
      if (attempt < maxAttempts) {
        const delayMs = 2000 * attempt;
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

/**
 * Redact potential API key tokens before printing errors to stderr.
 */
function sanitizeSecretText(text) {
  return String(text || "")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]")
    .replace(/AQ\.[0-9A-Za-z_-]{16,}/g, "[REDACTED_KEY]");
}

/**
 * Run `gemini-api` CLI safely via execFile and return trimmed stdout.
 */
async function runGeminiCli(cliBin, args, timeoutMs = 900_000) {
  const { stdout } = await execFileAsync(cliBin, args, {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout.trim();
}

/**
 * Parse JSON or plain path/ID output emitted by `gemini-api`.
 */
function parseCliOutputPathOrId(rawOut) {
  const trimmed = rawOut.trim();
  try {
    const parsed = JSON.parse(trimmed);
    return parsed.path || parsed.id || trimmed;
  } catch {
    const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return lines[lines.length - 1] || trimmed;
  }
}

/**
 * Execute a Gemini Interactions API JSON POST or GET request via native Node fetch.
 */
async function geminiRestFetch(apiKey, url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} from Gemini API: ${sanitizeSecretText(bodyText.slice(0, 400))}`);
  }
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return res.json();
  }
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Wrap raw 24 kHz mono PCM (audio/L16 or audio/pcm) inside a standard 44-byte RIFF WAV header.
 */
function ensureWavBuffer(buf, mimeType) {
  const lower = String(mimeType || "").toLowerCase();
  if (lower.includes("wav") || (buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "RIFF")) {
    return buf;
  }
  const header = Buffer.alloc(44);
  const sampleRate = 24000;
  const channels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + buf.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(buf.length, 40);
  return Buffer.concat([header, buf]);
}

/**
 * Extract first matching audio or video output payload from an Interactions API response.
 */
async function extractInteractionMedia(apiKey, interaction, kind) {
  const steps = interaction.outputs || interaction.steps || [];
  const items = [];
  for (const s of steps) {
    if (Array.isArray(s.content)) {
      items.push(...s.content);
    } else {
      items.push(s);
    }
  }
  const match = items.find(
    (c) =>
      c &&
      (c.type === kind ||
        String(c.mime_type || c.mimeType || "").startsWith(`${kind}/`) ||
        (kind === "video" && c.uri) ||
        (c.data && c.mime_type))
  );
  if (!match) {
    throw new Error(`No ${kind} payload found in Gemini response (${interaction.id || "no-id"})`);
  }
  const mimeType = match.mime_type || match.mimeType || (kind === "video" ? "video/mp4" : "audio/wav");
  if (match.data) {
    return { buffer: Buffer.from(match.data, "base64"), mimeType };
  }
  if (match.uri) {
    const dlUrl = match.uri.startsWith("http")
      ? match.uri
      : `https://generativelanguage.googleapis.com/v1beta/${match.uri.replace(/^\/+/, "")}?alt=media`;
    const buffer = await geminiRestFetch(apiKey, dlUrl, { method: "GET" });
    return { buffer, mimeType };
  }
  throw new Error(`Unsupported ${kind} payload structure in Gemini response`);
}

/**
 * Run bounded async concurrency over an array of tasks.
 */
async function runPool(items, concurrency, worker) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(concurrency, Math.max(items.length, 1)) }, async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      await worker(item);
    }
  });
  await Promise.all(workers);
}

/**
 * Generate seamless 10s 1080p looping background clips via gemini-omni-1.2-flash.
 */
async function generateMotionClips(ctx, targets) {
  fs.mkdirSync(MOTION_DIR, { recursive: true });
  const pending = targets
    .map((video) => MOTION_SPECS.find((m) => m.videoId === video.id))
    .filter(Boolean)
    .filter((spec) => ctx.opts.force || !fs.existsSync(path.join(MOTION_DIR, spec.outFile)));

  if (pending.length === 0) {
    console.log("[Stage 1/3] Motion clips already cached (pass --force to regenerate).");
    return;
  }

  console.log(`\n[Stage 1/3] Generating ${pending.length} x 1080p seamless motion clips (gemini-omni-1.2-flash)...`);

  if (ctx.mode === "cli") {
    const submitted = await Promise.all(
      pending.map((spec) =>
        withRetries(`motion submit ${spec.outFile}`, async () => {
          const stillPath = path.join(NANO_STILLS_DIR, spec.still);
          if (!fs.existsSync(stillPath)) {
            throw new Error(`Missing Nano Banana keyframe: ${stillPath}`);
          }
          const raw = await runGeminiCli(ctx.cliBin, [
            "video",
            `${spec.prompt} Use this image as both the starting frame and the final frame.`,
            "-m",
            "gemini-omni-1.2-flash",
            "-i",
            stillPath,
            "--aspect-ratio",
            "16:9",
            "--resolution",
            ctx.opts.resolution,
            "--body",
            '{"response_format":{"duration":"10s"}}',
            "--async",
          ]);
          const interactionId = parseCliOutputPathOrId(raw);
          console.log(`  [Queued] ${spec.outFile} -> ${interactionId}`);
          return { spec, interactionId };
        })
      )
    );

    await Promise.all(
      submitted.map(({ spec, interactionId }) =>
        withRetries(`motion resume ${spec.outFile}`, async () => {
          const outPath = path.join(MOTION_DIR, spec.outFile);
          const actual = parseCliOutputPathOrId(
            await runGeminiCli(
              ctx.cliBin,
              ["video", "--resume", interactionId, "--poll-timeout", "15m", "-o", "json", "--out", outPath],
              960_000
            )
          );
          console.log(`  [OK] Motion ready: ${actual}`);
        })
      )
    );
    return;
  }

  // REST transport fallback when GEMINI_API_KEY is explicitly configured
  await Promise.all(
    pending.map((spec) =>
      withRetries(`motion REST ${spec.outFile}`, async () => {
        const stillPath = path.join(NANO_STILLS_DIR, spec.still);
        const imgB64 = fs.readFileSync(stillPath).toString("base64");
        const created = await geminiRestFetch(
          ctx.apiKey,
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            body: JSON.stringify({
              background: true,
              model: "gemini-omni-1.2-flash",
              input: [
                {
                  type: "user_input",
                  content: [
                    { type: "image", mime_type: "image/png", data: imgB64 },
                    {
                      type: "text",
                      text: `${spec.prompt} Use this image as both the starting frame and the final frame.`,
                    },
                  ],
                },
              ],
              response_format: {
                type: "video",
                aspect_ratio: "16:9",
                resolution: ctx.opts.resolution,
                duration: "10s",
              },
              stream: false,
            }),
          }
        );

        let cur = created;
        const deadline = Date.now() + 900_000;
        while (["queued", "in_progress", "pending"].includes(cur.status)) {
          if (Date.now() > deadline) {
            throw new Error(`Timed out waiting for motion interaction ${cur.id}`);
          }
          await new Promise((r) => setTimeout(r, 8000));
          cur = await geminiRestFetch(
            ctx.apiKey,
            `https://generativelanguage.googleapis.com/v1beta/interactions/${cur.id}`,
            { method: "GET" }
          );
        }
        if (cur.status !== "completed" && cur.status !== "COMPLETED") {
          throw new Error(`Video interaction ended with status=${cur.status}`);
        }
        const { buffer } = await extractInteractionMedia(ctx.apiKey, cur, "video");
        const outPath = path.join(MOTION_DIR, spec.outFile);
        fs.writeFileSync(outPath, buffer);
        console.log(`  [OK] Motion ready: ${outPath}`);
      })
    )
  );
}

/**
 * Generate expressive 24 kHz neural narration WAVs via gemini-3.8-flash-tts.
 */
async function generateTtsTracks(ctx, targets) {
  fs.mkdirSync(TTS_DIR, { recursive: true });
  const jobs = [];
  for (const video of targets) {
    for (let i = 0; i < video.scenes.length; i++) {
      const outPath = path.join(TTS_DIR, `${video.id}_scene_${i}.wav`);
      if (ctx.opts.force || !fs.existsSync(outPath)) {
        jobs.push({ videoId: video.id, sceneIdx: i, text: video.scenes[i].narration, outPath });
      }
    }
  }

  if (jobs.length === 0) {
    console.log("[Stage 2/3] Gemini TTS tracks already cached (pass --force to regenerate).");
    return;
  }

  console.log(
    `\n[Stage 2/3] Synthesizing ${jobs.length} neural voiceover scenes (gemini-3.8-flash-tts, voice=${ctx.opts.voice})...`
  );

  await runPool(jobs, ctx.opts.ttsConcurrency, async (job) => {
    await withRetries(`tts ${job.videoId}#${job.sceneIdx}`, async () => {
      if (ctx.mode === "cli") {
        await runGeminiCli(ctx.cliBin, [
          "tts",
          job.text,
          "-m",
          "gemini-3.8-flash-tts",
          "-v",
          ctx.opts.voice,
          "--style",
          ctx.opts.style,
          "--language",
          "en-US",
          "-o",
          "json",
          "--out",
          job.outPath,
        ]);
      } else {
        const res = await geminiRestFetch(
          ctx.apiKey,
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            body: JSON.stringify({
              model: "gemini-3.8-flash-tts",
              generation_config: { speech_config: [{ voice: ctx.opts.voice }] },
              input: [
                {
                  type: "user_input",
                  content: [
                    {
                      type: "text",
                      text: job.text,
                      annotations: [{ type: "speech_metadata", style: ctx.opts.style }],
                    },
                  ],
                },
              ],
              response_format: { type: "audio" },
              store: false,
              stream: false,
            }),
          }
        );
        const { buffer, mimeType } = await extractInteractionMedia(ctx.apiKey, res, "audio");
        fs.writeFileSync(job.outPath, ensureWavBuffer(buffer, mimeType));
      }
      console.log(`  [OK] TTS: ${path.basename(job.outPath)}`);
    });
  });
}

/**
 * Generate cohesive dark-obsidian architectural underscore via lyria-3.5.
 */
async function generateMusicTrack(ctx) {
  fs.mkdirSync(MUSIC_DIR, { recursive: true });
  const existing = ["wav", "mp3", "m4a", "flac"]
    .map((ext) => path.join(MUSIC_DIR, `airlock-underscore.${ext}`))
    .find((p) => fs.existsSync(p) && fs.statSync(p).size > 0);

  if (existing && !ctx.opts.force) {
    console.log(`[Stage 3/3] Lyria score already cached (${path.basename(existing)}).`);
    return;
  }

  console.log("\n[Stage 3/3] Composing dark-obsidian architectural underscore (lyria-3.5)...");
  await withRetries("lyria underscore", async () => {
    const targetPlaceholder = path.join(MUSIC_DIR, "airlock-underscore.wav");
    if (ctx.mode === "cli") {
      const actualPath = parseCliOutputPathOrId(
        await runGeminiCli(ctx.cliBin, [
          "music",
          MUSIC_PROMPT,
          "-m",
          "lyria-3.5",
          "-o",
          "json",
          "--out",
          targetPlaceholder,
        ])
      );
      const ext = path.extname(actualPath) || ".wav";
      const normalizedDest = path.join(MUSIC_DIR, `airlock-underscore${ext}`);
      if (actualPath !== normalizedDest && fs.existsSync(actualPath)) {
        fs.renameSync(actualPath, normalizedDest);
      }
      console.log(`  [OK] Score ready: ${normalizedDest}`);
    } else {
      const res = await geminiRestFetch(
        ctx.apiKey,
        "https://generativelanguage.googleapis.com/v1beta/interactions",
        {
          method: "POST",
          body: JSON.stringify({
            model: "lyria-3.5",
            input: MUSIC_PROMPT,
            response_format: { type: "audio" },
            stream: false,
          }),
        }
      );
      const { buffer, mimeType } = await extractInteractionMedia(ctx.apiKey, res, "audio");
      const ext = mimeType.includes("mpeg") || mimeType.includes("mp3") ? ".mp3" : ".wav";
      const outPath = path.join(MUSIC_DIR, `airlock-underscore${ext}`);
      fs.writeFileSync(outPath, ext === ".wav" ? ensureWavBuffer(buffer, mimeType) : buffer);
      console.log(`  [OK] Score ready: ${outPath}`);
    }
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const targets = opts.onlyId ? VIDEOS.filter((v) => v.id === opts.onlyId) : VIDEOS;
  if (targets.length === 0) {
    throw new Error(`No matching video found for --only=${opts.onlyId}`);
  }

  const apiKey = opts.useCli ? null : resolveOptionalApiKey();
  const cliBin = resolveGeminiCliBin();
  const mode = apiKey ? "rest" : "cli";

  if (mode === "cli" && !cliBin) {
    console.error(
      "[ERR] Neither GEMINI_API_KEY (.env / env) nor `gemini-api` CLI binary was found."
    );
    process.exit(1);
  }

  const ctx = { opts, apiKey, cliBin, mode };

  if (opts.dryRun) {
    console.log("=== Gemini Cinema Upgrade (DRY RUN) ===");
    console.log(`Transport: ${mode === "rest" ? "Node REST fetch (GEMINI_API_KEY)" : `CLI (${cliBin} / macOS Keychain)`}`);
    console.log(`Output root: ${GEMINI_ASSETS_DIR}`);
    console.log(`Voice: ${opts.voice} | Resolution: ${opts.resolution} | Targets: ${targets.map((t) => t.id).join(", ")}`);

    if (!opts.skipVideo) {
      for (const v of targets) {
        const spec = MOTION_SPECS.find((m) => m.videoId === v.id);
        if (spec) {
          const stillPath = path.join(NANO_STILLS_DIR, spec.still);
          if (!fs.existsSync(stillPath)) {
            throw new Error(`Missing Nano Banana input frame: ${stillPath}`);
          }
          console.log(`  [Motion] ${spec.outFile} <- ${spec.still} (10s ${opts.resolution} 16:9 loop)`);
        }
      }
    }
    if (!opts.skipTts) {
      const ttsCount = targets.reduce((acc, v) => acc + v.scenes.length, 0);
      console.log(`  [TTS] ${ttsCount} narration tracks -> ${TTS_DIR}`);
    }
    if (!opts.skipMusic) {
      console.log(`  [Music] 1 underscore -> ${MUSIC_DIR}/airlock-underscore.*`);
    }
    if (!opts.assetsOnly) {
      console.log("  [Composite] Re-render final 1080p MP4s + .srt via build_explainer_videos.mjs");
    }
    return;
  }

  console.log(
    `Using transport: ${mode === "rest" ? "Node REST fetch (GEMINI_API_KEY)" : `gemini-api CLI (${cliBin})`}`
  );

  if (!opts.skipVideo) {
    await generateMotionClips(ctx, targets);
  }
  if (!opts.skipTts) {
    await generateTtsTracks(ctx, targets);
  }
  if (!opts.skipMusic) {
    await generateMusicTrack(ctx);
  }

  if (!opts.assetsOnly) {
    console.log("\n[Stage 4] Re-compositing final 1080p explainer MP4s + .srt tracks...");
    const buildArgs = [path.join(VIDEOS_DIR, "build_explainer_videos.mjs")];
    if (opts.onlyId) {
      buildArgs.push(`--only=${opts.onlyId}`);
    }
    const res = spawnSync(process.execPath, buildArgs, { stdio: "inherit" });
    if (res.status !== 0) {
      throw new Error(`build_explainer_videos.mjs exited with code ${res.status}`);
    }
  }
}

main().catch((err) => {
  console.error(`[FATAL] ${sanitizeSecretText(err?.message || String(err))}`);
  process.exit(1);
});
