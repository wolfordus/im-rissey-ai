import { useState } from "react";
import { CalendarPlus, Search, Trash2 } from "lucide-react";
import type { StudioProject } from "../types";

interface ProjectsViewProps {
  projects: StudioProject[];
  onOpenProject: (project: StudioProject) => void;
  onScheduleProject: (project: StudioProject) => void;
  onDeleteProject: (id: string) => void;
}

export function ProjectsView({
  projects,
  onOpenProject,
  onScheduleProject,
  onDeleteProject,
}: ProjectsViewProps) {
  const [query, setQuery] = useState("");
  const [filterType, setFilterType] = useState<"all" | StudioProject["type"]>("all");

  const filtered = projects.filter((p) => {
    const matchType = filterType === "all" || p.type === filterType;
    const q = query.trim().toLowerCase();
    const matchQuery =
      !q || p.title.toLowerCase().includes(q) || p.platform.toLowerCase().includes(q) || p.caption.toLowerCase().includes(q);
    return matchType && matchQuery;
  });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Projects Library</h2>
          <p className="text-xs text-[var(--text-muted)]">
            {projects.length} saved drafts stored locally · Zero cloud limits
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects..."
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
            {(["all", "video", "ugc", "carousel"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                  filterType === t
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-12 text-center text-xs text-[var(--text-muted)]">
          No projects match your filter yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Platform</th>
                <th className="px-4 py-3 font-medium">Format</th>
                <th className="px-4 py-3 font-medium">Updated</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filtered.map((project) => (
                <tr key={project.id} className="hover:bg-[var(--bg-subtle)]/40">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onOpenProject(project)}
                      className="font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
                    >
                      {project.title}
                    </button>
                  </td>
                  <td className="px-4 py-3 capitalize text-[var(--text-secondary)]">{project.type}</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{project.platform}</td>
                  <td className="px-4 py-3 font-mono text-[var(--text-muted)] tabular-nums">
                    {project.aspectRatio}
                  </td>
                  <td className="px-4 py-3 font-mono text-[var(--text-muted)] tabular-nums">
                    {project.updatedAt}
                  </td>
                  <td className="px-4 py-3 capitalize text-[var(--text-secondary)]">{project.status}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onScheduleProject(project)}
                        className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--accent)]"
                        aria-label={`Schedule ${project.title}`}
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProject(project.id)}
                        className="rounded p-1 text-[var(--text-muted)] hover:text-red-400"
                        aria-label={`Delete ${project.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
