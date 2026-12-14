#!/usr/bin/env node
/**
 * Turns raw ambient recordings into the small, seamless loops the app ships with.
 *
 * For every entry in scripts/sounds.manifest.json it:
 *   1. cuts a loop of `length` seconds (or synthesizes noise),
 *   2. makes the loop seamless with an equal-power crossfade of the cut's tail into its head,
 *   3. matches loudness across sounds (pure gain, so the seam is preserved),
 *   4. encodes AAC in .m4a with a sample-exact MP4 edit list, so players loop it gaplessly,
 *   5. checks the result: decoded length and the size of the jump at the loop point,
 *   6. writes src/audio/sources.ts: the require() for each loop and its exact length in samples.
 *
 * Usage:
 *   node scripts/build-sounds.mjs                 # sources from git: master:public/sounds/*
 *   node scripts/build-sounds.mjs --from-git <ref>
 *   node scripts/build-sounds.mjs --src <dir>     # sources from a folder
 *   node scripts/build-sounds.mjs --only rain,sea
 *   node scripts/build-sounds.mjs --sources-only  # only regenerate src/audio/sources.ts
 *
 * Requires ffmpeg and ffprobe on PATH.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, 'scripts/sounds.manifest.json'), 'utf8'),
);
const outDir = path.join(root, 'assets/sounds');
const cacheDir = path.join(root, '.sound-sources');
const AAC_FRAME = 1024;
/** Samples on each side of the loop point used to judge the seam. */
const WINDOW = 400;

const args = parseArgs(process.argv.slice(2));
const only = args.only ? new Set(args.only.split(',')) : null;
const defaults = manifest.defaults;

if (!args['sources-only']) {
  fs.mkdirSync(outDir, { recursive: true });
  const sourceDir = args.src
    ? path.resolve(args.src)
    : extractFromGit(args['from-git'] ?? 'master');
  const rows = [];
  for (const sound of manifest.sounds) {
    if (only && !only.has(sound.id)) continue;
    rows.push(buildSound(sound, sourceDir));
  }
  printReport(rows);
  if (rows.some((r) => r.warning)) process.exitCode = 1;
}
writeSourcesModule();

// ---------------------------------------------------------------------------

