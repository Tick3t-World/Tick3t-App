import {
  VideoPausedContext,
  VideoCanvas,
  type VideoAspectRatio,
  useVideoPlayer,
} from '@/lib/video';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, type ComponentType } from 'react';

import { Scene1, Scene2, Scene3, Scene4 } from './video_scenes';

export const SCENE_DURATIONS = {
  scene1: 4500,
  scene2: 4500,
  scene3: 6000,
  scene4: 5000,
};

const VIDEO_ASPECT_RATIO: VideoAspectRatio = '9:16';

const SCENE_COMPONENTS: Record<string, ComponentType> = {
  scene1: Scene1,
  scene2: Scene2,
  scene3: Scene3,
  scene4: Scene4,
};

const SCENE_START_SEC = Object.entries(SCENE_DURATIONS).reduce(
  (state, [key, duration]) => {
    state.offsets[key] = state.elapsed / 1000;
    state.elapsed += duration;
    return state;
  },
  { offsets: {} as Record<string, number>, elapsed: 0 },
).offsets;

export default function VideoTemplate({
  durations = SCENE_DURATIONS,
  loop = true,
  paused = false,
  muted = false,
  onSceneChange,
}: {
  durations?: Record<string, number>;
  loop?: boolean;
  paused?: boolean;
  muted?: boolean;
  onSceneChange?: (sceneKey: string) => void;
} = {}) {
  const { currentSceneKey } = useVideoPlayer({ durations, loop, paused });
  const baseSceneKey = currentSceneKey.replace(/_r[12]$/, '');
  const sceneIndex = Object.keys(SCENE_DURATIONS).indexOf(baseSceneKey);
  const SceneComponent = SCENE_COMPONENTS[baseSceneKey];
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSceneKeyRef = useRef<string | null>(null);

  useEffect(() => onSceneChange?.(currentSceneKey), [currentSceneKey, onSceneChange]);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.45;
    if (paused) {
      audio.pause();
      return;
    }
    if (lastSceneKeyRef.current !== currentSceneKey) {
      lastSceneKeyRef.current = currentSceneKey;
      const targetTime = SCENE_START_SEC[baseSceneKey] ?? 0;
      if (Math.abs(audio.currentTime - targetTime) > 0.18) {
        audio.currentTime = targetTime;
      }
    }
    audio.play().catch(() => {});
  }, [baseSceneKey, currentSceneKey, muted, paused]);

  return (
    <VideoPausedContext.Provider value={paused}>
      <VideoCanvas
        aspectRatio={VIDEO_ASPECT_RATIO}
        style={{ backgroundColor: 'var(--color-bg-dark)' }}
      >
      {/* PERSISTENT LAYERS - Cross Scene Continuity */}
      
      {/* Base noise and dark bg */}
      <div className="noise-overlay z-0" />
      
      {/* Abstract Tech Background (Visible in Scene 1 and 3) */}
      <motion.div
        className="absolute inset-0 z-0 mix-blend-screen"
        initial={false}
        animate={{
          opacity: sceneIndex === 0 ? 0.3 : sceneIndex === 2 ? 0.1 : 0,
          scale: sceneIndex === 0 ? 1 : 1.1,
          rotate: sceneIndex === 2 ? 5 : 0
        }}
        transition={{ duration: 4.5, ease: "easeOut" }}
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/abstract-tech.jpg`}
          className="w-full h-full object-cover"
          alt="Abstract tech"
        />
      </motion.div>

      {/* Concert Crowd Background (Visible in Scene 2) */}
      <motion.div
        className="absolute inset-0 z-0 mix-blend-screen"
        initial={false}
        animate={{
          opacity: sceneIndex === 1 ? 0.4 : 0,
          scale: sceneIndex === 1 ? 1.1 : 1,
          filter: sceneIndex === 1 ? "blur(4px)" : "blur(0px)"
        }}
        transition={{ duration: 5, ease: "easeOut" }}
      >
        <img 
          src={`${import.meta.env.BASE_URL}images/concert-crowd.jpg`}
          alt="Concert Crowd"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-bg-dark via-transparent to-bg-dark opacity-80" />
      </motion.div>

      {/* Green Burst Effect (Visible in Scene 4) */}
      <motion.div
        className="absolute inset-0 z-0 bg-gradient-to-br from-primary to-accent"
        initial={false}
        animate={{
          opacity: sceneIndex === 3 ? 0.95 : 0,
        }}
        transition={{ duration: 1 }}
      />

      {/* SCENE SPECIFIC CONTENT */}
      <AnimatePresence mode="popLayout">
        {SceneComponent && <SceneComponent key={currentSceneKey} />}
      </AnimatePresence>
      <audio
        ref={audioRef}
        src={`${import.meta.env.BASE_URL}audio/bg_music.mp3`}
        preload="auto"
        autoPlay
        muted={muted}
      />
      </VideoCanvas>
    </VideoPausedContext.Provider>
  );
}
