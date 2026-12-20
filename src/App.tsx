import { useEffect, useState } from "react";
import {
  BarChart3,
  Calendar,
  Film,
  FolderOpen,
  Home,
  Layers,
  LayoutTemplate,
  Menu,
  Mic,
  Moon,
  Plus,
  Settings,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import type {
  AppRoute,
  CreativeTemplate,
  ScheduledPost,
  StudioProject,
  WorkspacePreferences,
} from "./types";
import { SEED_PROJECTS, SEED_SCHEDULE } from "./lib/catalog";
import {
  DEFAULT_PREFS,
  loadPreferences,
  loadProjects,
  loadScheduledPosts,
  savePreferences,
  saveProjects,
  saveScheduledPosts,
} from "./lib/storage";
import { HomeView } from "./components/HomeView";
import { VideoStudioView } from "./components/VideoStudioView";
import { AvatarStudioView } from "./components/AvatarStudioView";
import { VoiceAudioView } from "./components/VoiceAudioView";
import { CarouselStudioView } from "./components/CarouselStudioView";
import { TemplatesView } from "./components/TemplatesView";
import { CalendarView } from "./components/CalendarView";
import { ProjectsView } from "./components/ProjectsView";
import { AnalyticsView } from "./components/AnalyticsView";
import { SettingsView } from "./components/SettingsView";

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ route: AppRoute; label: string; icon: typeof Home }>;
}> = [
  {
    label: "Workspace",
    items: [
      { route: "home", label: "Home", icon: Home },
      { route: "projects", label: "Projects", icon: FolderOpen },
      { route: "calendar", label: "Calendar", icon: Calendar },
      { route: "analytics", label: "Overview", icon: BarChart3 },
    ],
  },
  {
    label: "Create",
    items: [
      { route: "video", label: "Video Studio", icon: Film },
      { route: "avatars", label: "UGC Avatars", icon: UserRound },
      { route: "voice", label: "Voice & Audio", icon: Mic },
      { route: "carousel", label: "Carousels & Copy", icon: Layers },
      { route: "templates", label: "Templates", icon: LayoutTemplate },
    ],
  },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  home: "Home",
  video: "Video Studio",
  avatars: "UGC Avatars",
  voice: "Voice & Audio",
  carousel: "Carousels & Copy",
  templates: "Templates",
  calendar: "Content Calendar",
  projects: "Projects",
  analytics: "Overview",
  settings: "Settings",
};

