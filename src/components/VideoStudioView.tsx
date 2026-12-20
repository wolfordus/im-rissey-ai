import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarPlus,
  Captions,
  Check,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Music,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  AnimatedCharacterSpec,
  AnimatedSceneSpec,
  AnimationVisualStyle,
  AspectRatio,
  CameraAngle,
  CameraMotion,
  CaptionStyle,
  CharacterAccessory,
  CharacterAction,
  CharacterEmotion,
  CharacterProp,
  ClipTransition,
  SceneBackground,
  SceneEffect,
  SceneKind,
  SocialPlatform,
  StudioProject,
  VideoScene,
} from "../types";
import { CONTENT_LANGUAGES, VOICE_OPTIONS } from "../lib/catalog";
import { AMBIENT_PRESETS, type AmbientPresetId } from "../lib/ambientAudio";
import { pickFallbackPalette } from "../lib/sceneArtGenerator";
import {
  buildFallbackAnimationSpec,
  renderAnimatedSnapshotDataUrl,
} from "../lib/cartoonCharacterRenderer";
import { renderThreeSnapshotDataUrl } from "../lib/threeShortsRenderer";
import { analyzeVoiceSample, type VoiceSampleProfile } from "../lib/voiceMatcher";
import { base64ToObjectUrl, formatDuration, loadAudioBlob, saveAudioBlob, uid } from "../lib/storage";
import { CanvasVideoPlayer } from "./CanvasVideoPlayer";

type StudioTab = "media" | "voice" | "captions" | "audio";
type BuildStep = "idle" | "script" | "visuals" | "voice" | "sync" | "done";

const BACKGROUND_OPTIONS: Array<{ id: SceneBackground; label: string }> = [
  { id: "small-town", label: "Small Town Street" },
  { id: "city-street-rain", label: "Rainy City Night" },
  { id: "city-street-day", label: "City Street Day" },
  { id: "stadium-field", label: "Arena / Stadium" },
  { id: "park-bench", label: "Park Bench" },
  { id: "bedroom-desk", label: "Bedroom / Gaming Desk" },
  { id: "office-work", label: "Office Desk" },
  { id: "cafe-shop", label: "Cafe / Counter" },
  { id: "kitchen-warm", label: "Warm Kitchen" },
  { id: "school-hall", label: "School Hallway" },
  { id: "rooftop-sunset", label: "Rooftop Sunset" },
  { id: "snow-night", label: "Snowy Night" },
  { id: "car-road", label: "Moving Road" },
  { id: "gym-training", label: "Gym" },
  { id: "stage-spotlight", label: "Stage Spotlight" },
];

const ACTION_OPTIONS: Array<{ id: CharacterAction; label: string }> = [
  { id: "talking", label: "Talking + hand gestures" },
  { id: "waving", label: "Waving" },
  { id: "walking", label: "Walking" },
  { id: "sitting-sad", label: "Sitting sad" },
  { id: "giving", label: "Handing / giving" },
  { id: "receiving", label: "Receiving warmly" },
  { id: "cheering", label: "Cheering arms up" },
  { id: "pointing", label: "Pointing" },
  { id: "shrugging", label: "Shrugging" },
  { id: "thinking", label: "Thinking (chin)" },
  { id: "working-laptop", label: "Typing on laptop" },
  { id: "holding-phone", label: "Using phone" },
  { id: "eating", label: "Eating" },
  { id: "shocked", label: "Shocked jump" },
  { id: "laughing", label: "Laughing" },
  { id: "crying", label: "Crying" },
  { id: "arguing", label: "Arguing / yelling" },
  { id: "sleeping", label: "Sleeping" },
];

const EMOTION_OPTIONS: Array<{ id: CharacterEmotion; label: string }> = [
  { id: "neutral", label: "Neutral" },
  { id: "happy", label: "Happy" },
  { id: "sad", label: "Sad" },
  { id: "shocked", label: "Shocked" },
  { id: "angry", label: "Angry" },
  { id: "kind", label: "Kind / warm" },
  { id: "tired", label: "Tired" },
  { id: "determined", label: "Determined" },
];

const ACCESSORY_OPTIONS: Array<{ id: CharacterAccessory; label: string }> = [
  { id: "none", label: "None" },
  { id: "beanie", label: "Beanie" },
  { id: "cap", label: "Cap" },
  { id: "headphones", label: "Headphones" },
  { id: "glasses", label: "Glasses" },
  { id: "beard", label: "Beard" },
  { id: "scarf", label: "Scarf" },
  { id: "tie", label: "Tie" },
  { id: "crown", label: "Crown" },
  { id: "hat-fedora", label: "Fedora hat" },
];

const PROP_OPTIONS: Array<{ id: CharacterProp; label: string }> = [
  { id: "none", label: "None" },
  { id: "food-bag", label: "Warm meal bag" },
  { id: "coffee-cup", label: "Coffee cup" },
  { id: "sign-help", label: "HELP sign" },
  { id: "money", label: "Cash / money" },
  { id: "controller", label: "Game controller" },
  { id: "soccer-ball", label: "Soccer ball" },
  { id: "phone", label: "Phone" },
  { id: "laptop", label: "Laptop" },
  { id: "umbrella", label: "Umbrella" },
  { id: "heart", label: "Heart" },
  { id: "trophy", label: "Trophy" },
  { id: "mic", label: "Microphone" },
  { id: "book", label: "Book" },
  { id: "bouquet", label: "Flowers" },
  { id: "coin", label: "Gold coin" },
];

const EFFECT_OPTIONS: Array<{ id: SceneEffect; label: string }> = [
  { id: "none", label: "None" },
  { id: "rain", label: "Rain" },
  { id: "snow", label: "Snow" },
  { id: "sparkles", label: "Sparkles" },
  { id: "confetti", label: "Confetti" },
  { id: "hearts", label: "Hearts" },
  { id: "coins", label: "Coins" },
  { id: "speed-lines", label: "Speed lines" },
];

const CAMERA_OPTIONS: Array<{ id: CameraAngle; label: string }> = [
  { id: "wide", label: "Wide shot" },
  { id: "medium", label: "Medium shot" },
  { id: "closeup", label: "Close-up" },
  { id: "two-shot", label: "Two characters" },
  { id: "pan-follow", label: "Pan camera" },
];

const SCENE_KIND_OPTIONS: Array<{ id: SceneKind; label: string }> = [
  { id: "money-growth", label: "Money & Growth" },
  { id: "fitness-energy", label: "Fitness & Energy" },
  { id: "tech-code", label: "Tech & Data" },
  { id: "nature-calm", label: "Nature & Calm" },
  { id: "space-cosmos", label: "Space & Cosmos" },
  { id: "city-night", label: "City & Night" },
  { id: "focus-brain", label: "Focus & Mind" },
  { id: "food-warm", label: "Food & Warmth" },
  { id: "comparison-split", label: "Compare A vs B" },
  { id: "story-cinema", label: "Story & Cinema" },
];

