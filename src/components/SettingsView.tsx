import { Moon, RotateCcw, Sun } from "lucide-react";
import type { SocialPlatform, WorkspacePreferences } from "../types";
import { CONTENT_LANGUAGES, VOICE_OPTIONS } from "../lib/catalog";

interface SettingsViewProps {
  prefs: WorkspacePreferences;
  onUpdatePrefs: (patch: Partial<WorkspacePreferences>) => void;
  onResetWorkspace: () => void;
}

export function SettingsView({ prefs, onUpdatePrefs, onResetWorkspace }: SettingsViewProps) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Workspace Settings</h2>
        <p className="text-xs text-[var(--text-muted)]">
          Customize your free Rissey IA studio defaults, theme, and creator handle
        </p>
      </div>

      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <h3 className="mb-4 text-sm font-semibold text-[var(--text-primary)]">Appearance</h3>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-[var(--text-primary)]">Interface Theme</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Switch between Obsidian Dark studio and clean Daylight mode
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => onUpdatePrefs({ theme: "dark" })}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                prefs.theme === "dark"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)]"
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Dark</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdatePrefs({ theme: "light" })}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                prefs.theme === "light"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)]"
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Light</span>
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <h3 className="mb-4 text-sm font-semibold text-[var(--text-primary)]">Studio Defaults</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            <span>Brand handle</span>
            <input
              type="text"
              value={prefs.brandHandle}
              onChange={(e) => onUpdatePrefs({ brandHandle: e.target.value })}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            <span>Default platform</span>
            <select
              value={prefs.defaultPlatform}
              onChange={(e) => onUpdatePrefs({ defaultPlatform: e.target.value as SocialPlatform })}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              {["TikTok", "Instagram", "YouTube", "LinkedIn", "X", "Facebook", "Threads"].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            <span>Default script language</span>
            <select
              value={prefs.defaultContentLanguage}
              onChange={(e) => onUpdatePrefs({ defaultContentLanguage: e.target.value })}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              {CONTENT_LANGUAGES.map((l) => (
                <option key={l.code} value={l.label}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            <span>Default voice</span>
            <select
              value={prefs.defaultVoice}
              onChange={(e) => onUpdatePrefs({ defaultVoice: e.target.value })}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} — {v.tone}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[var(--text-primary)]">Reset Demo Workspace</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Restore starter sample projects and schedule in browser storage
            </div>
          </div>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:border-red-400 hover:text-red-400"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Data</span>
          </button>
        </div>
      </section>
    </div>
  );
}
