import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { CreativeTemplate } from "../types";
import { TEMPLATES } from "../lib/catalog";

interface TemplatesViewProps {
  onUseTemplate: (template: CreativeTemplate) => void;
}

const CATEGORIES = ["All", "UGC Ads", "Reels & TikTok", "Product Launch", "Education", "Storytelling"] as const;

export function TemplatesView({ onUseTemplate }: TemplatesViewProps) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const filtered = category === "All" ? TEMPLATES : TEMPLATES.filter((t) => t.category === category);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Templates & Prompt Library</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Ready-to-use short-form structures mapped to TikTok, Reels, Shorts, and LinkedIn
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                category === cat
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {filtered.map((tpl) => (
          <div
            key={tpl.id}
            className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-colors hover:border-[var(--border-strong)]"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-subtle)]">
              <img
                src={tpl.thumbnailUrl}
                alt={tpl.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </div>

            <div className="flex flex-1 flex-col gap-2 p-4">
              <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {tpl.category} · {tpl.aspectRatio} · {tpl.durationSec}s
              </div>
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                {tpl.title}
              </h3>
              <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                “{tpl.hookPreview}”
              </p>

              <button
                type="button"
                onClick={() => onUseTemplate(tpl)}
                className="mt-auto flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 text-xs font-medium text-[var(--accent)] transition-colors hover:opacity-80"
              >
                <span>Open in Studio</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