export default function App() {
  const [route, setRoute] = useState<AppRoute>("home");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [prefs, setPrefs] = useState<WorkspacePreferences>(() => loadPreferences());
  const [projects, setProjects] = useState<StudioProject[]>(() => loadProjects(SEED_PROJECTS));
  const [posts, setPosts] = useState<ScheduledPost[]>(() => loadScheduledPosts(SEED_SCHEDULE));

  const [activeVideoProject, setActiveVideoProject] = useState<StudioProject | null>(null);
  const [videoPromptSeed, setVideoPromptSeed] = useState<string>("");
  const [calendarDraft, setCalendarDraft] = useState<Partial<ScheduledPost> | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    savePreferences(prefs);
  }, [prefs]);

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveScheduledPosts(posts);
  }, [posts]);

  const showToast = (message: string) => {
    setToast(message);
    window.clearTimeout((showToast as unknown as { t?: number }).t);
    (showToast as unknown as { t?: number }).t = window.setTimeout(() => setToast(null), 3200);
  };

  const handleNavigate = (next: AppRoute) => {
    setRoute(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSaveProject = (project: StudioProject) => {
    setProjects((prev) => {
      const idx = prev.findIndex((p) => p.id === project.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = project;
        return next;
      }
      return [project, ...prev];
    });
  };

  const handleDeleteProject = (id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    showToast("Project deleted.");
  };

  const handleOpenProject = (project: StudioProject) => {
    if (project.type === "carousel") {
      handleNavigate("carousel");
      return;
    }
    setActiveVideoProject(project);
    setVideoPromptSeed("");
    handleNavigate("video");
  };

  const handleScheduleProject = (project: StudioProject) => {
    const nextDay = new Date();
    nextDay.setDate(nextDay.getDate() + 1);
    setCalendarDraft({
      projectId: project.id,
      title: project.title,
      caption: project.caption,
      hashtags: project.hashtags,
      platforms: [project.platform],
      scheduledDate: nextDay.toISOString().slice(0, 10),
      scheduledTime: "11:00",
      status: "scheduled",
      format: project.type === "ugc" ? "UGC Avatar" : project.type === "carousel" ? "Carousel" : "Video",
      mediaUrl: project.scenes[0]?.mediaUrl,
    });
    handleNavigate("calendar");
  };

  const handleUseTemplate = (tpl: CreativeTemplate) => {
    setActiveVideoProject(null);
    setVideoPromptSeed(tpl.promptSeed);
    handleNavigate("video");
    showToast(`Loaded "${tpl.title}" into Video Studio.`);
  };

  const handleSavePost = (post: ScheduledPost) => {
    setPosts((prev) => {
      const idx = prev.findIndex((p) => p.id === post.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = post;
        return next;
      }
      return [post, ...prev];
    });
  };

  const handleDeletePost = (id: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleStartPrompt = (prompt: string) => {
    setActiveVideoProject(null);
    setVideoPromptSeed(prompt);
    handleNavigate("video");
  };

  const handleResetWorkspace = () => {
    setProjects(SEED_PROJECTS);
    setPosts(SEED_SCHEDULE);
    setPrefs(DEFAULT_PREFS);
    showToast("Sample workspace restored.");
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand mark */}
      <div className="flex h-16 items-center justify-between border-b border-[var(--border-hairline)] px-5">
        <button
          type="button"
          onClick={() => handleNavigate("home")}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M5 19V5l7 7 7-7v14" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="font-display text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
            Rissey IA
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-[var(--text-muted)] lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Nav links */}
      <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="flex flex-col gap-1">
            <div className="px-3 pb-1 text-[11px] font-medium text-[var(--text-muted)]">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = route === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleNavigate(item.route)}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom utilities */}
      <div className="border-t border-[var(--border-hairline)] p-3">
        <button
          type="button"
          onClick={() => handleNavigate("settings")}
          className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
            route === "settings"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          }`}
        >
          <Settings className="h-4 w-4 shrink-0" />
          <span>Settings</span>
        </button>

        <div className="mt-2 flex items-center justify-between px-3 py-1.5">
          <span className="text-[11px] text-[var(--text-muted)]">Free plan · Unlimited</span>
          <button
            type="button"
            onClick={() => setPrefs((p) => ({ ...p, theme: p.theme === "dark" ? "light" : "dark" }))}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label={prefs.theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {prefs.theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[240px] shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 h-full w-[260px] border-r border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean single-row top bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 px-4 backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate text-sm font-medium text-[var(--text-primary)]">
              <span className="text-[var(--text-muted)]">Rissey IA / </span>
              <span>{ROUTE_TITLES[route]}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveVideoProject(null);
              setVideoPromptSeed("");
              handleNavigate("video");
            }}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Video</span>
          </button>
        </header>

        {/* Active View Viewport */}
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {route === "home" ? (
            <HomeView
              projects={projects}
              posts={posts}
              onNavigate={handleNavigate}
              onStartPrompt={handleStartPrompt}
              onOpenProject={handleOpenProject}
            />
          ) : null}

          {route === "video" ? (
            <VideoStudioView
              initialProject={activeVideoProject}
              initialPromptSeed={videoPromptSeed}
              initialPlatform={prefs.defaultPlatform}
              initialLanguage={prefs.defaultContentLanguage}
              initialVoice={prefs.defaultVoice}
              onSaveProject={handleSaveProject}
              onScheduleProject={handleScheduleProject}
              onToast={showToast}
            />
          ) : null}

          {route === "avatars" ? (
            <AvatarStudioView
              onSaveProject={handleSaveProject}
              onScheduleProject={handleScheduleProject}
              onToast={showToast}
            />
          ) : null}

          {route === "voice" ? <VoiceAudioView onToast={showToast} /> : null}

          {route === "carousel" ? (
            <CarouselStudioView onSaveProject={handleSaveProject} onToast={showToast} />
          ) : null}

          {route === "templates" ? <TemplatesView onUseTemplate={handleUseTemplate} /> : null}

          {route === "calendar" ? (
            <CalendarView
              posts={posts}
              onSavePost={handleSavePost}
              onDeletePost={handleDeletePost}
              onToast={showToast}
              draftFromProject={calendarDraft}
              onClearDraft={() => setCalendarDraft(null)}
            />
          ) : null}

          {route === "projects" ? (
            <ProjectsView
              projects={projects}
              onOpenProject={handleOpenProject}
              onScheduleProject={handleScheduleProject}
              onDeleteProject={handleDeleteProject}
            />
          ) : null}

          {route === "analytics" ? <AnalyticsView projects={projects} posts={posts} /> : null}

          {route === "settings" ? (
            <SettingsView
              prefs={prefs}
              onUpdatePrefs={(patch) => setPrefs((prev) => ({ ...prev, ...patch }))}
              onResetWorkspace={handleResetWorkspace}
            />
          ) : null}
        </main>
      </div>

      {/* Transient Toast */}
      {toast ? (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] shadow-lg"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
