import { Asset } from 'expo-asset';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';

import type { SoundId } from '@/domain/sounds';

import { SOUND_SOURCES } from './sources';
import { isPlaybackIntended } from './status';
import type { AudioBackend, NowPlayingInfo, PlayerHandle } from './types';

const ARTWORK = require('@/assets/images/icon.png');

/** expo-audio implementation: one native player (AVQueuePlayer / ExoPlayer) per sound. */
export function createExpoBackend(): AudioBackend {
  let session: Promise<void> | null = null;

  return {
    prepareSession() {
      session ??= setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        // Lock-screen controls need a non-mixable session on iOS.
        interruptionMode: 'doNotMix',
      }).catch((error: unknown) => {
        session = null;
        console.warn('[audio] could not configure the audio session', error);
      });
      return session;
    },

    createPlayer(soundId: SoundId): PlayerHandle {
      const player = createAudioPlayer(SOUND_SOURCES[soundId], { updateInterval: 1000 });
      player.loop = true;
      player.volume = 0;
      let onLockScreen = false;

      return {
        setVolume(volume) {
          player.volume = volume;
        },
        play() {
          player.play();
        },
        pause() {
          player.pause();
        },
        release() {
          if (onLockScreen) player.setActiveForLockScreen(false);
          player.release();
        },
        onPlayingChange(listener) {
          const subscription = player.addListener('playbackStatusUpdate', (status) =>
            listener(
              isPlaybackIntended(
                { playing: status.playing, isBuffering: status.isBuffering, paused: player.paused },
                Platform.OS,
              ),
            ),
          );
          return () => subscription.remove();
        },
        setNowPlaying(info: NowPlayingInfo | null) {
          if (info) {
            const metadata = { ...info, artworkUrl: artworkUrl() };
            if (onLockScreen) player.updateLockScreenMetadata(metadata);
            else player.setActiveForLockScreen(true, metadata);
            onLockScreen = true;
          } else if (onLockScreen) {
            player.setActiveForLockScreen(false);
            onLockScreen = false;
          }
        },
      };
    },
  };
}

function artworkUrl(): string | undefined {
  try {
    return Asset.fromModule(ARTWORK).uri;
  } catch {
    return undefined;
  }
}
