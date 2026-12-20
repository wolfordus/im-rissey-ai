import type { ScheduledPost, SocialPlatform, StudioProject } from "../types";

interface AnalyticsViewProps {
  projects: StudioProject[];
  posts: ScheduledPost[];
}

export function AnalyticsView({ projects, posts }: AnalyticsViewProps) {
  const scheduledCount = posts.filter((p) => p.status === "scheduled").length;
  const publishedCount = posts.filter((p) => p.status === "published").length;
  const draftCount = posts.filter((p) => p.status === "draft").length + projects.filter((p) => p.status === "draft").length;

  const platformCounts: Record<string, number> = {};
  posts.forEach((p) => {
    p.platforms.forEach((pl: SocialPlatform) => {
      platformCounts[pl] = (platformCounts[pl] || 0) + 1;
    });
  });
  const sortedPlatforms = Object.entries(platformCounts).sort((a, b) => b[1] - a[1]);
  const maxPlatformVal = Math.max(1, ...sortedPlatforms.map(([, v]) => v));

  const formatCounts: Record<string, number> = {
    video: projects.filter((p) => p.type === "video").length,
    ugc: projects.filter((p) => p.type === "ugc").length,
    carousel: projects.filter((p) => p.type === "carousel").length,
    voice: projects.filter((p) => p.type === "voice").length,
  };
  const totalProjects = Math.max(1, projects.length);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Workspace Overview</h2>
        <p className="text-xs text-[var(--text-muted)]">
          Live breakdown calculated directly from your saved projects and content calendar
        </p>
      </div>

      {/* Real grounded counters */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Saved Projects", value: projects.length, detail: "Video, UGC & carousels" },
          { label: "Scheduled Posts", value: scheduledCount, detail: "Queued on calendar" },
          { label: "Published", value: publishedCount, detail: "Marked live" },
          { label: "Open Drafts", value: draftCount, detail: "Ready to finish" },
        ].map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
          >
            <div className="text-xs text-[var(--text-muted)]">{metric.label}</div>
            <div className="mt-2 font-display text-3xl font-bold text-[var(--text-primary)] tabular-nums">
              {metric.value}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-muted)]">{metric.detail}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Platform distribution */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h3 className="mb-4 text-sm font-semibold text-[var(--text-primary)]">Distribution by Platform</h3>
          {sortedPlatforms.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Schedule posts to see platform allocation.</p>
          ) : (
            <div className="flex flex-col gap-3.5">
              {sortedPlatforms.map(([platform, count]) => (
                <div key={platform} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-primary)]">{platform}</span>
                    <span className="font-mono text-[var(--text-muted)] tabular-nums">
                      {count} {count === 1 ? "post" : "posts"}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${Math.round((count / maxPlatformVal) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Format mix */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h3 className="mb-4 text-sm font-semibold text-[var(--text-primary)]">Library Mix by Format</h3>
          <div className="flex flex-col divide-y divide-[var(--border-hairline)]">
            {[
              { label: "AI Video Storyboards", count: formatCounts.video },
              { label: "UGC Avatar Videos", count: formatCounts.ugc },
              { label: "Social Carousel Decks", count: formatCounts.carousel },
              { label: "Voice & Audio Tracks", count: formatCounts.voice },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between py-3 text-xs first:pt-0 last:pb-0">
                <span className="text-[var(--text-secondary)]">{row.label}</span>
                <div className="flex items-center gap-4">
                  <span className="font-mono text-[var(--text-muted)] tabular-nums">
                    {Math.round((row.count / totalProjects) * 100)}%
                  </span>
                  <span className="w-6 text-right font-mono font-medium text-[var(--text-primary)] tabular-nums">
                    {row.count}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
