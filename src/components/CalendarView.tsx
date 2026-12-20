import { useMemo, useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Copy, Plus, Trash2, X } from "lucide-react";
import type { ScheduledPost, SocialPlatform } from "../types";
import { uid } from "../lib/storage";

interface CalendarViewProps {
  posts: ScheduledPost[];
  onSavePost: (post: ScheduledPost) => void;
  onDeletePost: (id: string) => void;
  onToast: (message: string) => void;
  draftFromProject?: Partial<ScheduledPost> | null;
  onClearDraft?: () => void;
}

const ALL_PLATFORMS: SocialPlatform[] = [
  "TikTok",
  "Instagram",
  "YouTube",
  "LinkedIn",
  "X",
  "Facebook",
  "Threads",
];

function getMonthGrid(year: number, month: number): Array<{ date: string; day: number; inMonth: boolean }> {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevDays = new Date(year, month, 0).getDate();
  const cells: Array<{ date: string; day: number; inMonth: boolean }> = [];

  for (let i = firstDay - 1; i >= 0; i--) {
    const d = new Date(year, month - 1, prevDays - i);
    cells.push({ date: d.toISOString().slice(0, 10), day: d.getDate(), inMonth: false });
  }
  for (let dNum = 1; dNum <= daysInMonth; dNum++) {
    const d = new Date(year, month, dNum);
    cells.push({ date: d.toISOString().slice(0, 10), day: dNum, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const d = new Date(year, month + 1, cells.length - firstDay - daysInMonth + 1);
    cells.push({ date: d.toISOString().slice(0, 10), day: d.getDate(), inMonth: false });
  }
  return cells;
}

export function CalendarView({
  posts,
  onSavePost,
  onDeletePost,
  onToast,
  draftFromProject,
  onClearDraft,
}: CalendarViewProps) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [viewMode, setViewMode] = useState<"month" | "queue">("month");
  const [editorOpen, setEditorOpen] = useState(Boolean(draftFromProject));

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState(draftFromProject?.title || "");
  const [caption, setCaption] = useState(draftFromProject?.caption || "");
  const [hashtagsText, setHashtagsText] = useState((draftFromProject?.hashtags || []).join(" "));
  const [platforms, setPlatforms] = useState<SocialPlatform[]>(
    draftFromProject?.platforms || ["Instagram", "TikTok"]
  );
  const [scheduledDate, setScheduledDate] = useState(
    draftFromProject?.scheduledDate || new Date().toISOString().slice(0, 10)
  );
  const [scheduledTime, setScheduledTime] = useState(draftFromProject?.scheduledTime || "11:00");
  const [status, setStatus] = useState<ScheduledPost["status"]>(draftFromProject?.status || "scheduled");
  const [format, setFormat] = useState<ScheduledPost["format"]>(draftFromProject?.format || "Video");

  const monthCells = useMemo(() => getMonthGrid(year, month), [year, month]);
  const monthLabel = new Date(year, month, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
  const todayStr = new Date().toISOString().slice(0, 10);

  const openNew = (dateStr?: string) => {
    setEditingId(null);
    setTitle("");
    setCaption("");
    setHashtagsText("");
    setPlatforms(["Instagram", "TikTok"]);
    setScheduledDate(dateStr || todayStr);
    setScheduledTime("11:00");
    setStatus("scheduled");
    setFormat("Video");
    setEditorOpen(true);
  };

  const openEdit = (post: ScheduledPost) => {
    setEditingId(post.id);
    setTitle(post.title);
    setCaption(post.caption);
    setHashtagsText(post.hashtags.join(" "));
    setPlatforms(post.platforms);
    setScheduledDate(post.scheduledDate);
    setScheduledTime(post.scheduledTime);
    setStatus(post.status);
    setFormat(post.format);
    setEditorOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSavePost({
      id: editingId || uid("sch"),
      title: title.trim(),
      caption: caption.trim(),
      hashtags: hashtagsText
        .split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean),
      platforms: platforms.length ? platforms : ["Instagram"],
      scheduledDate,
      scheduledTime,
      status,
      format,
      mediaUrl: draftFromProject?.mediaUrl,
    });
    setEditorOpen(false);
    onClearDraft?.();
    onToast(editingId ? "Scheduled post updated." : "Post added to calendar.");
  };

  const togglePlatform = (p: SocialPlatform) => {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  const handleExportIcs = () => {
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Rissey IA//Content Calendar//EN",
    ];
    posts.forEach((p) => {
      const compactDate = p.scheduledDate.replace(/-/g, "");
      const compactTime = p.scheduledTime.replace(":", "") + "00";
      lines.push(
        "BEGIN:VEVENT",
        `UID:${p.id}@rissey-ia`,
        `DTSTART:${compactDate}T${compactTime}`,
        `DTEND:${compactDate}T${compactTime}`,
        `SUMMARY:${p.title} (${p.platforms.join(", ")})`,
        `DESCRIPTION:${p.caption.replace(/\n/g, " ")}`,
        "END:VEVENT"
      );
    });
    lines.push("END:VCALENDAR");
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "rissey-content-calendar.ics";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    onToast("Calendar exported (.ics).");
  };

  const sortedPosts = [...posts].sort((a, b) =>
    `${a.scheduledDate} ${a.scheduledTime}`.localeCompare(`${b.scheduledDate} ${b.scheduledTime}`)
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Publish & Content Calendar</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Plan multi-platform posts, preserve full drafts, and export your schedule
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => setViewMode("month")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                viewMode === "month"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)]"
              }`}
            >
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode("queue")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                viewMode === "queue"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)]"
              }`}
            >
              Queue ({posts.length})
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportIcs}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <CalendarIcon className="h-3.5 w-3.5" />
            <span>Export .ics</span>
          </button>
          <button
            type="button"
            onClick={() => openNew()}
            className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Post</span>
          </button>
        </div>
      </div>

      {viewMode === "month" ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">{monthLabel}</h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (month === 0) {
                    setMonth(11);
                    setYear((y) => y - 1);
                  } else setMonth((m) => m - 1);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setYear(now.getFullYear());
                  setMonth(now.getMonth());
                }}
                className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  if (month === 11) {
                    setMonth(0);
                    setYear((y) => y + 1);
                  } else setMonth((m) => m + 1);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-[var(--border-hairline)] text-center text-[11px] font-medium text-[var(--text-muted)]">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {monthCells.map((cell, idx) => {
              const dayPosts = posts.filter((p) => p.scheduledDate === cell.date);
              const isToday = cell.date === todayStr;
              return (
                <div
                  key={cell.date + idx}
                  onClick={() => openNew(cell.date)}
                  className={`min-h-[104px] cursor-pointer border-b border-r border-[var(--border-hairline)] p-2 transition-colors hover:bg-[var(--bg-subtle)]/50 ${
                    idx % 7 === 6 ? "border-r-0" : ""
                  } ${cell.inMonth ? "" : "opacity-40"}`}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isToday ? "font-bold text-[var(--accent)]" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {cell.day}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {dayPosts.map((post) => (
                      <button
                        key={post.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(post);
                        }}
                        className="truncate rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-left text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
                      >
                        <span className="mr-1 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          {post.scheduledTime}
                        </span>
                        {post.title}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                <th className="px-4 py-3 font-medium">Post</th>
                <th className="px-4 py-3 font-medium">Platforms</th>
                <th className="px-4 py-3 font-medium">Format</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {sortedPosts.map((post) => (
                <tr key={post.id} className="hover:bg-[var(--bg-subtle)]/40">
                  <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{post.title}</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{post.platforms.join(", ")}</td>
                  <td className="px-4 py-3 text-[var(--text-muted)]">{post.format}</td>
                  <td className="px-4 py-3 font-mono text-[var(--text-secondary)] tabular-nums">
                    {post.scheduledDate} · {post.scheduledTime}
                  </td>
                  <td className="px-4 py-3 capitalize text-[var(--text-secondary)]">{post.status}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard
                            .writeText(`${post.title}\n\n${post.caption}\n\n${post.hashtags.join(" ")}`)
                            .catch(() => {});
                          onToast("Post pack copied.");
                        }}
                        className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        aria-label="Copy post pack"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(post)}
                        className="text-xs font-medium text-[var(--accent)] hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeletePost(post.id);
                          onToast("Post deleted.");
                        }}
                        className="rounded p-1 text-[var(--text-muted)] hover:text-red-400"
                        aria-label="Delete post"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {sortedPosts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[var(--text-muted)]">
                    No scheduled posts yet. Click “New Post” to map out your week.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Editor */}
      {editorOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSubmit}
            className="flex w-full max-w-lg flex-col gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {editingId ? "Edit Scheduled Post" : "Schedule New Post"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditorOpen(false);
                  onClearDraft?.();
                }}
                className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Post title"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />

            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Caption text..."
              className="resize-none rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />

            <input
              type="text"
              value={hashtagsText}
              onChange={(e) => setHashtagsText(e.target.value)}
              placeholder="#hashtags separated by spaces"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />

            <div>
              <div className="mb-1.5 text-xs text-[var(--text-muted)]">Platforms</div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_PLATFORMS.map((p) => {
                  const active = platforms.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => togglePlatform(p)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                <span>Date</span>
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                <span>Time</span>
                <input
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                <span>Status</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ScheduledPost["status"])}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="draft">Draft</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="published">Published</option>
                </select>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
              {editingId ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeletePost(editingId);
                    setEditorOpen(false);
                    onToast("Post removed.");
                  }}
                  className="mr-auto text-xs font-medium text-red-400 hover:underline"
                >
                  Delete
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setEditorOpen(false);
                  onClearDraft?.();
                }}
                className="rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Save Post
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
