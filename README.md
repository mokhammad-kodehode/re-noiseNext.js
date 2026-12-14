# re:noise

Layer ambient sounds into your own atmosphere: rain on the roof, a fire, distant thunder.
Mix up to ten loops, place each one around you in 3D, step into a house, a tent or a cave, let a
sleep timer fade everything out, save mixes and share them as a link.

<p align="center">
  <img src="docs/screenshots/mixer.jpg" width="200" alt="Mixer with three sounds playing" />
  <img src="docs/screenshots/space.jpg" width="200" alt="Space map: the listener inside a house, the fireplace next to them, rain and thunder outside the walls" />
  <img src="docs/screenshots/now-playing.jpg" width="200" alt="Current mix with per-sound volume" />
  <img src="docs/screenshots/library.jpg" width="200" alt="Saved and curated mixes" />
</p>

This is a ground-up rewrite of a Next.js site I built while learning front-end development.
The first version is kept in the history of `master`.

## Features

- **28 seamless loops** in seven categories, from rain and fire to brown noise.
- **Mixing:** tap a tile to add a sound, swipe sideways on it to set its volume. A master volume
  sits on top. Adding, removing and switching mixes crossfade instead of cutting.
- **3D sound:** drag sounds around you on a map: closer is louder and brighter, far away is
  quieter, duller and more echoey, and left or right is panned. Rain and wind stay all around.
- **Scenes:** open air, a house, a tent or a cave, each with its own echo. Inside, whatever is
  beyond the walls is muffled: rain on the roof, while the fireplace crackles next to you. Step
  outside and it flips: the fire is heard through the walls.
- **Background playback** with lock-screen controls. Calls and other apps pause the mix, and so
  does unplugging headphones.
- **Sleep timer** (15 min – 2 h) with a gentle fade-out at the end.
- **Library:** save mixes on the device, plus eight curated presets.
- **Share links:** `renoise://mix?s=rain:70,fireplace:35:-30:20&sp=house-in&n=Cozy` opens the mix,
  with its places and scene, on another phone. There are no accounts and no server.
- **Session restore:** the last mix comes back on the next launch, paused.
- English and Russian, picked from the system language. Screen reader labels and adjustable
  sliders throughout.

## Stack

| Area       | Choice                                                                   |
| ---------- | ------------------------------------------------------------------------ |
| App        | Expo SDK 58, React Native 0.88, React 19 with React Compiler, TypeScript |
| Navigation | Expo Router (typed routes, native form sheets)                           |
| Audio      | `react-native-audio-api`: the Web Audio API on iOS, Android and the web  |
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

Then open the app in the browser (`w`), an emulator or a development build. 3D sound needs
`react-native-audio-api`, a native module that Expo Go does not include. In Expo Go the app still
runs, on an `expo-audio` fallback that plays a flat mix, and the Space screen says so. Background
playback and lock-screen controls also depend on native configuration from `app.json`. Build a
development build locally with `npx expo run:ios` / `npx expo run:android`, or in the cloud with
EAS:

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
  domain/     Pure TypeScript: sound catalog, mix rules, space and acoustics, share-link codec,
              timer maths.
  audio/      MixEngine, and the audio graph (or the Expo Go fallback) behind an interface.
  state/      Persisted library of saved mixes, session save and restore.
  ui/         Theme, components, haptics.
  i18n/       English and Russian strings, Russian plural rules.
scripts/      Sound and icon pipelines.
```

Dependencies point one way: `app → ui/state/audio → domain`. `domain` imports nothing from
React or Expo, so it is fully unit tested.

### Audio engine

`MixEngine` (`src/audio/engine.ts`) owns the playback state in a Zustand store: layers and their
places, master volume, the scene, playing or paused, where the mix came from, and the timer.
Screens read the store and call methods such as `toggleSound`, `setLayerVolume`,
`setLayerPlacement`, `setSpace`, `loadMix` and `startTimer`.

- **Voices are created on demand.** Restoring a session or loading a mix touches no audio until
  you press play.
- **Every change is a fade.** Each voice's level is
  `loudness(layer × master) × voiceFade × globalFade`. The loudness curve is quadratic, so the
  sliders feel even. One 40 ms ticker drives every fade and stops when nothing is moving.
- **The sleep timer** stores an end time rather than counting ticks. The fade-out takes the last
  10% of the duration, clamped to 10–60 seconds.

The engine talks to audio only through `AudioBackend` (`src/audio/types.ts`). Tests swap in a fake
backend with fake timers and check volumes, fades, places, scenes, the timer and lock-screen
behaviour without a device.

### 3D sound

`src/domain/acoustics.ts` turns a sound's place and the scene into four numbers: gain, low-pass
cutoff, stereo pan and how much of it feeds the room echo. It is the simple model games use, so
it sounds the same on every platform:

- **Distance** lowers the level (−12 dB across the map) and the cutoff (air absorbs highs), and
  adds echo.
- **Direction** pans left or right, and sounds behind you are a little duller. Sounds that are all
  around (rain, wind) keep their width and barely pan.
- **Walls** sit at a radius set by the scene. A sound on the other side of them from you loses
  its highs and some level: down to 650 Hz and −9 dB through a house wall, while a tent barely
  muffles anything. Outside, you stand just beyond the walls, facing them.
- **Rooms** are generated impulse responses (decaying noise that darkens over time), one per
  scene and side of the walls.

`src/audio/graph-backend.ts` builds the graph with `react-native-audio-api`:

```
loop ─► level ─► distance ─► low-pass ×2 ─► pan ─┬─► master ─► speakers
                                                 └─► send ─► room echo ─► master
```

The two low-pass filters make a steeper slope, so a muffled sound is really muffled. Point
sources (a fire, a clock) are folded to mono first so they come from one place. Changing the room
crossfades between two convolvers. Decoded loops are shared between voices and released 20 s
after the last one stops. The whole audio context suspends while paused.

Lock-screen controls, call interruptions and unplugged headphones come from the library's
`PlaybackNotificationManager` and `AudioManager`, and reach the engine as play and pause requests.

`src/audio/backend.ts` picks this backend when the native module (or a browser `AudioContext`) is
there. Otherwise, in Expo Go, it uses `expo-audio` with one player per sound and only the distance
volume.

The panning is equal-power stereo, not binaural (HRTF): left and right are clear, but in front and
behind differ only by brightness. Headphones help.

### Share links

`src/domain/share.ts` encodes a mix as `s=<id>:<percent>,…` plus an optional name `n`. A sound
that was moved adds `:<azimuth>:<distance>` (degrees, and 0–100), and a scene other than the open
air adds `sp=<scene>-in` or `-out`. Decoding treats links as untrusted input: lengths are capped,
ids must match the catalog, places are wrapped and clamped, unknown scenes fall back to the open
air, and duplicates or extra sounds are dropped. The screen tells you if some sounds could not be
loaded.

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
6. Write `src/audio/sources.ts`: the `require()` of each loop and its exact length in samples.
   Decoders that ignore the file's edit list keep the AAC encoder delay (1024 samples) at the
   start of the buffer, so the audio graph uses the length to loop around it.

The source recordings are read straight from the git history (`master:public/sounds`), so they
don't need to live in the working tree. Running the script needs `ffmpeg`.

> The recordings come from the original project, and their sources and licences were not
> recorded. Check or replace them before publishing to the app stores.
