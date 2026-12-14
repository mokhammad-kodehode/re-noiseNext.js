import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { SOUND_SOURCES } from './sources';
import type { AudioBackend, VoiceHandle } from './types';

/**
 * Fallback for Expo Go, which has no react-native-audio-api: one expo-audio player per sound and
 * a flat mix. Distance still changes the volume; direction, walls and echo need the 3D backend,
 * so the app says so on the space screen. Lock-screen controls are left to real builds.
 */
export function createExpoBackend(): AudioBackend {
  let session: Promise<void> | null = null;
  let running = false;
  const players = new Set<AudioPlayer>();

  return {
    spatial: false,
    prepareSession() {
      session ??= setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
      }).catch((error: unknown) => {
        session = null;
        console.warn('[audio] could not configure the audio session', error);
      });
      return session;
    },
    createVoice(soundId): VoiceHandle {
      const player = createAudioPlayer(SOUND_SOURCES[soundId], { updateInterval: 1000 });
      player.loop = true;
      player.volume = 0;
      players.add(player);
      if (running) player.play();
      let gain = 0;
      let distance = 1;
      const apply = () => {
        player.volume = Math.min(1, gain * distance);
      };
      return {
        setGain(next) {
          gain = next;
          apply();
        },
        setAcoustics(acoustics) {
          distance = acoustics.gain;
          apply();
        },
        release() {
          players.delete(player);
          player.release();
        },
      };
    },
    setRunning(next) {
      if (next === running) return;
      running = next;
      for (const player of players) {
        if (running) player.play();
        else player.pause();
      }
    },
    setRoom() {},
    setNowPlaying() {},
    onTransportRequest() {
      return () => {};
    },
  };
}
