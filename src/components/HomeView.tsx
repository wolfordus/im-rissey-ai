import { useState } from "react";
import { ArrowRight, Calendar, Film, Layers, Mic, UserRound } from "lucide-react";
import type { AppRoute, ScheduledPost, StudioProject } from "../types";
import { AVATAR_CLAIRE, AVATAR_MARCUS, SCENE_PRODUCT, SCENE_WORKSPACE } from "../lib/catalog";

interface HomeViewProps {
  projects: StudioProject[];
  posts: ScheduledPost[];
  onNavigate: (route: AppRoute) => void;
  onStartPrompt: (prompt: string) => void;
  onOpenProject: (project: StudioProject) => void;
}

export function HomeView({
  projects,
  posts,
  onNavigate,
  onStartPrompt,
  onOpenProject,
}: HomeViewProps) {
  const [quickPrompt, setQuickPrompt] = useState("");

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim()) {
      onNavigate("video");
      return;
    }
    onStartPrompt(quickPrompt.trim());
  };

  const upcoming = [...posts]
    .filter((p) => p.status !== "published")
    .sort((a, b) => `${a.scheduledDate} ${a.scheduledTime}`.localeCompare(`${b.scheduledDate} ${b.scheduledTime}`))
    .slice(0, 4);

  return (
    <div className="flex flex-col gap-8">
      {/* Focused Hero Creation Bar */}
      <section className="grid grid-cols-1 items-stretch gap-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 lg:grid-cols-12 lg:p-8">
        <div className="flex flex-col justify-center gap-5 lg:col-span-7">
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[var(--accent)]">
              Rissey IA · Free Creator Studio
            </p>
            <h1 className="font-display text-3xl font-bold leading-[1.12] tracking-tight text-[var(--text-primary)] text-balance sm:text-4xl">
              From raw idea to published social video, all in one free studio.
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
              Generate multi-scene scripts, UGC avatar presentations, multilingual voiceovers, PNG carousels, and scheduled calendar posts with zero watermarks or paywalls.
            </p>
          </div>

          <form onSubmit={handleLaunch} className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder="What video or post do you want to make today?"
              className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="submit"
              className="flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              <span>Create Video</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
            <span>Idea & Script to Video</span>
            <span aria-hidden="true">·</span>
            <span>UGC Avatars</span>
            <span aria-hidden="true">·</span>
            <span>Neural Voiceovers</span>
            <span aria-hidden="true">·</span>
            <span>Multi-Platform Calendar</span>
          </div>
        </div>

        {/* Visual Editorial Collage */}
        <div className="grid grid-cols-2 gap-3 lg:col-span-5">
          <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            <img
              src={SCENE_PRODUCT}
              alt="Minimal skincare commercial frame"
              referrerPolicy="no-referrer"
              className="h-full max-h-[160px] w-full object-cover lg:max-h-none"
            />
          </div>
          <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            <img
              src={AVATAR_CLAIRE}
              alt="Studio UGC presenter"
              referrerPolicy="no-referrer"
              className="h-full max-h-[160px] w-full object-cover lg:max-h-none"
            />
          </div>
          <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            <img
              src={AVATAR_MARCUS}
              alt="Founder video presenter"
              referrerPolicy="no-referrer"
              className="h-full max-h-[160px] w-full object-cover lg:max-h-none"
            />
          </div>
          <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            <img
              src={SCENE_WORKSPACE}
              alt="Creator desk camera setup"
              referrerPolicy="no-referrer"
              className="h-full max-h-[160px] w-full object-cover lg:max-h-none"
            />
          </div>
        </div>
      </section>

      {/* Core Studios Quick Launch */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Create</h2>
          <button
            type="button"
            onClick={() => onNavigate("templates")}
            className="text-xs font-medium text-[var(--accent)] hover:underline"
          >
            Browse templates
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              route: "video" as AppRoute,
              icon: Film,
              title: "AI Video Studio",
              desc: "Idea or script to animated scenes, captions & WebM export.",
            },
            {
              route: "avatars" as AppRoute,
              icon: UserRound,
              title: "UGC Avatar Studio",
              desc: "Talking presenter videos with hooks & neural narration.",
            },
            {
              route: "voice" as AppRoute,
              icon: Mic,
              title: "Voice & Audio Lab",
              desc: "Multilingual TTS, dual-speaker podcasts & SRT transcription.",
            },
            {
              route: "carousel" as AppRoute,
              icon: Layers,
              title: "Carousels & Copy",
              desc: "4:5 PNG slide decks, captions & cinematic shot prompts.",
            },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.route}
                type="button"
                onClick={() => onNavigate(tool.route)}
                className="flex flex-col items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-left transition-colors hover:border-[var(--accent)]"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    {tool.title}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{tool.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Projects + Upcoming Schedule */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Recent Projects</h2>
            <button
              type="button"
              onClick={() => onNavigate("projects")}
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              View all ({projects.length})
            </button>
          </div>
          <div className="flex flex-col divide-y divide-[var(--border-hairline)]">
            {projects.slice(0, 4).map((proj) => (
              <button
                key={proj.id}
                type="button"
                onClick={() => onOpenProject(proj)}
                className="flex items-center justify-between gap-4 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)]/40 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                    {proj.title}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--text-muted)] capitalize tabular-nums">
                    {proj.type} · {proj.platform} · {proj.aspectRatio} · {proj.updatedAt}
                  </div>
                </div>
                <span className="shrink-0 text-xs capitalize text-[var(--text-secondary)]">
                  {proj.status}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Upcoming Schedule</h2>
            <button
              type="button"
              onClick={() => onNavigate("calendar")}
              className="flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Calendar</span>
            </button>
          </div>
          <div className="flex flex-col divide-y divide-[var(--border-hairline)]">
            {upcoming.map((post) => (
              <div key={post.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                    {post.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {post.platforms.join(", ")}
                  </div>
                </div>
                <div className="shrink-0 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                  {post.scheduledDate.slice(5)} · {post.scheduledTime}
                </div>
              </div>
            ))}
            {upcoming.length === 0 ? (
              <p className="py-4 text-xs text-[var(--text-muted)]">
                No upcoming posts scheduled yet.
              </p>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