function buildSound(sound, sourceDir) {
  const cfg = { ...defaults, ...sound };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `sound-${sound.id}-`));
  try {
    const { inputArgs, preFilter } = describeInput(cfg, sourceDir);
    const start = cfg.start ?? 0;

    // 1. Cut start .. start + length + crossfade into a temp file. Container headers can
    //    misreport duration (MP3, some WAVs), so the real length is measured on the cut itself.
    const segWav = path.join(tmp, 'segment.wav');
    ffmpeg([
      ...inputArgs,
      '-filter_complex',
      `${preFilter};[src]atrim=start=${start}:end=${start + cfg.length + cfg.crossfade},asetpts=PTS-STARTPTS[seg]`,
      '-map',
      '[seg]',
      '-c:a',
      'pcm_f32le',
      segWav,
    ]);
    const sr = cfg.sampleRate;
    const available = Math.round(probeDuration(segWav) * sr);
    let fadeSamples = Math.round(cfg.crossfade * sr);
    let loopSamples = Math.min(Math.round(cfg.length * sr), available - fadeSamples);
    if (fadeSamples > 0 && loopSamples < fadeSamples * 3) {
      fadeSamples = Math.round(available / 5);
      loopSamples = available - fadeSamples;
    }
    // Whole AAC frames only, so no player has to deal with a partially used last frame.
    loopSamples = Math.floor(loopSamples / AAC_FRAME) * AAC_FRAME;
    if (loopSamples < sr) throw new Error(`${sound.id}: source too short`);

    // 2. Fold the tail into the head. The segment is opened twice as independent inputs:
    //    ffmpeg 6 stalls when one asplit branch has to wait for the other's far end.
    const loopWav = path.join(tmp, 'loop.wav');
    const loopInputs =
      fadeSamples > 0
        ? ['-i', segWav, '-i', segWav, '-filter_complex', loopFilter(loopSamples, fadeSamples, sr)]
        : ['-i', segWav, '-filter_complex', `[0:a]atrim=end_sample=${loopSamples}[loop]`];
    ffmpeg([...loopInputs, '-map', '[loop]', '-c:a', 'pcm_f32le', loopWav]);
    const { input_i: measuredI, input_tp: measuredTp } = measureLoudness(loopWav);
    let gain = cfg.targetLufs + (cfg.gainDb ?? 0) - Number(measuredI);
    const peakAfter = Number(measuredTp) + gain;
    if (peakAfter > cfg.maxTruePeak) gain -= peakAfter - cfg.maxTruePeak;

    const mono = Boolean(cfg.mono);
    const outFile = path.join(outDir, `${sound.id}.m4a`);
    ffmpeg([
      '-i',
      loopWav,
      '-af',
      `volume=${gain.toFixed(2)}dB`,
      '-c:a',
      'aac',
      '-b:a',
      mono ? cfg.bitrateMono : cfg.bitrateStereo,
      '-ar',
      String(cfg.sampleRate),
      '-map_metadata',
      '-1',
      // The MP4 edit list (what players use for gapless playback) is written in the movie
      // timescale. ffmpeg defaults to 1/1000 s, which rounds the loop length to whole ms and
      // makes players skip or repeat up to ~22 samples at the loop point: an audible tick.
      '-movie_timescale',
      String(cfg.sampleRate),
      '-movflags',
      '+faststart',
      outFile,
    ]);

    return {
      id: sound.id,
      length: loopSamples / sr,
      crossfade: fadeSamples / sr,
      gain,
      ...verify(outFile, loopSamples),
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function describeInput(cfg, sourceDir) {
  const layout = cfg.mono ? 'mono' : 'stereo';
  const format = `aresample=${cfg.sampleRate},aformat=sample_fmts=fltp:channel_layouts=${layout}`;
  if (cfg.generate) {
    const duration = cfg.length + cfg.crossfade;
    const noise = (seed) =>
      `anoisesrc=color=${cfg.generate}:sample_rate=${cfg.sampleRate}:amplitude=0.5:seed=${seed}:duration=${duration}`;
    // Two independent channels give a wide, natural stereo image.
    return {
      inputArgs: ['-f', 'lavfi', '-i', noise(11), '-f', 'lavfi', '-i', noise(23)],
      preFilter: `[0:a][1:a]amerge=inputs=2,${format}[src]`,
    };
  }
  const file = path.join(sourceDir, cfg.source);
  if (!fs.existsSync(file)) throw new Error(`${cfg.id}: missing source ${file}`);
  return { inputArgs: ['-i', file], preFilter: `[0:a]${format}[src]` };
}

/**
 * Inputs 0 and 1 are the same segment of `loop + fade` samples. The result is the first `loop`
 * samples with an equal-power fade-in over `fade`, mixed with the segment's last `fade` samples
 * (fading out) placed at t = 0. Wrapping from the loop's end to its start therefore continues the
 * original recording sample for sample, so there is no seam.
 */
function loopFilter(loop, fade, sampleRate) {
  const d = fade / sampleRate;
  return [
    `[0:a]atrim=end_sample=${loop},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=${d}:curve=qsin[body]`,
    `[1:a]atrim=start_sample=${loop}:end_sample=${loop + fade},asetpts=PTS-STARTPTS,afade=t=out:st=0:d=${d}:curve=qsin[tail]`,
    `[body][tail]amix=inputs=2:normalize=0:duration=first[loop]`,
  ].join(';');
}

function probeDuration(file) {
  const out = execFileSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=duration',
    '-of',
    'csv=p=0',
    file,
  ]);
  return Number(out.toString().trim());
}

function measureLoudness(file) {
  const res = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostats',
      '-i',
      file,
      '-af',
      'loudnorm=print_format=json',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  );
  const json = res.stderr.slice(res.stderr.lastIndexOf('{'), res.stderr.lastIndexOf('}') + 1);
  return JSON.parse(json);
}

/**
 * Checks the encoded loop. The container's duration (MP4 edit list) is what players honor for
 * gapless playback; ffmpeg's decoder pads the output to a whole AAC frame, so the decoded
 * samples are cut to that duration before the loop point is inspected.
 */
