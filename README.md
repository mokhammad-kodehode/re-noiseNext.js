# re:noise

Layer ambient sounds into your own atmosphere: rain on the roof, a fire, distant thunder.
Mix up to ten loops, set each one's volume, let a sleep timer fade everything out, save mixes
and share them as a link.

<p align="center">
  <img src="docs/screenshots/mixer.jpg" width="260" alt="Mixer with three sounds playing" />
  <img src="docs/screenshots/now-playing.jpg" width="260" alt="Current mix with per-sound volume" />
  <img src="docs/screenshots/library.jpg" width="260" alt="Saved and curated mixes" />
</p>

This is a ground-up rewrite of a Next.js site I built while learning front-end development.
The first version is kept in the history of `master`.

## Features

- **28 seamless loops** in seven categories, from rain and fire to brown noise.
- **Mixing:** tap a tile to add a sound, swipe sideways on it to set its volume. A master volume
  sits on top. Adding, removing and switching mixes crossfade instead of cutting.
- **Background playback** with lock-screen and headphone controls. A pause from outside pauses
  the whole mix.
- **Sleep timer** (15 min – 2 h) with a gentle fade-out at the end.
- **Library:** save mixes on the device, plus seven curated presets.
- **Share links:** `renoise://mix?s=rain:70,fireplace:35&n=Cozy` opens the mix on another phone.
  There are no accounts and no server.
- **Session restore:** the last mix comes back on the next launch, paused.
- English and Russian, picked from the system language. Screen reader labels and adjustable
  sliders throughout.

## Stack

| Area       | Choice                                                                   |
| ---------- | ------------------------------------------------------------------------ |
| App        | Expo SDK 58, React Native 0.88, React 19 with React Compiler, TypeScript |
| Navigation | Expo Router (typed routes, native form sheets)                           |
| Audio      | `expo-audio`: one native looping player per sound                        |
| Gestures   | React Native Gesture Handler 3, Reanimated 4                             |
| State      | Zustand (engine store, persisted library), AsyncStorage                  |
| Validation | Zod for everything read from storage or links                            |
| Tests      | Jest (`jest-expo`), ESLint, Prettier, GitHub Actions                     |

## Getting started

Requires Node 22.13 or newer.

```bash
npm install
```

```bash
npx expo start
```

Then open the app in Expo Go, an emulator, or the browser (`w`). Expo Go is enough to try the
mixer. Background playback and lock-screen controls depend on native configuration from
`app.json`, so test those in a development build. Build one locally with
`npx expo run:ios` / `npx expo run:android`, or in the cloud with EAS:

```bash
npx eas-cli@latest build:configure
```

```bash
npx eas-cli@latest build --profile development --platform ios
```

`ios/` and `android/` are generated (Continuous Native Generation). Configure native behaviour in
`app.json`, never in those folders.

### Scripts

| Script                 | What it does                                                   |
| ---------------------- | -------------------------------------------------------------- |
| `npm run check`        | Typecheck, lint, format check and tests: what CI runs          |
| `npm test`             | Jest                                                           |
| `npm run sounds:build` | Rebuild `assets/sounds/` from the original recordings (ffmpeg) |
| `npm run icons:build`  | Re-render the icon set from its vector source (Playwright)     |

## Architecture

```
src/
  app/        Screens (Expo Router). Thin: read stores, call the engine.
  domain/     Pure TypeScript: sound catalog, mix rules, share-link codec, timer maths.
  audio/      MixEngine and the expo-audio backend behind an interface.
  state/      Persisted library of saved mixes, session save and restore.
  ui/         Theme, components, haptics.
  i18n/       English and Russian strings, Russian plural rules.
scripts/      Sound and icon pipelines.
```

Dependencies point one way: `app → ui/state/audio → domain`. `domain` imports nothing from
React or Expo, so it is fully unit tested.

### Audio engine

`MixEngine` (`src/audio/engine.ts`) owns the playback state in a Zustand store: layers, master
volume, playing or paused, where the mix came from, and the timer. Screens read the store and
call methods such as `toggleSound`, `setLayerVolume`, `loadMix` and `startTimer`.

- **Players are created on demand.** Restoring a session or loading a mix touches no audio until
  you press play.
- **Every change is a fade.** Each player's gain is
  `loudness(layer × master) × voiceFade × globalFade`. The loudness curve is quadratic, so the
  sliders feel even. One 40 ms ticker drives every fade and stops when nothing is moving.
- **The sleep timer** stores an end time rather than counting ticks. The fade-out takes the last
  10% of the duration, clamped to 10–60 seconds.
- **Lock screen:** the native controls belong to a single player. The first layer's player leads
  and mirrors the mix; when the system pauses it, the engine pauses every other layer too.

The engine talks to audio only through `AudioBackend` (`src/audio/types.ts`). Tests swap in a fake
backend with fake timers and check volumes, fades, the timer and lock-screen behaviour without
a device.

### Share links

`src/domain/share.ts` encodes a mix as `s=<id>:<percent>,…` plus an optional name `n`. Decoding
treats links as untrusted input: lengths are capped, ids must match the catalog, and duplicates
or extra sounds are dropped. The screen tells you if some sounds could not be loaded.

## Sound pipeline

The original project shipped 413 MB of WAV and MP3 files, looped as-is.
`scripts/build-sounds.mjs` turns them into 12.9 MB of seamless AAC loops:

1. Cut a segment from each recording, as set in `scripts/sounds.manifest.json`.
2. Crossfade its tail into its head with an equal-power curve, so the loop has no seam.
3. Match loudness to −24 LUFS with a true-peak ceiling, so no sound jumps out of the mix.
4. Encode AAC in `.m4a`. Loop lengths are whole AAC frames and the MP4 timescale is the sample
   rate, so the loop is exact to the sample.
5. Decode each result and check its length and the jump across the seam. The build fails on any
   problem.

The source recordings are read straight from the git history (`master:public/sounds`), so they
don't need to live in the working tree. Running the script needs `ffmpeg`.

> The recordings come from the original project, and their sources and licences were not
> recorded. Check or replace them before publishing to the app stores.
