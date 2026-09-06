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
  scene1: 3500,
  scene2: 3500,
  scene3: 3500,
  scene4: 4500,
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
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const lastVideoSceneKeyRef = useRef<string | null>(null);

  useEffect(() => onSceneChange?.(currentSceneKey), [currentSceneKey, onSceneChange]);
  
  useEffect(() => {
    const isNewScene = lastVideoSceneKeyRef.current !== currentSceneKey;
    if (isNewScene) {
      lastVideoSceneKeyRef.current = currentSceneKey;
    }

    videoRefs.current.forEach((video, idx) => {
      if (!video) return;
      if (idx === sceneIndex) {
        if (isNewScene) {
          video.currentTime = 0;
        }
        if (!paused) {
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      } else {
        video.pause();
        if (isNewScene || video.currentTime !== 0) {
          video.currentTime = 0;
        }
      }
    });
  }, [sceneIndex, currentSceneKey, paused]);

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
      
      {/* Background Videos with Match Cuts */}
      <motion.div
        className="absolute inset-0 z-0 bg-black"
        initial={false}
      >
        <motion.div
          className="absolute inset-0"
          animate={{ opacity: sceneIndex === 0 ? 1 : 0 }}
          transition={{ duration: 0.6 }}
        >
          <img src={`${import.meta.env.BASE_URL}images/discover-poster.jpg`} className="absolute inset-0 w-full h-full object-cover" alt="" />
          <video 
            ref={(el) => { videoRefs.current[0] = el; }}
            src={`${import.meta.env.BASE_URL}videos/discover.mp4`}
            poster={`${import.meta.env.BASE_URL}images/discover-poster.jpg`}
            className="absolute inset-0 w-full h-full object-cover"
            muted loop playsInline
          />
        </motion.div>
        <motion.div
          className="absolute inset-0"
          animate={{ opacity: sceneIndex === 1 ? 1 : 0 }}
          transition={{ duration: 0.6 }}
        >
          <img src={`${import.meta.env.BASE_URL}images/friends-poster.jpg`} className="absolute inset-0 w-full h-full object-cover" alt="" />
          <video 
            ref={(el) => { videoRefs.current[1] = el; }}
            src={`${import.meta.env.BASE_URL}videos/friends.mp4`}
            poster={`${import.meta.env.BASE_URL}images/friends-poster.jpg`}
            className="absolute inset-0 w-full h-full object-cover"
            muted loop playsInline
          />
        </motion.div>
        <motion.div
          className="absolute inset-0"
          animate={{ opacity: sceneIndex === 2 ? 1 : 0 }}
          transition={{ duration: 0.6 }}
        >
          <img src={`${import.meta.env.BASE_URL}images/scan-poster.jpg`} className="absolute inset-0 w-full h-full object-cover" alt="" />
          <video 
            ref={(el) => { videoRefs.current[2] = el; }}
            src={`${import.meta.env.BASE_URL}videos/scan.mp4`}
            poster={`${import.meta.env.BASE_URL}images/scan-poster.jpg`}
            className="absolute inset-0 w-full h-full object-cover"
            muted loop playsInline
          />
        </motion.div>
        <motion.div
          className="absolute inset-0"
          animate={{ opacity: sceneIndex === 3 ? 1 : 0 }}
          transition={{ duration: 0.6 }}
        >
          <img src={`${import.meta.env.BASE_URL}images/celebrate-poster.jpg`} className="absolute inset-0 w-full h-full object-cover" alt="" />
          <video 
            ref={(el) => { videoRefs.current[3] = el; }}
            src={`${import.meta.env.BASE_URL}videos/celebrate.mp4`}
            poster={`${import.meta.env.BASE_URL}images/celebrate-poster.jpg`}
            className="absolute inset-0 w-full h-full object-cover"
            muted loop playsInline
          />
        </motion.div>
        {/* Dark overlay for text readability */}
        <div className="absolute inset-0 bg-black/40" />
      </motion.div>
      
      {/* Base noise */}
      <div className="noise-overlay z-0 mix-blend-overlay opacity-30" />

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