function verify(file, expectedSamples) {
  const durationTs = Number(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=duration_ts',
      '-of',
      'csv=p=0',
      file,
    ])
      .toString()
      .trim(),
  );
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-f', 'f32le', '-'], {
    maxBuffer: 1 << 30,
  });
  const decoded = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
  const samples = decoded.subarray(0, Math.min(durationTs, decoded.length));
  const n = samples.length;
  // The jump across the loop point vs. the largest sample-to-sample movement around it. Lossy
  // codecs leave a small error at the edges, so ~1 is normal; a click stands out at > 2.
  let local = 1e-9;
  for (let i = 1; i < WINDOW; i++) local = Math.max(local, Math.abs(samples[i] - samples[i - 1]));
  for (let i = n - WINDOW + 1; i < n; i++)
    local = Math.max(local, Math.abs(samples[i] - samples[i - 1]));
  const seam = Math.abs(samples[0] - samples[n - 1]) / local;
  const lengthError = durationTs - expectedSamples;
  const warning = Math.abs(lengthError) > 0 ? 'length' : seam > 2 ? 'seam' : undefined;
  return {
    lengthError,
    seam,
    kb: Math.round(fs.statSync(file).size / 1024),
    warning,
  };
}

/**
 * The app needs the exact loop length: some decoders (Android's MediaCodec) ignore the MP4 edit
 * list and return the encoder's priming samples too, so the player sets its loop points from it.
 */
function writeSourcesModule() {
  const quote = (id) => (/^[a-z]+$/.test(id) ? id : `'${id}'`);
  const entries = manifest.sounds.map((sound) => ({
    key: quote(sound.id),
    file: `@/assets/sounds/${sound.id}.m4a`,
    frames: probeFrames(path.join(outDir, `${sound.id}.m4a`)),
  }));
  const source = `// Generated by scripts/build-sounds.mjs. Do not edit.
import type { SoundId } from '@/domain/sounds';

/** Sample rate of every bundled loop. */
export const LOOP_SAMPLE_RATE = ${defaults.sampleRate};

/** Bundled loops. Metro needs literal require() calls. */
export const SOUND_SOURCES: Record<SoundId, number> = {
${entries.map((e) => `  ${e.key}: require('${e.file}'),`).join('\n')}
};

/** Exact loop length of each file, in samples at LOOP_SAMPLE_RATE. */
export const LOOP_FRAMES: Record<SoundId, number> = {
${entries.map((e) => `  ${e.key}: ${e.frames},`).join('\n')}
};
`;
  fs.writeFileSync(path.join(root, 'src/audio/sources.ts'), source);
}

function probeFrames(file) {
  return Number(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'a:0',
      '-show_entries',
      'stream=duration_ts',
      '-of',
      'csv=p=0',
      file,
    ])
      .toString()
      .trim(),
  );
}

function extractFromGit(ref) {
  fs.mkdirSync(cacheDir, { recursive: true });
  for (const sound of manifest.sounds) {
    if (!sound.source || (only && !only.has(sound.id))) continue;
    const target = path.join(cacheDir, sound.source);
    if (fs.existsSync(target)) continue;
    const data = execFileSync('git', ['show', `${ref}:public/sounds/${sound.source}`], {
      cwd: root,
      maxBuffer: 1 << 30,
    });
    fs.writeFileSync(target, data);
  }
  return cacheDir;
}

function ffmpeg(argv) {
  const res = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...argv], {
    encoding: 'utf8',
  });
  if (res.status !== 0) throw new Error(`ffmpeg failed:\n${res.stderr}`);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    out[key] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
  }
  return out;
}

function printReport(list) {
  const pad = (s, n) => String(s).padEnd(n);
  console.log(
    pad('sound', 15),
    pad('loop', 7),
    pad('xfade', 6),
    pad('gain', 8),
    pad('size', 8),
    pad('len err', 10),
    'seam',
  );
  for (const r of list) {
    console.log(
      pad(r.id, 15),
      pad(`${r.length.toFixed(1)}s`, 7),
      pad(`${r.crossfade.toFixed(1)}s`, 6),
      pad(`${r.gain.toFixed(1)}dB`, 8),
      pad(`${r.kb}KB`, 8),
      pad(`${r.lengthError} smp`, 10),
      r.seam.toFixed(2),
      r.warning ? `  <-- ${r.warning}` : '',
    );
  }
  const total = list.reduce((sum, r) => sum + r.kb, 0);
  console.log(`\n${list.length} sounds, ${(total / 1024).toFixed(1)} MB total`);
}
