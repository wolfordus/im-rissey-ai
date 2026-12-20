export type AppRoute =
  | "home"
  | "video"
  | "avatars"
  | "voice"
  | "carousel"
  | "templates"
  | "calendar"
  | "projects"
  | "analytics"
  | "settings";

export type SocialPlatform =
  | "TikTok"
  | "Instagram"
  | "YouTube"
  | "LinkedIn"
  | "X"
  | "Facebook"
  | "Threads";

export type AspectRatio = "9:16" | "16:9" | "1:1" | "4:5";

export type CameraMotion = "zoom-in" | "zoom-out" | "pan-left" | "pan-right";

export type CaptionStyle = "bold-center" | "clean-bottom" | "boxed-dark" | "minimal-top";

export type SceneKind =
  | "money-growth"
  | "fitness-energy"
  | "tech-code"
  | "nature-calm"
  | "space-cosmos"
  | "city-night"
  | "focus-brain"
  | "food-warm"
  | "story-cinema"
  | "comparison-split";

export type ClipTransition = "punch" | "flash" | "slide" | "fade";

export type AnimationVisualStyle = "blocky" | "cartoon";

export type CharacterAction =
  | "talking"
  | "waving"
  | "walking"
  | "sitting-sad"
  | "giving"
  | "receiving"
  | "cheering"
  | "pointing"
  | "shrugging"
  | "thinking"
  | "working-laptop"
  | "holding-phone"
  | "eating"
  | "shocked"
  | "laughing"
  | "sleeping"
  | "crying"
  | "arguing";

export type CharacterEmotion =
  | "neutral"
  | "happy"
  | "sad"
  | "shocked"
  | "angry"
  | "kind"
  | "tired"
  | "determined";

export type CharacterAccessory =
  | "none"
  | "beanie"
  | "cap"
  | "glasses"
  | "headphones"
  | "crown"
  | "scarf"
  | "tie"
  | "beard"
  | "hat-fedora";

export type CharacterProp =
  | "none"
  | "food-bag"
  | "coffee-cup"
  | "money"
  | "phone"
  | "laptop"
  | "controller"
  | "umbrella"
  | "heart"
  | "trophy"
  | "mic"
  | "sign-help"
  | "book"
  | "soccer-ball"
  | "bouquet"
  | "coin";

export type SceneBackground =
  | "city-street-rain"
  | "city-street-day"
  | "small-town"
  | "park-bench"
  | "cafe-shop"
  | "bedroom-desk"
  | "office-work"
  | "gym-training"
  | "kitchen-warm"
  | "stage-spotlight"
  | "stadium-field"
  | "school-hall"
  | "rooftop-sunset"
  | "snow-night"
  | "car-road";

export type SceneEffect =
  | "none"
  | "rain"
  | "snow"
  | "sparkles"
  | "confetti"
  | "hearts"
  | "coins"
  | "speed-lines"
  | "steam";

export type CameraAngle = "wide" | "medium" | "closeup" | "two-shot" | "pan-follow";

export interface AnimatedCharacterSpec {
  id: string;
  name: string;
  role: string;
  position: "left" | "center" | "right";
  facing: "left" | "right" | "front";
  speaking: boolean;
  action: CharacterAction;
  emotion: CharacterEmotion;
  skinHex: string;
  shirtHex: string;
  pantsHex: string;
  hairHex: string;
  hairStyle: "short" | "spiky" | "long" | "curly" | "bald" | "bun";
  accessory: CharacterAccessory;
  prop: CharacterProp;
  scale?: number;
  overheadStat?: string;
  overheadColor?: string;
}

export interface AnimatedSceneSpec {
  visualStyle: AnimationVisualStyle;
  background: SceneBackground;
  timeOfDay: "day" | "sunset" | "night";
  cameraAngle: CameraAngle;
  effect: SceneEffect;
  floatingBadge?: string; // e.g. "PLAT", "$100", "DAY 1", "!", "?"
  characters: AnimatedCharacterSpec[];
  speechBubble?: string; // short 1-4 word comic thought/bubble text
}

export interface VideoScene {
  id: string;
  label: string;
  durationSec: number;
  narration: string;
  onScreenText: string;
  visualDirection: string;
  cameraMotion: CameraMotion;
  accentHex: string;
  mediaUrl: string;
  mediaType?: "image" | "video";
  sceneKind?: SceneKind;
  transition?: ClipTransition;
  paletteTopHex?: string;
  paletteBottomHex?: string;
  focalLabel?: string;
  isProcedural?: boolean;
  animationSpec?: AnimatedSceneSpec;
  searchQuery?: string;
  realPhotoTitle?: string;
  realPhotoSource?: string;
}

export interface StudioProject {
  id: string;
  type: "video" | "ugc" | "carousel" | "voice";
  title: string;
  hook?: string;
  platform: SocialPlatform;
  aspectRatio: AspectRatio;
  language: string;
  tone: string;
  musicMood: string;
  caption: string;
  hashtags: string[];
  cta?: string;
  scenes: VideoScene[];
  avatarId?: string;
  voiceId?: string;
  captionStyle?: CaptionStyle;
  captionsEnabled?: boolean;
  captionText?: string;
  audioKey?: string;
  voiceVolume?: number;
  bgAudioName?: string;
  bgAudioVolume?: number;
  slides?: CarouselSlide[];
  updatedAt: string;
  createdAt: string;
  status: "draft" | "ready" | "scheduled" | "published";
}

export interface CarouselSlide {
  id: string;
  kicker: string;
  heading: string;
  body: string;
  footerNote: string;
}

export interface ScheduledPost {
  id: string;
  projectId?: string;
  title: string;
  caption: string;
  hashtags: string[];
  platforms: SocialPlatform[];
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:MM
  status: "draft" | "scheduled" | "published";
  mediaUrl?: string;
  format: "Video" | "UGC Avatar" | "Carousel" | "Post";
}

export interface AvatarProfile {
  id: string;
  name: string;
  role: string;
  languages: string[];
  defaultVoice: string;
  styleTag: string;
  imageUrl: string;
  description: string;
}

export interface CreativeTemplate {
  id: string;
  title: string;
  category: "UGC Ads" | "Reels & TikTok" | "Product Launch" | "Education" | "Storytelling";
  platform: SocialPlatform;
  aspectRatio: AspectRatio;
  durationSec: number;
  hookPreview: string;
  promptSeed: string;
  thumbnailUrl: string;
  recommendedAvatarId?: string;
  recommendedVoice: string;
}

export interface WorkspacePreferences {
  theme: "dark" | "light";
  uiLanguage: "en" | "fr";
  defaultPlatform: SocialPlatform;
  defaultContentLanguage: string;
  defaultVoice: string;
  brandHandle: string;
}
