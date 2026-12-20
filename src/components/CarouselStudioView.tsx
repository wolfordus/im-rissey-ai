import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Download, Layers, Loader2, Save } from "lucide-react";
import type { CarouselSlide, StudioProject } from "../types";
import { CONTENT_LANGUAGES } from "../lib/catalog";
import { uid } from "../lib/storage";

interface CarouselStudioViewProps {
  onSaveProject: (project: StudioProject) => void;
  onToast: (message: string) => void;
}

const SLIDE_THEMES = {
  obsidian: { label: "Obsidian", bg: "#0e1118", fg: "#f5f7fb", muted: "#98a1b3", accent: "#3b82f6" },
  paper: { label: "Paper", bg: "#f6f5f2", fg: "#14161b", muted: "#586071", accent: "#2563eb" },
  cobalt: { label: "Cobalt", bg: "#10234d", fg: "#f8fafc", muted: "#b6c7ea", accent: "#60a5fa" },
  slate: { label: "Slate", bg: "#1e2430", fg: "#f1f5f9", muted: "#94a3b8", accent: "#38bdf8" },
} as const;

type ThemeKey = keyof typeof SLIDE_THEMES;

export function CarouselStudioView({ onSaveProject, onToast }: CarouselStudioViewProps) {
  const [tab, setTab] = useState<"carousel" | "copy" | "prompts">("carousel");

  // Carousel state
  const [topic, setTopic] = useState("5 simple editing habits that double short-form watch time");
  const [language, setLanguage] = useState("English");
  const [slideCount, setSlideCount] = useState(5);
  const [themeKey, setThemeKey] = useState<ThemeKey>("obsidian");
  const [slides, setSlides] = useState<CarouselSlide[]>([
    {
      id: "cs_1",
      kicker: "Guide · 01",
      heading: "5 editing habits that hold attention longer",
      body: "Small pacing shifts beat expensive cameras every single time. Here is the exact checklist.",
      footerNote: "Swipe ->",
    },
    {
      id: "cs_2",
      kicker: "Habit · 02",
      heading: "Cut the first half-second of silence",
      body: "Start mid-thought or on motion. Viewers decide whether to stay before your second word.",
      footerNote: "Keep intros tight",
    },
    {
      id: "cs_3",
      kicker: "Habit · 03",
      heading: "Change the frame every four seconds",
      body: "A subtle zoom, B-roll cut, or clean caption update resets focus without visual clutter.",
      footerNote: "Use Ken Burns motion",
    },
    {
      id: "cs_4",
      kicker: "Habit · 04",
      heading: "Keep captions under two clean lines",
      body: "Short chunks read faster on mobile and lift silent autoplay completion.",
      footerNote: "High contrast matters",
    },
    {
      id: "cs_5",
      kicker: "Summary · 05",
      heading: "Publish consistently with one free studio",
      body: "Write once, voice locally, and map your next two weeks inside Rissey IA.",
      footerNote: "Save for later",
    },
  ]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [title, setTitle] = useState("5 Editing Habits Carousel");
  const [caption, setCaption] = useState("Save this carousel before editing your next batch.");
  const [hashtags, setHashtags] = useState<string[]>(["#VideoEditing", "#CreatorTips", "#Reels"]);

  // Social Copy state
  const [copyTopic, setCopyTopic] = useState(
    "Launching a free all-in-one AI video, avatar, and scheduling studio for solo creators."
  );
  const [socialPosts, setSocialPosts] = useState<
    Array<{ platform: string; hook: string; caption: string; hashtags: string[]; bestTime: string }>
  >([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  // Prompt Studio state
  const [promptConcept, setPromptConcept] = useState(
    "Minimal matte ceramic perfume bottle on warm limestone with sharp morning sunlight shadows"
  );
  const [promptStyle, setPromptStyle] = useState("Editorial Photography");
  const [promptAspect, setPromptAspect] = useState("9:16");
  const [shotPrompts, setShotPrompts] = useState<
    Array<{ title: string; lens: string; lighting: string; prompt: string }>
  >([]);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const theme = SLIDE_THEMES[themeKey];
  const currentSlide = slides[activeIdx] || slides[0];

  const handleGenerateCarousel = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const resp = await fetch("/api/ai/carousel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, slideCount, language, platform: "Instagram" }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Carousel generation failed.");
      setTitle(String(data.title || "Generated Carousel"));
      setCaption(String(data.caption || ""));
      setHashtags(Array.isArray(data.hashtags) ? data.hashtags : []);
      setSlides(
        (data.slides || []).map((s: any, i: number) => ({
          id: uid("cs"),
          kicker: String(s.kicker || `Slide ${i + 1}`),
          heading: String(s.heading || ""),
          body: String(s.body || ""),
          footerNote: String(s.footerNote || ""),
        }))
      );
      setActiveIdx(0);
      onToast("Carousel slides generated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate carousel.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportSlidePng = (slide: CarouselSlide, idx: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, 1080, 1350);

    // Subtle hairline top accent
    ctx.fillStyle = theme.accent;
    ctx.fillRect(96, 110, 88, 6);

    ctx.fillStyle = theme.muted;
    ctx.font = '500 32px "JetBrains Mono", monospace';
    ctx.fillText(slide.kicker, 96, 190);

    // Wrapped Heading
    ctx.fillStyle = theme.fg;
    ctx.font = '700 84px "Bricolage Grotesque", sans-serif';
    const wrap = (text: string, maxW: number, fontSize: number, startY: number, lh: number) => {
      const words = text.split(/\s+/);
      let line = "";
      let y = startY;
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxW && line) {
          ctx.fillText(line, 96, y);
          line = word;
          y += lh;
        } else {
          line = test;
        }
      }
      if (line) {
        ctx.fillText(line, 96, y);
        y += lh;
      }
      return y;
    };

    const afterHeading = wrap(slide.heading, 888, 84, 340, 102);

    ctx.fillStyle = theme.muted;
    ctx.font = '400 42px "DM Sans", sans-serif';
    wrap(slide.body, 888, 42, afterHeading + 48, 62);

    // Footer
    ctx.fillStyle = theme.muted;
    ctx.fillRect(96, 1185, 888, 2);
    ctx.font = '500 28px "DM Sans", sans-serif';
    ctx.fillText(slide.footerNote || "Rissey IA", 96, 1245);
    ctx.textAlign = "right";
    ctx.font = '500 28px "JetBrains Mono", monospace';
    ctx.fillText(`${String(idx + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`, 984, 1245);

    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `rissey-slide-${idx + 1}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onToast(`Slide ${idx + 1} exported as PNG.`);
  };

  const handleGenerateCopy = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const resp = await fetch("/api/ai/social-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: copyTopic,
          platforms: ["TikTok", "Instagram", "LinkedIn", "X"],
          language,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not generate social captions.");
      setSocialPosts(Array.isArray(data.posts) ? data.posts : []);
      onToast("Multi-platform copy generated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGeneratePrompts = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const resp = await fetch("/api/ai/image-prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concept: promptConcept,
          style: promptStyle,
          aspectRatio: promptAspect,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Prompt studio error.");
      setShotPrompts(Array.isArray(data.prompts) ? data.prompts : []);
      onToast("4 visual shot prompts generated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Carousels, Captions & Visual Prompts
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Design 4:5 PNG carousels, platform-native social copy, and cinematic shot prompts
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
          {(
            [
              ["carousel", "Carousel Deck"],
              ["copy", "Social Copy"],
              ["prompts", "Image Prompts"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                setError(null);
              }}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === key
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
          {error}
        </div>
      ) : null}

      {tab === "carousel" ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="flex flex-col gap-5 xl:col-span-7">
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Enter carousel topic..."
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none sm:col-span-6"
                />
                <select
                  value={slideCount}
                  onChange={(e) => setSlideCount(Number(e.target.value))}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)] sm:col-span-2"
                >
                  {[4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} slides
                    </option>
                  ))}
                </select>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)] sm:col-span-2"
                >
                  {CONTENT_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.label}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleGenerateCarousel}
                  disabled={isLoading}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 sm:col-span-2"
                >
                  {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Layers className="h-3.5 w-3.5" />}
                  <span>Create</span>
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
                <div className="flex items-center gap-1.5">
                  <span className="mr-1 text-xs text-[var(--text-muted)]">Theme</span>
                  {(Object.keys(SLIDE_THEMES) as ThemeKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setThemeKey(key)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                        themeKey === key
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      {SLIDE_THEMES[key].label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date().toISOString().slice(0, 10);
                    onSaveProject({
                      id: uid("proj_car"),
                      type: "carousel",
                      title,
                      platform: "Instagram",
                      aspectRatio: "4:5",
                      language,
                      tone: "Editorial",
                      musicMood: "None",
                      caption,
                      hashtags,
                      scenes: [],
                      slides,
                      status: "ready",
                      createdAt: now,
                      updatedAt: now,
                    });
                    onToast("Carousel saved to Projects.");
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Deck</span>
                </button>
              </div>
            </section>

            {/* Editable current slide */}
            {currentSlide ? (
              <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                    Editing Slide {activeIdx + 1} of {slides.length}
                  </span>
                  <div className="flex items-center gap-1">
                    {slides.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setActiveIdx(i)}
                        className={`h-7 w-7 rounded font-mono text-xs transition-colors tabular-nums ${
                          activeIdx === i
                            ? "bg-[var(--accent)] text-white"
                            : "bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {i + 1}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-3">
                  <input
                    type="text"
                    value={currentSlide.kicker}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s, i) => (i === activeIdx ? { ...s, kicker: e.target.value } : s))
                      )
                    }
                    placeholder="Kicker"
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                  <input
                    type="text"
                    value={currentSlide.heading}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s, i) => (i === activeIdx ? { ...s, heading: e.target.value } : s))
                      )
                    }
                    placeholder="Slide headline"
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)]"
                  />
                  <textarea
                    rows={3}
                    value={currentSlide.body}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s, i) => (i === activeIdx ? { ...s, body: e.target.value } : s))
                      )
                    }
                    placeholder="Slide body copy"
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                  <input
                    type="text"
                    value={currentSlide.footerNote}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s, i) => (i === activeIdx ? { ...s, footerNote: e.target.value } : s))
                      )
                    }
                    placeholder="Footer note"
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)]"
                  />
                </div>
              </section>
            ) : null}
          </div>

          {/* Right Live Slide Preview */}
          <div className="flex flex-col items-center gap-4 xl:col-span-5">
            {currentSlide ? (
              <div
                style={{ backgroundColor: theme.bg, color: theme.fg }}
                className="flex aspect-[4/5] w-full max-w-[380px] flex-col justify-between rounded-xl border border-[var(--border-hairline)] p-8 shadow-sm transition-colors"
              >
                <div>
                  <div style={{ backgroundColor: theme.accent }} className="mb-5 h-1 w-10" />
                  <div style={{ color: theme.muted }} className="mb-4 font-mono text-xs">
                    {currentSlide.kicker}
                  </div>
                  <h3 className="font-display text-2xl font-bold leading-tight text-balance">
                    {currentSlide.heading}
                  </h3>
                  <p style={{ color: theme.muted }} className="mt-4 text-sm leading-relaxed">
                    {currentSlide.body}
                  </p>
                </div>
                <div
                  style={{ borderColor: theme.muted + "33", color: theme.muted }}
                  className="flex items-center justify-between border-t pt-4 text-xs"
                >
                  <span>{currentSlide.footerNote || "Rissey IA"}</span>
                  <span className="font-mono tabular-nums">
                    {String(activeIdx + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}
                  </span>
                </div>
              </div>
            ) : null}

            <div className="flex w-full max-w-[380px] items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                disabled={activeIdx === 0}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40"
                aria-label="Previous slide"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => currentSlide && handleExportSlidePng(currentSlide, activeIdx)}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--text-primary)] px-4 py-2 text-xs font-medium text-[var(--bg-canvas)] hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Slide {activeIdx + 1} (PNG)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveIdx((i) => Math.min(slides.length - 1, i + 1))}
                disabled={activeIdx >= slides.length - 1}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40"
                aria-label="Next slide"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "copy" ? (
        <div className="flex flex-col gap-5">
          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={copyTopic}
                onChange={(e) => setCopyTopic(e.target.value)}
                placeholder="What is your post or launch about?"
                className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
              />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs text-[var(--text-primary)]"
              >
                {CONTENT_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.label}>
                    {l.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleGenerateCopy}
                disabled={isLoading}
                className="flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Generate Copy Pack</span>
              </button>
            </div>
          </section>

          {socialPosts.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {socialPosts.map((post, i) => (
                <div
                  key={i}
                  className="flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-semibold text-[var(--text-primary)]">
                      {post.platform}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-[var(--text-muted)]">Best · {post.bestTime}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard
                            .writeText(`${post.caption}\n\n${post.hashtags.join(" ")}`)
                            .catch(() => {});
                          setCopiedIdx(i);
                          onToast(`${post.platform} caption copied.`);
                          setTimeout(() => setCopiedIdx(null), 1600);
                        }}
                        className="flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
                      >
                        {copiedIdx === i ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedIdx === i ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>
                  <p className="text-xs font-medium text-[var(--text-primary)]">{post.hook}</p>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--text-secondary)]">
                    {post.caption}
                  </p>
                  <p className="mt-auto text-xs text-[var(--text-muted)]">{post.hashtags.join("  ")}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-10 text-center text-xs text-[var(--text-muted)]">
              Enter your topic above to generate native captions for TikTok, Instagram, LinkedIn, and X.
            </div>
          )}
        </div>
      ) : null}

      {tab === "prompts" ? (
        <div className="flex flex-col gap-5">
          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <input
                type="text"
                value={promptConcept}
                onChange={(e) => setPromptConcept(e.target.value)}
                placeholder="Describe the visual scene or shot..."
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] sm:col-span-6"
              />
              <select
                value={promptStyle}
                onChange={(e) => setPromptStyle(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)] sm:col-span-2"
              >
                <option>Editorial Photography</option>
                <option>Cinema B-Roll</option>
                <option>Studio Product</option>
                <option>Handheld UGC</option>
              </select>
              <select
                value={promptAspect}
                onChange={(e) => setPromptAspect(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)] sm:col-span-2"
              >
                <option value="9:16">9:16 Vertical</option>
                <option value="16:9">16:9 Wide</option>
                <option value="4:5">4:5 Portrait</option>
                <option value="1:1">1:1 Square</option>
              </select>
              <button
                type="button"
                onClick={handleGeneratePrompts}
                disabled={isLoading}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 sm:col-span-2"
              >
                {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Generate</span>
              </button>
            </div>
          </section>

          {shotPrompts.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {shotPrompts.map((p, i) => (
                <div
                  key={i}
                  className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                      {p.title}
                    </h4>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(p.prompt).catch(() => {});
                        onToast("Visual prompt copied.");
                      }}
                      className="flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {p.lens} · {p.lighting}
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{p.prompt}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-10 text-center text-xs text-[var(--text-muted)]">
              Generate 4 film-ready shot prompts with camera lens, lighting, and framing guidance.
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
