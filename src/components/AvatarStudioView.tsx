import { useEffect, useState } from "react";
import { CalendarPlus, Loader2, Mic, Save, Upload, UserRound } from "lucide-react";
import type { CaptionStyle, StudioProject, VideoScene } from "../types";
import { AVATARS, CONTENT_LANGUAGES, VOICE_OPTIONS } from "../lib/catalog";
import { base64ToObjectUrl, loadAudioBlob, saveAudioBlob, uid } from "../lib/storage";
import { CanvasVideoPlayer } from "./CanvasVideoPlayer";

interface AvatarStudioViewProps {
  onSaveProject: (project: StudioProject) => void;
  onScheduleProject: (project: StudioProject) => void;
  onToast: (message: string) => void;
}

export function AvatarStudioView({
  onSaveProject,
  onScheduleProject,
  onToast,
}: AvatarStudioViewProps) {
  const [selectedAvatarId, setSelectedAvatarId] = useState(AVATARS[0].id);
  const [customPhoto, setCustomPhoto] = useState<string | null>(null);
  const [product, setProduct] = useState(
    "Rissey IA — a free all-in-one content studio where creators turn raw ideas into short videos, voiceovers, carousels, and scheduled social posts."
  );
  const [audience, setAudience] = useState("Solo creators, freelancers, and small brands");
  const [adStyle, setAdStyle] = useState("Authentic testimonial");
  const [language, setLanguage] = useState("English");
  const [voiceId, setVoiceId] = useState(AVATARS[0].defaultVoice);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>("bold-center");

  const [hooks, setHooks] = useState<string[]>([
    "I dropped three paid video apps this week and my output doubled.",
    "Wait — why are people still paying monthly just to generate captions?",
    "Here's my exact 3-minute workflow for filming a week of Reels for free.",
  ]);
  const [scriptText, setScriptText] = useState(
    "I dropped three paid video apps this week and my output doubled. With Rissey IA I write one simple idea, pick my avatar and voice, and preview the finished vertical video with captions in seconds. No watermark, no credits running out. Try it on your next post and keep your whole calendar in one place."
  );
  const [title, setTitle] = useState("UGC Studio Testimonial");
  const [caption, setCaption] = useState("Full creative workflow without the monthly software stack.");
  const [hashtags, setHashtags] = useState<string[]>(["#UGC", "#CreatorEconomy", "#RisseyIA"]);
  const [voiceStyle, setVoiceStyle] = useState("Warm, natural, speaking to a friend");

  const [audioKey, setAudioKey] = useState<string | undefined>();
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isWriting, setIsWriting] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedAvatar = AVATARS.find((a) => a.id === selectedAvatarId) || AVATARS[0];
  const activePhotoUrl = customPhoto || selectedAvatar.imageUrl;

  useEffect(() => {
    let activeUrl: string | null = null;
    if (!audioKey) {
      setAudioUrl(null);
      return;
    }
    loadAudioBlob(audioKey)
      .then((blob) => {
        if (!blob) return;
        activeUrl = base64ToObjectUrl(blob.base64, blob.mimeType);
        setAudioUrl(activeUrl);
      })
      .catch(() => {});
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [audioKey]);

  const handleSelectAvatar = (id: string) => {
    setSelectedAvatarId(id);
    setCustomPhoto(null);
    const av = AVATARS.find((a) => a.id === id);
    if (av) setVoiceId(av.defaultVoice);
  };

  const handleUploadCustomAvatar = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomPhoto(reader.result);
        onToast("Custom presenter photo loaded.");
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateScript = async () => {
    setError(null);
    setIsWriting(true);
    try {
      const resp = await fetch("/api/ai/ugc-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product,
          audience,
          style: adStyle,
          language,
          durationSec: 30,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed to generate UGC script.");

      setTitle(String(data.title || "UGC Avatar Video"));
      setHooks(Array.isArray(data.hooks) ? data.hooks : []);
      setScriptText(String(data.script || ""));
      setVoiceStyle(String(data.voiceStyle || "Natural conversational tone"));
      setCaption(String(data.caption || ""));
      setHashtags(Array.isArray(data.hashtags) ? data.hashtags : []);
      onToast("UGC script and hook variants generated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate script.");
    } finally {
      setIsWriting(false);
    }
  };

  const handleSynthesizeAvatarVoice = async () => {
    if (!scriptText.trim()) {
      setError("Enter or generate a script first.");
      return;
    }
    setError(null);
    setIsSpeaking(true);
    try {
      const langObj = CONTENT_LANGUAGES.find((l) => l.label === language) || CONTENT_LANGUAGES[0];
      const resp = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: scriptText,
          voice: voiceId,
          language: langObj.code,
          style: voiceStyle,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Audio synthesis failed.");

      const newKey = uid("ugc_aud");
      await saveAudioBlob(newKey, data.audioBase64, data.mimeType || "audio/wav");
      setAudioKey(newKey);
      onToast("Avatar narration ready. Press Play to preview.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Audio synthesis failed.");
    } finally {
      setIsSpeaking(false);
    }
  };

  // Build dynamic talking-head scene splits from sentences
  const sentences = scriptText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const previewScenes: VideoScene[] = (sentences.length ? sentences : [scriptText]).map((sentence, idx) => ({
    id: `ugc_s_${idx}`,
    label: idx === 0 ? "Hook" : idx === sentences.length - 1 ? "CTA" : `Beat ${idx + 1}`,
    durationSec: Math.max(3, Math.min(8, Math.round(sentence.split(/\s+/).length / 2.6))),
    narration: sentence,
    onScreenText: sentence.length > 54 ? sentence.slice(0, 52).trim() + "..." : sentence,
    visualDirection: "Talking-head avatar frame with natural camera breathing.",
    cameraMotion: idx % 2 === 0 ? "zoom-in" : "zoom-out",
    accentHex: "#3B82F6",
    mediaUrl: activePhotoUrl,
  }));

  const buildProject = (status: StudioProject["status"] = "ready"): StudioProject => {
    const now = new Date().toISOString().slice(0, 10);
    return {
      id: uid("proj_ugc"),
      type: "ugc",
      title,
      hook: hooks[0] || previewScenes[0]?.onScreenText,
      platform: "TikTok",
      aspectRatio: "9:16",
      language,
      tone: adStyle,
      musicMood: "Voice-forward",
      caption,
      hashtags,
      scenes: previewScenes,
      avatarId: selectedAvatarId,
      voiceId,
      captionStyle,
      audioKey,
      status,
      createdAt: now,
      updatedAt: now,
    };
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="flex flex-col gap-5 xl:col-span-7">
        {/* Avatar Roster */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">UGC Avatar Studio</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Pick a studio presenter or upload your own photo · Free unlimited generation
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Photo</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadCustomAvatar(file);
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {AVATARS.map((av) => {
              const active = !customPhoto && selectedAvatarId === av.id;
              return (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => handleSelectAvatar(av.id)}
                  className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-colors ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
                      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="aspect-[3/4] w-full overflow-hidden bg-[var(--bg-subtle)]">
                    <img
                      src={av.imageUrl}
                      alt={av.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-2.5">
                    <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {av.name}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-muted)]">{av.role}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Ad Brief & AI Script Generator */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h3 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">
            Product Brief & Hook Writer
          </h3>
          <textarea
            rows={3}
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            placeholder="What are you promoting, reviewing, or explaining?"
            className="w-full resize-none rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
              <span>Audience</span>
              <input
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
              <span>Ad style</span>
              <select
                value={adStyle}
                onChange={(e) => setAdStyle(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option>Authentic testimonial</option>
                <option>Problem & solution</option>
                <option>Honest unboxing</option>
                <option>Founder direct-to-camera</option>
                <option>Quick tutorial tip</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
              <span>Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                {CONTENT_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.label}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-muted)]">
              Generates 3 hook options, spoken copy, and caption.
            </span>
            <button
              type="button"
              onClick={handleGenerateScript}
              disabled={isWriting}
              className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {isWriting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Writing script...</span>
                </>
              ) : (
                <>
                  <UserRound className="h-3.5 w-3.5" />
                  <span>Generate UGC Script</span>
                </>
              )}
            </button>
          </div>

          {error ? (
            <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          ) : null}

          {hooks.length > 0 ? (
            <div className="mt-4 border-t border-[var(--border-hairline)] pt-4">
              <div className="mb-2 text-xs font-medium text-[var(--text-muted)]">
                Click a hook to swap opening line
              </div>
              <div className="flex flex-col gap-1.5">
                {hooks.map((h, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      const rest = sentences.slice(1).join(" ");
                      setScriptText(rest ? `${h} ${rest}` : h);
                      onToast("Hook applied to script.");
                    }}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                  >
                    <span className="mr-2 font-mono text-[11px] text-[var(--text-muted)]">0{i + 1}.</span>
                    {h}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-4 border-t border-[var(--border-hairline)] pt-4">
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
              Spoken avatar script
            </label>
            <textarea
              rows={4}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              className="w-full resize-y rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </section>
      </div>

      {/* Right Preview */}
      <div className="flex flex-col gap-4 xl:col-span-5">
        <div className="xl:sticky xl:top-20 flex flex-col gap-4">
          <CanvasVideoPlayer
            scenes={previewScenes}
            aspectRatio="9:16"
            captionStyle={captionStyle}
            audioUrl={audioUrl}
            title={title}
            showAvatarPulse
            onExportComplete={(file) => onToast(`Exported ${file}.`)}
          />

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                <span>Avatar voice</span>
                <select
                  value={voiceId}
                  onChange={(e) => setVoiceId(e.target.value)}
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
                <span>Captions</span>
                <select
                  value={captionStyle}
                  onChange={(e) => setCaptionStyle(e.target.value as CaptionStyle)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="bold-center">Bold center</option>
                  <option value="clean-bottom">Clean bottom</option>
                  <option value="boxed-dark">Boxed contrast</option>
                  <option value="minimal-top">Minimal top</option>
                </select>
              </label>
            </div>

            <button
              type="button"
              onClick={handleSynthesizeAvatarVoice}
              disabled={isSpeaking}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {isSpeaking ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Synthesizing avatar voice...</span>
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  <span>{audioUrl ? "Update Avatar Voice" : "Generate Avatar Voice"}</span>
                </>
              )}
            </button>

            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onSaveProject(buildProject(audioKey ? "ready" : "draft"));
                  onToast("UGC video saved to Projects.");
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Draft</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = buildProject("scheduled");
                  onSaveProject(p);
                  onScheduleProject(p);
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>Schedule</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
