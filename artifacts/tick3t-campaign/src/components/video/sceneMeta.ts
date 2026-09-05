export interface SceneDetails {
  title: string;
  filePath: string;
}

export const SCENE_DETAILS: Record<string, SceneDetails> = {
  scene1: { title: 'Intro Reveal', filePath: 'src/components/video/video_scenes/Scene1.tsx' },
  scene2: { title: 'Never Miss Out', filePath: 'src/components/video/video_scenes/Scene2.tsx' },
  scene3: { title: 'Features List', filePath: 'src/components/video/video_scenes/Scene3.tsx' },
  scene4: { title: 'CTA Outro', filePath: 'src/components/video/video_scenes/Scene4.tsx' },
};