const KIND_TO_MOTIF = {
  "money-growth": "kinetic-bars",
  "fitness-energy": "wave-contours",
  "tech-code": "editorial-grid",
  "nature-calm": "sunlit-horizon",
  "space-cosmos": "orbit-rings",
  "city-night": "architectural-arches",
  "focus-brain": "orbit-rings",
  "food-warm": "botanical-forms",
  "comparison-split": "editorial-grid",
  "story-cinema": "studio-spotlight",
} as const;

interface VideoStudioViewProps {
  initialProject?: StudioProject | null;
  initialPromptSeed?: string;
  initialPlatform?: SocialPlatform;
  initialLanguage?: string;
  initialVoice?: string;
  onSaveProject: (project: StudioProject) => void;
  onScheduleProject: (project: StudioProject) => void;
  onToast: (message: string) => void;
}

export function VideoStudioView({
  initialProject,
  initialPromptSeed = "",
  initialPlatform = "YouTube",
  initialLanguage = "English",
  initialVoice = "Adam",
  onSaveProject,
  onScheduleProject,
  onToast,
}: VideoStudioViewProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>("media");
  const [isDraggingMedia, setIsDraggingMedia] = useState(false);

  const [projectId, setProjectId] = useState(initialProject?.id || uid("proj"));
  const [title, setTitle] = useState(initialProject?.title || "My YouTube Short");
  const [platform] = useState<SocialPlatform>(initialProject?.platform || initialPlatform);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(initialProject?.aspectRatio || "9:16");
  const [visualStyle, setVisualStyle] = useState<AnimationVisualStyle>("blocky");
  const [durationTarget, setDurationTarget] = useState(45);
  const [language, setLanguage] = useState(initialProject?.language || initialLanguage);
  const [tone, setTone] = useState(initialProject?.tone || "Funny & emotional animated YouTube Shorts storytelling");
  const [voiceId, setVoiceId] = useState(initialProject?.voiceId || initialVoice || "Adam");

  // PC Reference Voice Sample Profile (speaks AI-generated narration in matched voice!)
  const [voiceSample, setVoiceSample] = useState<VoiceSampleProfile | null>(null);
  const [voiceSampleMode, setVoiceSampleMode] = useState<"match" | "direct">("match");
  const [isAnalyzingVoice, setIsAnalyzingVoice] = useState(false);

  // Autonomous One-Click Topic Prompt
  const [topicPrompt, setTopicPrompt] = useState(
    initialPromptSeed ||
      "In this town, everyone is hardstuck in Platinum rank — even the mayor misses open nets. Tell a funny animated story about one kid trying to hit Diamond."
  );
  const [buildStep, setBuildStep] = useState<BuildStep>("idle");
  const [autoPlayKey, setAutoPlayKey] = useState(0);

  // Animated Scene & Character Customizer Modal State
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);

  // 1. Background Media (defaults to live talking-character animated scenes!)
  const [scenes, setScenes] = useState<VideoScene[]>(() => {
    if (initialProject?.scenes?.length) return initialProject.scenes;
    const starter: Array<{
      label: string;
      kind: SceneKind;
      text: string;
      acc: string;
      spec: AnimatedSceneSpec;
    }> = [
      {
        label: "In this town",
        kind: "story-cinema",
        text: "In this town, everyone talks with their hands and acts out your story.",
        acc: "#3b82f6",
        spec: {
          visualStyle: "blocky",
          background: "small-town",
          timeOfDay: "day",
          cameraAngle: "two-shot",
          effect: "sparkles",
          characters: [
            {
              id: "jay",
              name: "Jay",
              role: "Hero",
              position: "left",
              facing: "right",
              speaking: true,
              action: "pointing",
              emotion: "determined",
              skinHex: "#f1c27d",
              shirtHex: "#dc2626",
              pantsHex: "#1e293b",
              hairHex: "#18181b",
              hairStyle: "spiky",
              accessory: "headphones",
              prop: "controller",
              scale: 1.04,
            },
            {
              id: "sam",
              name: "Sam",
              role: "Best friend",
              position: "right",
              facing: "left",
              speaking: false,
              action: "shrugging",
              emotion: "shocked",
              skinHex: "#8d5524",
              shirtHex: "#0d9488",
              pantsHex: "#1f2937",
              hairHex: "#d4a359",
              hairStyle: "curly",
              accessory: "glasses",
              prop: "soccer-ball",
              scale: 0.94,
            },
          ],
        },
      },
      {
        label: "Rainy street",
        kind: "city-night",
        text: "Type a story about a homeless man and watch real 3D characters act it out.",
        acc: "#60a5fa",
        spec: {
          visualStyle: "blocky",
          background: "city-street-rain",
          timeOfDay: "night",
          cameraAngle: "two-shot",
          effect: "rain",
          characters: [
            {
              id: "arthur",
              name: "Arthur",
              role: "Homeless man",
              position: "left",
              facing: "right",
              speaking: true,
              action: "sitting-sad",
              emotion: "sad",
              skinHex: "#c68642",
              shirtHex: "#57534e",
              pantsHex: "#1f2937",
              hairHex: "#9ca3af",
              hairStyle: "short",
              accessory: "beanie",
              prop: "sign-help",
              scale: 1.0,
            },
            {
              id: "maya",
              name: "Maya",
              role: "Kind stranger",
              position: "right",
              facing: "left",
              speaking: false,
              action: "giving",
              emotion: "kind",
              skinHex: "#ffdbac",
              shirtHex: "#f59e0b",
              pantsHex: "#1d3557",
              hairHex: "#7c2d12",
              hairStyle: "long",
              accessory: "scarf",
              prop: "food-bag",
              scale: 0.92,
            },
          ],
        },
      },
      {
        label: "Victory",
        kind: "fitness-energy",
        text: "Watch Blocky Town characters act out your story with effects, Adam's voice, and free export.",
        acc: "#f59e0b",
        spec: {
          visualStyle: "blocky",
          background: "stadium-field",
          timeOfDay: "night",
          cameraAngle: "medium",
          effect: "confetti",
          characters: [
            {
              id: "jay",
              name: "Jay",
              role: "Hero",
              position: "center",
              facing: "front",
              speaking: true,
              action: "cheering",
              emotion: "happy",
              skinHex: "#f1c27d",
              shirtHex: "#dc2626",
              pantsHex: "#1e293b",
              hairHex: "#18181b",
              hairStyle: "spiky",
              accessory: "crown",
              prop: "trophy",
              scale: 1.04,
            },
          ],
        },
      },
    ];
    return starter.map((st, idx) => ({
      id: uid("sc"),
      label: st.label,
      durationSec: 4,
      narration: st.text,
      onScreenText: st.text,
      visualDirection: "",
      cameraMotion: idx % 2 === 0 ? "zoom-in" : "pan-right",
      accentHex: st.acc,
      paletteTopHex: "#151d33",
      paletteBottomHex: "#090c14",
      focalLabel: st.spec.floatingBadge || "",
      sceneKind: st.kind,
      transition: idx === 0 ? "fade" : "punch",
      isProcedural: true,
      animationSpec: st.spec,
      mediaType: "image",
      mediaUrl:
        renderThreeSnapshotDataUrl(st.spec, st.acc, "9:16", idx) ||
        renderAnimatedSnapshotDataUrl(st.spec, st.acc, "9:16", idx),
    }));
  });

  // 2. Voice Narration
  const [narrationText, setNarrationText] = useState(() =>
    (initialProject?.scenes || scenes)
      .map((s) => s.narration.trim())
      .filter(Boolean)
      .join(" ")
  );
  const [audioKey, setAudioKey] = useState<string | undefined>(initialProject?.audioKey);
  const [voiceAudioUrl, setVoiceAudioUrl] = useState<string | null>(null);
  const [voiceAudioName, setVoiceAudioName] = useState<string | null>(null);
  const [voiceVolume, setVoiceVolume] = useState(initialProject?.voiceVolume ?? 1);
  const [voicePlaybackRate, setVoicePlaybackRate] = useState(1);

  // 3. Caption Text
  const [captionsEnabled, setCaptionsEnabled] = useState(initialProject?.captionsEnabled ?? true);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(initialProject?.captionStyle || "bold-center");

  // 4. Background Audio
  const [bgAmbientPreset, setBgAmbientPreset] = useState<AmbientPresetId>("pulse");
  const [bgAudioUrl, setBgAudioUrl] = useState<string | null>(null);
  const [bgAudioName, setBgAudioName] = useState<string | null>(initialProject?.bgAudioName || null);
  const [bgAudioVolume, setBgAudioVolume] = useState(initialProject?.bgAudioVolume ?? 0.2);

  // States
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const objectUrlsRef = useRef<string[]>([]);
  const artSeedRef = useRef(101);

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  useEffect(() => {
    if (!initialProject) return;
    setProjectId(initialProject.id);
    setTitle(initialProject.title);
    setAspectRatio(initialProject.aspectRatio);
    setLanguage(initialProject.language);
    setVoiceId(initialProject.voiceId || initialVoice);
    setCaptionStyle(initialProject.captionStyle || "bold-center");
    setCaptionsEnabled(initialProject.captionsEnabled ?? true);
    if (initialProject.scenes?.length) {
      setScenes(initialProject.scenes);
      setNarrationText(
        initialProject.scenes
          .map((s) => s.narration.trim())
          .filter(Boolean)
          .join(" ")
      );
    }
    setAudioKey(initialProject.audioKey);
  }, [initialProject, initialVoice]);

  useEffect(() => {
    if (!initialPromptSeed) return;
    setTopicPrompt(initialPromptSeed);
  }, [initialPromptSeed]);

  useEffect(() => {
    let activeUrl: string | null = null;
    if (!audioKey) return;
    loadAudioBlob(audioKey)
      .then((blob) => {
        if (!blob) return;
        activeUrl = base64ToObjectUrl(blob.base64, blob.mimeType);
        setVoiceAudioUrl(activeUrl);
      })
      .catch(() => {});
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [audioKey]);

  const isAutoBuilding = buildStep !== "idle" && buildStep !== "done";

  const makeThumb = (spec: AnimatedSceneSpec, accent: string, idx: number) =>
    renderAnimatedSnapshotDataUrl(spec, accent, aspectRatio, idx);

  // Helper to synthesize speech respecting any uploaded PC voice sample profile!
  const synthesizeScriptSpeech = async (textToSpeak: string, preferredVoice?: string) => {
    const langObj = CONTENT_LANGUAGES.find((l) => l.label === language) || CONTENT_LANGUAGES[0];
    const targetVoice = voiceSample && voiceSampleMode === "match" ? voiceSample.matchedVoice : preferredVoice || voiceId;
    const targetStyle = voiceSample && voiceSampleMode === "match" ? voiceSample.stylePrompt : tone;
    const targetRate = voiceSample && voiceSampleMode === "match" ? voiceSample.playbackRate : 1;

    const ttsAbort = new AbortController();
    const ttsTimer = setTimeout(() => ttsAbort.abort(new Error("Voice request timed out.")), 30000);
    let ttsResp: Response;
    try {
      ttsResp = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ttsAbort.signal,
        body: JSON.stringify({
          text: textToSpeak.slice(0, 2200),
          voice: targetVoice,
          language: langObj.code,
          style: targetStyle,
        }),
      });
    } finally {
      clearTimeout(ttsTimer);
    }
    const ttsData = await ttsResp.json();
    if (!ttsResp.ok || !ttsData.audioBase64) {
      throw new Error(ttsData.error || "Voice generation failed.");
    }

    const newKey = uid("aud");
    await saveAudioBlob(newKey, ttsData.audioBase64, ttsData.mimeType || "audio/wav");
    setAudioKey(newKey);
    setVoicePlaybackRate(targetRate);
    setVoiceAudioName(
      voiceSample && voiceSampleMode === "match"
        ? `Matched from ${voiceSample.fileName} (${targetVoice})`
        : `AI Voice (${targetVoice})`
    );
    return newKey;
  };

  /**
   * Autonomous YouTube Shorts-Style Video Builder:
   * Longer duration (30s–120s), fast snappy moving cuts (3–6s each),
   * topic-matched real-time animated scenes, word-by-word Shorts captions,
   * and voice narration (using uploaded PC voice sample profile if chosen!).
   */
  const handleGenerateWholeVideo = async () => {
    if (!topicPrompt.trim()) {
      setError("Describe your topic and what the video should talk about first.");
      return;
    }

    setError(null);
    setBuildStep("script");

    try {
      const planAbort = new AbortController();
      const planTimer = setTimeout(() => planAbort.abort(new Error("Storyboard request timed out.")), 150000);
      let planResp: Response;
      try {
        planResp = await fetch("/api/ai/script-to-video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: planAbort.signal,
          body: JSON.stringify({
            prompt: topicPrompt.trim(),
            mode: "idea",
            platform,
            durationSec: durationTarget,
            tone,
            language,
            aspectRatio,
            visualStyle,
          }),
        });
      } catch (fetchErr) {
        const msg = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
        if ((fetchErr instanceof Error && fetchErr.name === "AbortError") || /abort|timed out/i.test(msg)) {
          throw new Error("Storyboard generation took too long. Please try again or pick a shorter length.");
        }
        throw fetchErr;
      } finally {
        clearTimeout(planTimer);
      }
      const plan = await planResp.json();
      if (!planResp.ok) throw new Error(plan.error || "Could not create the video plan.");

      const rawScenes: any[] = Array.isArray(plan.scenes) ? plan.scenes : [];
      if (rawScenes.length === 0) throw new Error("No scenes were returned. Please try again.");

      const nextTitle = String(plan.title || "AI Animated Short");
      const chosenVoice =
        voiceSample && voiceSampleMode === "match"
          ? voiceSample.matchedVoice
          : voiceId || "Adam";
      const chosenMusic = (["warm", "piano", "pulse", "none"].includes(plan.recommendedMusic)
        ? plan.recommendedMusic
        : "pulse") as AmbientPresetId;

      // Step 2: Build 100% animated talking-character clips directed by the AI!
      setBuildStep("visuals");
      artSeedRef.current += 19;
      const validKinds = SCENE_KIND_OPTIONS.map((o) => o.id);
      const validTrans: ClipTransition[] = ["punch", "flash", "slide", "fade"];

      const generatedScenes: VideoScene[] = rawScenes.map((s, idx) => {
        const fb = pickFallbackPalette(idx);
        const kind = (validKinds.includes(s.sceneKind) ? s.sceneKind : validKinds[idx % validKinds.length]) as SceneKind;
        const transition = (validTrans.includes(s.transition)
          ? s.transition
          : idx === 0
          ? "fade"
          : idx % 3 === 0
          ? "flash"
          : "punch") as ClipTransition;
        const topHex = s.paletteTopHex || fb.top;
        const botHex = s.paletteBottomHex || fb.bottom;
        const accHex = s.accentHex || fb.accent;
        const focal = String(s.focalLabel || "");
        const animSpec: AnimatedSceneSpec =
          s.animationSpec && Array.isArray(s.animationSpec.characters) && s.animationSpec.characters.length > 0
            ? {
                ...s.animationSpec,
                visualStyle,
              }
            : buildFallbackAnimationSpec(kind, String(s.label || ""), focal, visualStyle);

        return {
          id: uid("sc"),
          label: String(s.label || `Clip ${idx + 1}`),
          durationSec: Math.max(2.5, Math.min(12, Number(s.durationSec) || Math.round(durationTarget / rawScenes.length))),
          narration: String(s.narration || s.onScreenText || "").trim(),
          onScreenText: String(s.narration || s.onScreenText || "").trim(),
          visualDirection: String(s.visualDirection || ""),
          cameraMotion: (["zoom-in", "zoom-out", "pan-left", "pan-right"].includes(s.cameraMotion)
            ? s.cameraMotion
            : idx % 2 === 0
            ? "zoom-in"
            : "pan-right") as CameraMotion,
          accentHex: accHex,
          paletteTopHex: topHex,
          paletteBottomHex: botHex,
          focalLabel: focal,
          sceneKind: kind,
          transition,
          isProcedural: true,
          animationSpec: animSpec,
          mediaType: "image",
          mediaUrl: makeThumb(animSpec, accHex, idx),
        };
      });

      const fullNarration = generatedScenes
        .map((s) => s.narration.trim())
        .filter(Boolean)
        .join(" ");

      setTitle(nextTitle);
      setScenes(generatedScenes);
      setNarrationText(fullNarration);
      setVoiceId(chosenVoice);
      setCaptionsEnabled(true);
      if (!bgAudioUrl) setBgAmbientPreset(chosenMusic);

      // Step 3: Speak lines in ONE multi-speaker request (saves 10x quota!), falling back to single narrator once.
      let newAudioKey: string | undefined;
      let finalScenes = generatedScenes;
      let voiceErrorMessage = "";
      if (fullNarration && !(voiceSample && voiceSampleMode === "direct")) {
        setBuildStep("voice");
        try {
          if (!voiceSample) {
            const langObj = CONTENT_LANGUAGES.find((l) => l.label === language) || CONTENT_LANGUAGES[0];
            const dlgAbort = new AbortController();
            const dlgTimer = setTimeout(() => dlgAbort.abort(new Error("Dialogue voice timed out.")), 32000);
            let dlgResp: Response;
            try {
              dlgResp = await fetch("/api/ai/tts-dialogue", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: dlgAbort.signal,
                body: JSON.stringify({
                  language: langObj.code,
                  tone,
                  lines: generatedScenes.map((s) => {
                    const spk = s.animationSpec?.characters.find((c) => c.speaking) || s.animationSpec?.characters[0];
                    return {
                      speaker: spk?.name || "Narrator",
                      text: s.narration,
                      emotion: spk?.emotion || "expressive",
                    };
                  }),
                }),
              });
            } finally {
              clearTimeout(dlgTimer);
            }
            const dlgData = await dlgResp.json().catch(() => ({}));
            if (dlgResp.ok && dlgData.audioBase64 && dlgData.allLinesSynced !== false) {
              const newKey = uid("aud");
              await saveAudioBlob(newKey, dlgData.audioBase64, dlgData.mimeType || "audio/wav");
              setAudioKey(newKey);
              setVoicePlaybackRate(1);
              setVoiceAudioName("Multi-Speaker Cast Voices");
              newAudioKey = newKey;
              if (Array.isArray(dlgData.lineDurations) && dlgData.lineDurations.length === generatedScenes.length) {
                finalScenes = generatedScenes.map((s, i) => ({
                  ...s,
                  durationSec: dlgData.lineDurations[i] > 0.4 ? Number(dlgData.lineDurations[i]) : s.durationSec,
                }));
              }
            } else if (dlgData?.error) {
              voiceErrorMessage = String(dlgData.error);
            }
          }
          if (!newAudioKey) {
            newAudioKey = await synthesizeScriptSpeech(fullNarration, chosenVoice);
          }
        } catch (voiceErr) {
          const fallbackMsg = voiceErr instanceof Error ? voiceErr.message : "";
          if (fallbackMsg) voiceErrorMessage = fallbackMsg;
        }
      }

      setScenes(finalScenes);

      // Step 4: Sync Shorts captions, save, and play immediately!
      setBuildStep("sync");
      const now = new Date().toISOString().slice(0, 10);
      const finished: StudioProject = {
        id: projectId,
        type: "video",
        title: nextTitle,
        hook: finalScenes[0]?.onScreenText,
        platform,
        aspectRatio,
        language,
        tone,
        musicMood: chosenMusic,
        caption: String(plan.caption || ""),
        hashtags: Array.isArray(plan.hashtags) ? plan.hashtags : [],
        scenes: finalScenes,
        voiceId: chosenVoice,
        captionStyle,
        captionsEnabled: true,
        audioKey: newAudioKey,
        voiceVolume,
        bgAudioVolume,
        status: "ready",
        createdAt: initialProject?.createdAt || now,
        updatedAt: now,
      };
      onSaveProject(finished);

      setBuildStep("done");
      setAutoPlayKey((k) => k + 1);
      const totalSec = finalScenes.reduce((a, s) => a + s.durationSec, 0);
      onToast(
        voiceErrorMessage && !newAudioKey
          ? `Built ${finalScenes.length} animated clips (${formatDuration(totalSec)}). Voice unavailable: ${voiceErrorMessage}`
          : `Built ${finalScenes.length} animated character clips (${formatDuration(totalSec)}) ready to play.`
      );
    } catch (err) {
      setBuildStep("idle");
      setError(err instanceof Error ? err.message : "Could not generate the video.");
    }
  };

  // Handle uploading a voice file from PC
  const handleUploadVoiceFile = async (file: File | null) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.push(url);

    if (voiceSampleMode === "direct") {
      setAudioKey(undefined);
      setVoiceAudioUrl(url);
      setVoiceAudioName(file.name);
      setVoicePlaybackRate(1);
      setVoiceSample(null);
      onToast(`Playing uploaded audio directly: ${file.name}`);
      return;
    }

    // Analyze sample voice profile & immediately synthesize the generated script with it!
    setIsAnalyzingVoice(true);
    setError(null);
    try {
      const profile = await analyzeVoiceSample(file);
      setVoiceSample(profile);
      setVoiceId(profile.matchedVoice);
      setVoicePlaybackRate(profile.playbackRate);
      onToast(`Matched voice from ${file.name} (${profile.summary}).`);

      if (narrationText.trim()) {
        setIsGeneratingVoice(true);
        await synthesizeScriptSpeech(narrationText.trim(), profile.matchedVoice);
        onToast(`Spoke your narration script using the matched voice profile.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyze voice sample.");
    } finally {
      setIsAnalyzingVoice(false);
      setIsGeneratingVoice(false);
    }
  };

  const updateSceneAnimation = (
    sceneId: string,
    updater: (spec: AnimatedSceneSpec) => AnimatedSceneSpec
  ) => {
    setScenes((prev) =>
      prev.map((s, idx) => {
        if (s.id !== sceneId) return s;
        const baseSpec =
          s.animationSpec ||
          buildFallbackAnimationSpec(s.sceneKind || "story-cinema", s.label, s.focalLabel, visualStyle);
        const nextSpec = updater(baseSpec);
        return {
          ...s,
          isProcedural: true,
          mediaType: "image",
          animationSpec: nextSpec,
          focalLabel: nextSpec.floatingBadge || "",
          mediaUrl: makeThumb(nextSpec, s.accentHex || "#3b82f6", idx),
        };
      })
    );
  };

  const handleApplyStyleToAll = (style: AnimationVisualStyle) => {
    setVisualStyle(style);
    setScenes((prev) =>
      prev.map((s, idx) => {
        if (!s.isProcedural) return s;
        const baseSpec =
          s.animationSpec ||
          buildFallbackAnimationSpec(s.sceneKind || "story-cinema", s.label, s.focalLabel, style);
        const nextSpec = { ...baseSpec, visualStyle: style };
        return {
          ...s,
          animationSpec: nextSpec,
          mediaUrl: makeThumb(nextSpec, s.accentHex || "#3b82f6", idx),
        };
      })
    );
  };

  const handleUpdateCharacter = (
    sceneId: string,
    charIdx: number,
    patch: Partial<AnimatedCharacterSpec>
  ) => {
    updateSceneAnimation(sceneId, (spec) => {
      const nextChars = [...spec.characters];
      if (!nextChars[charIdx]) return spec;
      nextChars[charIdx] = { ...nextChars[charIdx], ...patch };
      return { ...spec, characters: nextChars };
    });
  };

  const handleRegenerateSceneStyle = (sceneId: string, idx: number) => {
    artSeedRef.current += 13;
    const fb = pickFallbackPalette(idx + artSeedRef.current);
    setScenes((prev) =>
      prev.map((s) => {
        if (s.id !== sceneId) return s;
        const baseSpec =
          s.animationSpec ||
          buildFallbackAnimationSpec(s.sceneKind || "story-cinema", s.label, s.focalLabel, visualStyle);
        const nextSpec = {
          ...baseSpec,
          characters: baseSpec.characters.map((c, ci) =>
            ci === 0 ? { ...c, shirtHex: fb.accent } : c
          ),
        };
        return {
          ...s,
          isProcedural: true,
          mediaType: "image",
          paletteTopHex: fb.top,
          paletteBottomHex: fb.bottom,
          accentHex: fb.accent,
          animationSpec: nextSpec,
          mediaUrl: makeThumb(nextSpec, fb.accent, idx),
        };
      })
    );
  };

  const handleAddMediaFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith("image/") || f.type.startsWith("video/")
    );
    if (files.length === 0) {
      setError("Please select photo (JPG, PNG, WebP) or video (MP4, WebM, MOV) files.");
      return;
    }
    setError(null);

    const newScenes: VideoScene[] = [];
    for (const file of files) {
      const isVideo = file.type.startsWith("video/");
      const url = URL.createObjectURL(file);
      objectUrlsRef.current.push(url);

      let durationSec = 5;
      if (isVideo) {
        durationSec = await new Promise<number>((resolve) => {
          const probe = document.createElement("video");
          probe.preload = "metadata";
          probe.src = url;
          probe.onloadedmetadata = () => {
            const d = Number.isFinite(probe.duration) ? probe.duration : 6;
            resolve(Math.max(2, Math.min(45, Math.round(d))));
          };
          probe.onerror = () => resolve(6);
        });
      }

      newScenes.push({
        id: uid("sc"),
        label: file.name.replace(/\.[^.]+$/, "").slice(0, 24) || (isVideo ? "Video clip" : "Photo"),
        durationSec,
        narration: "",
        onScreenText: "",
        visualDirection: "",
        cameraMotion: "zoom-in",
        accentHex: "#3B82F6",
        mediaUrl: url,
        mediaType: isVideo ? "video" : "image",
        isProcedural: false,
        transition: "punch",
      });
    }

    setScenes((prev) => [...prev, ...newScenes]);
    onToast(`Added ${newScenes.length} ${newScenes.length === 1 ? "file" : "files"} from your PC.`);
  };

  const handleMoveScene = (index: number, dir: -1 | 1) => {
    setScenes((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleSyncCaptionsFromNarration = () => {
    const sentences = narrationText
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length === 0 || scenes.length === 0) {
      onToast("Write narration text first.");
      return;
    }

    setScenes((prev) =>
      prev.map((sc, i) => {
        const startIdx = Math.floor((i * sentences.length) / prev.length);
        const endIdx = Math.max(startIdx + 1, Math.floor(((i + 1) * sentences.length) / prev.length));
        const chunk = sentences.slice(startIdx, endIdx).join(" ");
        return { ...sc, narration: chunk, onScreenText: chunk };
      })
    );
    setCaptionsEnabled(true);
    onToast("Captions synced across your clips.");
  };

  const handleGenerateVoiceover = async () => {
    if (!narrationText.trim()) {
      setError("Enter narration text first.");
      return;
    }
    setError(null);
    setIsGeneratingVoice(true);
    try {
      await synthesizeScriptSpeech(narrationText.trim());
      onToast("Voice narration created.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voice generation failed.");
    } finally {
      setIsGeneratingVoice(false);
    }
  };

  const handleUploadBgAudio = (file: File | null) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.push(url);
    setBgAudioUrl(url);
    setBgAudioName(file.name);
    setBgAmbientPreset("none");
    onToast(`Background audio loaded: ${file.name}`);
  };

  const buildCurrentProject = (status: StudioProject["status"] = "ready"): StudioProject => {
    const now = new Date().toISOString().slice(0, 10);
    return {
      id: projectId,
      type: "video",
      title: title.trim() || "My YouTube Short",
      platform,
      aspectRatio,
      language,
      tone,
      musicMood: bgAudioName || bgAmbientPreset,
      caption: scenes[0]?.onScreenText || narrationText.slice(0, 120),
      hashtags: ["#Shorts", "#RisseyIA"],
      scenes,
      voiceId,
      captionStyle,
      captionsEnabled,
      audioKey,
      voiceVolume,
      bgAudioName: bgAudioName || undefined,
      bgAudioVolume,
      status,
      createdAt: initialProject?.createdAt || now,
      updatedAt: now,
    };
  };

  const totalSec = scenes.reduce((a, s) => a + Number(s.durationSec || 0), 0);

  const TABS: Array<{ id: StudioTab; label: string; icon: typeof Film; hint: string }> = [
    { id: "media", label: "Background Media", icon: Film, hint: `${scenes.length} clips · ${formatDuration(totalSec)}` },
    { id: "voice", label: "Voice Narration", icon: Mic, hint: voiceSample ? "Voice matched" : voiceAudioUrl ? "Ready" : "Optional" },
    { id: "captions", label: "Caption Text", icon: Captions, hint: captionsEnabled ? "Shorts style" : "Off" },
    {
      id: "audio",
      label: "Background Audio",
      icon: Music,
      hint: bgAudioName ? "Uploaded" : bgAmbientPreset === "none" ? "Off" : AMBIENT_PRESETS.find((p) => p.id === bgAmbientPreset)?.label || "",
    },
  ];

  const STEP_LABELS: Array<{ id: BuildStep; label: string }> = [
    { id: "script", label: "Story script & cuts" },
    { id: "visuals", label: "Animated characters" },
    { id: "voice", label: "Voice narration" },
    { id: "sync", label: "Lip-sync & captions" },
  ];
  const stepOrder: BuildStep[] = ["script", "visuals", "voice", "sync", "done"];
  const currentStepIdx = stepOrder.indexOf(buildStep);
  const editingScene = editingSceneId ? scenes.find((s) => s.id === editingSceneId) || null : null;

  return (
    <div className="flex flex-col gap-5">
      {/* HERO: One-Click Autonomous Animated Character Shorts Builder */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Create Animated Character Videos Automatically
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              No stock photos — Rissey IA creates expressive animated characters that talk with lip-sync, gesture with their hands, hold props, and act out your story.
            </p>
          </div>
          <span className="text-[11px] font-medium text-[var(--accent)]">Up to 2 min · 100% Free</span>
        </div>

        <textarea
          rows={3}
          value={topicPrompt}
          onChange={(e) => setTopicPrompt(e.target.value)}
          placeholder="Describe your story — e.g. 'In this town we are all hardstuck Plat...' or 'A homeless man on a rainy street meets a kind stranger...'"
          className="w-full resize-none rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
        />

        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
          <span>Try:</span>
          <button
            type="button"
            onClick={() =>
              setTopicPrompt(
                "In this town, everyone is hardstuck in Platinum rank — even the mayor misses open nets. Tell a funny animated story about one kid trying to hit Diamond."
              )
            }
            className="text-[var(--accent)] hover:underline"
          >
            &ldquo;In this town we are all hardstuck Plat&rdquo;
          </button>
          <span>·</span>
          <button
            type="button"
            onClick={() =>
              setTopicPrompt(
                "Tell an emotional animated story about a homeless man sitting on a rainy city street bench, a kind stranger who stops to hand him a warm meal, and how his life changes."
              )
            }
            className="text-[var(--accent)] hover:underline"
          >
            &ldquo;Homeless man &amp; kind stranger&rdquo;
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-lg border border-[var(--accent)]/60 bg-[var(--accent-soft)] px-2.5 py-2 text-xs font-medium text-[var(--accent)]">
              Blocky Town 3D
            </span>

            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
              aria-label="Video format"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="9:16">9:16 Shorts / TikTok</option>
              <option value="16:9">16:9 YouTube</option>
              <option value="1:1">1:1 Square</option>
              <option value="4:5">4:5 Portrait</option>
            </select>

            <select
              value={durationTarget}
              onChange={(e) => setDurationTarget(Number(e.target.value))}
              aria-label="Video length"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value={30}>30 seconds</option>
              <option value={45}>45 seconds</option>
              <option value={60}>60 seconds</option>
              <option value={90}>90 seconds</option>
              <option value={120}>2 minutes</option>
            </select>

            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              aria-label="Video language"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              {CONTENT_LANGUAGES.map((l) => (
                <option key={l.code} value={l.label}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleGenerateWholeVideo}
            disabled={isAutoBuilding}
            className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {isAutoBuilding ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Building video...</span>
              </>
            ) : (
              <>
                <Film className="h-4 w-4" />
                <span>Generate Whole Video</span>
              </>
            )}
          </button>
        </div>

        {buildStep !== "idle" ? (
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--border-hairline)] pt-3 sm:grid-cols-4">
            {STEP_LABELS.map((step, i) => {
              const isActive = buildStep === step.id;
              const isDone = currentStepIdx > i || buildStep === "done";
              return (
                <div
                  key={step.id}
                  className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                    isDone
                      ? "text-[var(--text-primary)]"
                      : isActive
                      ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {isDone ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ) : isActive ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : (
                    <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-[var(--border-strong)]" />
                  )}
                  <span className="truncate">{step.label}</span>
                </div>
              );
            })}
          </div>
        ) : null}

        {error ? (
          <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-400">
            {error}
          </div>
        ) : null}
      </section>

      {/* Main Split: 4 Clean Qten-Style Tabs + Live Preview */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="flex flex-col gap-4 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Project title"
              className="min-w-[160px] flex-1 bg-transparent font-display text-sm font-semibold text-[var(--text-primary)] focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onSaveProject(buildCurrentProject("ready"));
                  onToast("Project saved.");
                }}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = buildCurrentProject("scheduled");
                  onSaveProject(p);
                  onScheduleProject(p);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>Schedule</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    setError(null);
                  }}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className={`flex items-center gap-2 text-xs font-semibold ${active ? "text-[var(--accent)]" : "text-[var(--text-primary)]"}`}>
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </div>
                  <span className="pl-5 text-[11px] text-[var(--text-muted)]">{t.hint}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: Background Media */}
          {activeTab === "media" ? (
            <section className="flex flex-col gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingMedia(true);
                }}
                onDragLeave={() => setIsDraggingMedia(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingMedia(false);
                  handleAddMediaFiles(e.dataTransfer.files);
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors ${
                  isDraggingMedia
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:border-[var(--accent)]"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                  <Upload className="h-4 w-4 text-[var(--accent)]" />
                  <span>Add real videos or photos from your PC</span>
                </div>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Mix your own MP4/WebM/JPG/PNG clips with the animated topic clips below
                </span>
                <input
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => handleAddMediaFiles(e.target.files)}
                />
              </label>

              <div className="flex flex-col divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)]">
                {scenes.map((scene, idx) => (
                  <div key={scene.id} className="flex flex-wrap items-center gap-3 p-3">
                    <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-md bg-[var(--bg-subtle)]">
                      {scene.mediaType === "video" && !scene.isProcedural ? (
                        <video src={scene.mediaUrl} muted className="h-full w-full object-cover" />
                      ) : (
                        <img
                          src={scene.mediaUrl}
                          alt={scene.label}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>

                    <div className="min-w-[110px] flex-1">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {String(idx + 1).padStart(2, "0")}. {scene.label}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                        {scene.isProcedural ? (
                          <Film className="h-3 w-3 text-[var(--accent)]" />
                        ) : (
                          <ImageIcon className="h-3 w-3 text-emerald-500" />
                        )}
                        <span className="truncate">
                          {scene.isProcedural
                            ? scene.animationSpec
                              ? `Blocky Town · ${scene.animationSpec.characters[0]?.action || "talking"}`
                              : "Animated character"
                            : scene.mediaType === "video"
                            ? "PC video"
                            : "PC photo"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {scene.isProcedural ? (
                        <button
                          type="button"
                          onClick={() => setEditingSceneId(scene.id)}
                          title="Customize animated characters, actions & background"
                          className="flex h-7 items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>Edit Character</span>
                        </button>
                      ) : null}

                      <select
                        aria-label="Transition"
                        value={scene.transition || "punch"}
                        onChange={(e) =>
                          setScenes((prev) =>
                            prev.map((s) =>
                              s.id === scene.id
                                ? { ...s, transition: e.target.value as ClipTransition }
                                : s
                            )
                          )
                        }
                        className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[11px] text-[var(--text-secondary)]"
                      >
                        <option value="punch">Punch cut</option>
                        <option value="flash">Flash cut</option>
                        <option value="slide">Slide wipe</option>
                        <option value="fade">Fade</option>
                      </select>

                      {scene.isProcedural ? (
                        <button
                          type="button"
                          onClick={() => handleRegenerateSceneStyle(scene.id, idx)}
                          title="Shuffle colors"
                          className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                          <RefreshCw className="h-3 w-3" />
                        </button>
                      ) : null}

                      <input
                        type="number"
                        min={2}
                        max={30}
                        value={scene.durationSec}
                        onChange={(e) =>
                          setScenes((prev) =>
                            prev.map((s) =>
                              s.id === scene.id
                                ? { ...s, durationSec: Math.max(2, Number(e.target.value) || 4) }
                                : s
                            )
                          )
                        }
                        aria-label="Duration seconds"
                        className="w-11 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1 py-1 text-right font-mono text-[11px] text-[var(--text-primary)] tabular-nums"
                      />
                      <span className="text-[11px] text-[var(--text-muted)]">s</span>

                      <button
                        type="button"
                        onClick={() => handleMoveScene(idx, -1)}
                        disabled={idx === 0}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveScene(idx, 1)}
                        disabled={idx === scenes.length - 1}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setScenes((prev) => prev.filter((s) => s.id !== scene.id))}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-red-400"
                        aria-label="Remove clip"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* TAB 2: Voice Narration (with PC voice sample matching!) */}
          {activeTab === "voice" ? (
            <section className="flex flex-col gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              {/* PC Voice Sample Matcher */}
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    Use a voice file from your PC
                  </span>
                  <div className="flex items-center gap-1 rounded-md bg-[var(--bg-subtle)] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setVoiceSampleMode("match")}
                      className={`rounded px-2 py-1 font-medium ${
                        voiceSampleMode === "match"
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      Speak AI script in this voice
                    </button>
                    <button
                      type="button"
                      onClick={() => setVoiceSampleMode("direct")}
                      className={`rounded px-2 py-1 font-medium ${
                        voiceSampleMode === "direct"
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      Play file directly
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]">
                    {isAnalyzingVoice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5 text-[var(--accent)]" />}
                    <span>{voiceSample ? `Change sample (${voiceSample.fileName})` : "Choose voice MP3 / WAV / M4A"}</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => handleUploadVoiceFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  {voiceSample ? (
                    <span className="text-[11px] text-[var(--accent)]">{voiceSample.summary}</span>
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Matches pitch, warmth & energy to speak your generated script
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]">
                  Narration script
                </label>
                <textarea
                  rows={5}
                  value={narrationText}
                  onChange={(e) => setNarrationText(e.target.value)}
                  placeholder="Write or edit the spoken narration..."
                  className="w-full resize-y rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                  <span>Voice preset</span>
                  <select
                    value={voiceId}
                    onChange={(e) => {
                      setVoiceId(e.target.value);
                      setVoicePlaybackRate(1);
                    }}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} — {v.tone}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                  <span>Delivery style</span>
                  <input
                    type="text"
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleGenerateVoiceover}
                  disabled={isGeneratingVoice}
                  className="flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {isGeneratingVoice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />}
                  <span>
                    {isGeneratingVoice
                      ? "Speaking script..."
                      : voiceSample && voiceSampleMode === "match"
                      ? `Speak Script (${voiceSample.matchedVoice} matched)`
                      : "Generate Voiceover"}
                  </span>
                </button>
              </div>

              {voiceAudioUrl ? (
                <div className="flex flex-col gap-2.5 border-t border-[var(--border-hairline)] pt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-primary)]">
                      {voiceAudioName || "Voice Narration"}
                    </span>
                    <span className="font-mono text-[var(--text-muted)] tabular-nums">
                      Vol {Math.round(voiceVolume * 100)}%
                    </span>
                  </div>
                  <audio controls src={voiceAudioUrl} className="w-full" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={voiceVolume}
                    onChange={(e) => setVoiceVolume(Number(e.target.value))}
                    className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
                  />
                </div>
              ) : null}
            </section>
          ) : null}

          {/* TAB 3: Caption Text */}
          {activeTab === "captions" ? (
            <section className="flex flex-col gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Caption Text</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Word-by-word highlighted YouTube Shorts captions synced to each clip
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSyncCaptionsFromNarration}
                    className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Sync from Narration
                  </button>
                  <button
                    type="button"
                    onClick={() => setCaptionsEnabled((v) => !v)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      captionsEnabled
                        ? "bg-[var(--accent)] text-white"
                        : "border border-[var(--border-hairline)] text-[var(--text-muted)]"
                    }`}
                  >
                    {captionsEnabled ? "Captions On" : "Captions Off"}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    ["bold-center", "Shorts center"],
                    ["clean-bottom", "Clean bottom"],
                    ["boxed-dark", "Boxed dark"],
                    ["minimal-top", "Top hook"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCaptionStyle(id)}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      captionStyle === id
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)]">
                {scenes.map((scene, idx) => (
                  <div key={scene.id} className="flex items-center gap-3 p-3">
                    <span className="w-12 shrink-0 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      Clip {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={scene.onScreenText}
                      onChange={(e) =>
                        setScenes((prev) =>
                          prev.map((s) =>
                            s.id === scene.id ? { ...s, onScreenText: e.target.value } : s
                          )
                        )
                      }
                      placeholder="Caption text..."
                      className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* TAB 4: Background Audio */}
          {activeTab === "audio" ? (
            <section className="flex flex-col gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Background Audio</h3>

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-6 text-center transition-colors hover:border-[var(--accent)]">
                <Upload className="h-4 w-4 text-[var(--accent)]" />
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  {bgAudioName ? `Replace music (${bgAudioName})` : "Upload music from your PC (MP3, WAV, M4A)"}
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => handleUploadBgAudio(e.target.files?.[0] || null)}
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                {AMBIENT_PRESETS.map((preset) => {
                  const active = !bgAudioUrl && bgAmbientPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setBgAudioUrl(null);
                        setBgAudioName(null);
                        setBgAmbientPreset(preset.id);
                      }}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className={`text-xs font-semibold ${active ? "text-[var(--accent)]" : "text-[var(--text-primary)]"}`}>
                        {preset.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{preset.desc}</div>
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-4">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Music volume</span>
                  <span className="font-mono text-[var(--text-muted)] tabular-nums">
                    {Math.round(bgAudioVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={bgAudioVolume}
                  onChange={(e) => setBgAudioVolume(Number(e.target.value))}
                  aria-label="Music volume"
                  className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
                />
              </div>
            </section>
          ) : null}
        </div>

        {/* Right: Sticky Live Preview */}
        <div className="xl:col-span-5">
          <div className="xl:sticky xl:top-20">
            <CanvasVideoPlayer
              scenes={scenes}
              aspectRatio={aspectRatio}
              captionStyle={captionStyle}
              captionsEnabled={captionsEnabled}
              audioUrl={voiceAudioUrl}
              voiceVolume={voiceVolume}
              voicePlaybackRate={voicePlaybackRate}
              bgAudioUrl={bgAudioUrl}
              bgAmbientPreset={bgAmbientPreset}
              bgAudioVolume={bgAudioVolume}
              title={title}
              autoPlayKey={autoPlayKey}
              onExportComplete={(file) => onToast(`Exported ${file}.`)}
            />
          </div>
        </div>
      </div>

      {/* Animated Character & Scene Editor Modal */}
      {editingScene ? (() => {
        const spec: AnimatedSceneSpec =
          editingScene.animationSpec ||
          buildFallbackAnimationSpec(editingScene.sceneKind || "story-cinema", editingScene.label, editingScene.focalLabel, visualStyle);
        const char1 = spec.characters[0];
        const char2 = spec.characters[1];

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onClick={() => setEditingSceneId(null)}
          >
            <div
              className="flex max-h-[88vh] w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Edit Animated Scene — {editingScene.label}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Customize the animated characters, hand actions, props, background &amp; weather
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingSceneId(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  aria-label="Close scene editor"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                  <span>Character Style</span>
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]">
                    Blocky Town 3D
                  </div>
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                  <span>Background</span>
                  <select
                    value={spec.background}
                    onChange={(e) =>
                      updateSceneAnimation(editingScene.id, (s) => ({
                        ...s,
                        background: e.target.value as SceneBackground,
                      }))
                    }
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    {BACKGROUND_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                  <span>Time of Day</span>
                  <select
                    value={spec.timeOfDay}
                    onChange={(e) =>
                      updateSceneAnimation(editingScene.id, (s) => ({
                        ...s,
                        timeOfDay: e.target.value as AnimatedSceneSpec["timeOfDay"],
                      }))
                    }
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="day">Day</option>
                    <option value="sunset">Sunset</option>
                    <option value="night">Night</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                  <span>Camera Shot</span>
                  <select
                    value={spec.cameraAngle}
                    onChange={(e) =>
                      updateSceneAnimation(editingScene.id, (s) => ({
                        ...s,
                        cameraAngle: e.target.value as CameraAngle,
                      }))
                    }
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    {CAMERA_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                  <span>Weather / FX</span>
                  <select
                    value={spec.effect}
                    onChange={(e) =>
                      updateSceneAnimation(editingScene.id, (s) => ({
                        ...s,
                        effect: e.target.value as SceneEffect,
                      }))
                    }
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    {EFFECT_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                  <span>Speech Bubble</span>
                  <input
                    type="text"
                    value={spec.speechBubble || ""}
                    onChange={(e) =>
                      updateSceneAnimation(editingScene.id, (s) => ({
                        ...s,
                        speechBubble: e.target.value,
                      }))
                    }
                    placeholder="e.g. No way!"
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  />
                </label>
              </div>

              {char1 ? (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Character 1 — {char1.name}
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                      <input
                        type="checkbox"
                        checked={char1.speaking}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 0, { speaking: e.target.checked })}
                      />
                      <span>Talking lip-sync</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      <span>Action</span>
                      <select
                        value={char1.action}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 0, { action: e.target.value as CharacterAction })}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        {ACTION_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      <span>Emotion</span>
                      <select
                        value={char1.emotion}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 0, { emotion: e.target.value as CharacterEmotion })}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        {EMOTION_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      <span>Prop</span>
                      <select
                        value={char1.prop}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 0, { prop: e.target.value as CharacterProp })}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        {PROP_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      <span>Hat / Accessory</span>
                      <select
                        value={char1.accessory}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 0, { accessory: e.target.value as CharacterAccessory })}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        {ACCESSORY_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      <span>Shirt Color</span>
                      <input
                        type="color"
                        value={char1.shirtHex}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 0, { shirtHex: e.target.value })}
                        className="h-8 w-full cursor-pointer rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                      />
                    </label>
                    <label className="col-span-2 flex flex-col gap-1 text-[11px] text-[var(--text-muted)] sm:col-span-3">
                      <span>Floating Stat Above Head (optional — e.g. $10,000,000, BRONZE I, IQ 185)</span>
                      <input
                        type="text"
                        maxLength={20}
                        placeholder="Leave blank to hide"
                        value={char1.overheadStat || ""}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 0, { overheadStat: e.target.value })}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Character 2 {char2 ? `— ${char2.name}` : "(Optional)"}
                  </span>
                  {char2 ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateSceneAnimation(editingScene.id, (s) => ({
                          ...s,
                          characters: s.characters.slice(0, 1).map((c) => ({ ...c, position: "center", facing: "front" })),
                        }))
                      }
                      className="text-[11px] text-red-400 hover:underline"
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        updateSceneAnimation(editingScene.id, (s) => ({
                          ...s,
                          cameraAngle: "two-shot",
                          characters: [
                            { ...s.characters[0], position: "left", facing: "right" },
                            {
                              id: "c2",
                              name: "Maya",
                              role: "Friend",
                              position: "right",
                              facing: "left",
                              speaking: false,
                              action: "waving",
                              emotion: "happy",
                              skinHex: "#f1c27d",
                              shirtHex: "#10b981",
                              pantsHex: "#1e293b",
                              hairHex: "#292524",
                              hairStyle: "long",
                              accessory: "none",
                              prop: "none",
                            },
                          ],
                        }))
                      }
                      className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                    >
                      + Add 2nd character
                    </button>
                  )}
                </div>

                {char2 ? (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      <span>Action</span>
                      <select
                        value={char2.action}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 1, { action: e.target.value as CharacterAction })}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        {ACTION_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      <span>Emotion</span>
                      <select
                        value={char2.emotion}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 1, { emotion: e.target.value as CharacterEmotion })}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        {EMOTION_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      <span>Prop</span>
                      <select
                        value={char2.prop}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 1, { prop: e.target.value as CharacterProp })}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        {PROP_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    </label>
                    <label className="col-span-2 flex flex-col gap-1 text-[11px] text-[var(--text-muted)] sm:col-span-3">
                      <span>Floating Stat Above Head (optional — e.g. $0, SSL, LVL 99)</span>
                      <input
                        type="text"
                        maxLength={20}
                        placeholder="Leave blank to hide"
                        value={char2.overheadStat || ""}
                        onChange={(e) => handleUpdateCharacter(editingScene.id, 1, { overheadStat: e.target.value })}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </label>
                  </div>
                ) : null}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setEditingSceneId(null)}
                  className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })() : null}
    </div>
  );
}
