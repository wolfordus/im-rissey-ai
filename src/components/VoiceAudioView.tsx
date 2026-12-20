import { useRef, useState } from "react";
import { Download, FileAudio, Languages, Loader2, Mic, Plus, Square, Trash2, Upload } from "lucide-react";
import { CONTENT_LANGUAGES, VOICE_OPTIONS } from "../lib/catalog";
import { base64ToObjectUrl } from "../lib/storage";

interface VoiceAudioViewProps {
  onToast: (message: string) => void;
}

interface DialogueLine {
  id: string;
  speaker: string;
  text: string;
  style: string;
}

function buildSrtFromTranscript(transcript: string): string {
  const sentences = transcript
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  let start = 0;
  const toTime = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},000`;
  };
  return sentences
    .map((line, i) => {
      const dur = Math.max(2, Math.min(6, Math.round(line.split(/\s+/).length / 2.5)));
      const end = start + dur;
      const block = `${i + 1}\n${toTime(start)} --> ${toTime(end)}\n${line}`;
      start = end;
      return block;
    })
    .join("\n\n");
}

export function VoiceAudioView({ onToast }: VoiceAudioViewProps) {
  const [tab, setTab] = useState<"single" | "dialogue" | "transcribe">("single");

  // Single speaker
  const [text, setText] = useState(
    "Here is how to turn one simple idea into a week of clean, high-retention videos — all inside Rissey IA for free."
  );
  const [voice, setVoice] = useState("Kore");
  const [language, setLanguage] = useState("English");
  const [style, setStyle] = useState("Warm, natural, clear creator delivery");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRewriting, setIsRewriting] = useState(false);

  // Dialogue
  const [speakerAVoice, setSpeakerAVoice] = useState("Puck");
  const [speakerBVoice, setSpeakerBVoice] = useState("Kore");
  const [lines, setLines] = useState<DialogueLine[]>([
    {
      id: "dl_1",
      speaker: "Alex",
      text: "So you stopped paying for four editing subscriptions? <breath> How did that work?",
      style: "Curious, bright podcast host",
    },
    {
      id: "dl_2",
      speaker: "Maya",
      text: "Honestly, |yeah| switching to one free studio saved me hours every single week.",
      style: "Relaxed, authentic creator guest",
    },
  ]);
  const [dialogueAudioUrl, setDialogueAudioUrl] = useState<string | null>(null);

  // Transcribe
  const [transcript, setTranscript] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const [error, setError] = useState<string | null>(null);

  const handleGenerateSingle = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const langObj = CONTENT_LANGUAGES.find((l) => l.label === language) || CONTENT_LANGUAGES[0];
      const resp = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice, language: langObj.code, style }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Voice generation failed.");
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(base64ToObjectUrl(data.audioBase64, data.mimeType || "audio/wav"));
      onToast("Voiceover generated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voice generation failed.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleTranslate = async () => {
    if (!text.trim()) return;
    setError(null);
    setIsRewriting(true);
    try {
      const resp = await fetch("/api/ai/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          instruction: "Adapt naturally for spoken social video voiceover",
          language,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Rewrite failed.");
      setText(data.text || text);
      onToast(`Script adapted into ${language}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rewrite failed.");
    } finally {
      setIsRewriting(false);
    }
  };

  const handleGenerateDialogue = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const resp = await fetch("/api/ai/dialogue-tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines, speakerAVoice, speakerBVoice }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Dialogue generation failed.");
      if (dialogueAudioUrl) URL.revokeObjectURL(dialogueAudioUrl);
      setDialogueAudioUrl(base64ToObjectUrl(data.audioBase64, data.mimeType || "audio/wav"));
      onToast("Dual-speaker dialogue ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dialogue generation failed.");
    } finally {
      setIsLoading(false);
    }
  };

  const transcribeBlob = async (blob: Blob, mimeType: string) => {
    setError(null);
    setIsLoading(true);
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const res = typeof reader.result === "string" ? reader.result : "";
          resolve(res.split(",")[1] || "");
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });

      const resp = await fetch("/api/ai/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audioBase64: base64, mimeType }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Transcription failed.");
      setTranscript(data.transcript || "");
      onToast("Audio transcribed cleanly.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcription failed.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        stream.getTracks().forEach((t) => t.stop());
        transcribeBlob(blob, "audio/webm");
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecording(true);
    } catch {
      setError("Microphone access denied or unavailable in this browser.");
    }
  };

  const handleDownloadSrt = () => {
    if (!transcript.trim()) return;
    const srt = buildSrtFromTranscript(transcript);
    const blob = new Blob([srt], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "rissey-captions.srt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    onToast("SRT captions downloaded.");
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Voice & Audio Lab</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Multilingual narration, two-speaker UGC podcasts, and instant SRT transcription
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
          {(
            [
              ["single", "Narration"],
              ["dialogue", "Dual Speaker"],
              ["transcribe", "Transcribe"],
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

      {tab === "single" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:col-span-8">
            <div className="mb-3 flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--text-primary)]">Script to speak</label>
              <button
                type="button"
                onClick={handleTranslate}
                disabled={isRewriting}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                {isRewriting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Languages className="h-3 w-3" />}
                <span>Adapt to {language}</span>
              </button>
            </div>
            <textarea
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full resize-y rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-sm leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                <span>Voice</span>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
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
                <span>Language</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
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
                <span>Delivery style</span>
                <input
                  type="text"
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                />
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {text.length} / 2200 chars · 24kHz WAV
              </span>
              <button
                type="button"
                onClick={handleGenerateSingle}
                disabled={isLoading}
                className="flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />}
                <span>{isLoading ? "Generating..." : "Generate Voiceover"}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 lg:col-span-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Output Player</h3>
            {audioUrl ? (
              <div className="flex flex-col gap-3">
                <audio controls src={audioUrl} className="w-full" />
                <a
                  href={audioUrl}
                  download={`rissey-${voice.toLowerCase()}.wav`}
                  className="flex items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download WAV</span>
                </a>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border-hairline)] p-6 text-center">
                <FileAudio className="h-6 w-6 text-[var(--text-muted)]" />
                <p className="text-xs text-[var(--text-muted)]">
                  Your generated studio WAV file will appear here ready to play or download.
                </p>
              </div>
            )}
            <div className="mt-auto border-t border-[var(--border-hairline)] pt-3">
              <div className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">Available Voices</div>
              <div className="flex flex-col gap-1.5">
                {VOICE_OPTIONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVoice(v.id)}
                    className={`flex items-center justify-between rounded-md px-2 py-1 text-left text-xs transition-colors ${
                      voice === v.id
                        ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                        : "text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span>{v.name}</span>
                    <span className="text-[11px] opacity-80">{v.tone.split(",")[0]}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "dialogue" ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-muted)]">
              Supports natural cues like <code className="font-mono">|yeah|</code>, <code className="font-mono">&lt;breath&gt;</code>, and <code className="font-mono">&lt;laugh&gt;</code>.
            </p>
            <div className="flex items-center gap-3">
              <select
                value={speakerAVoice}
                onChange={(e) => setSpeakerAVoice(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    Speaker A: {v.name}
                  </option>
                ))}
              </select>
              <select
                value={speakerBVoice}
                onChange={(e) => setSpeakerBVoice(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    Speaker B: {v.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {lines.map((line, i) => (
              <div
                key={line.id}
                className="flex flex-col gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 sm:flex-row sm:items-center"
              >
                <input
                  type="text"
                  value={line.speaker}
                  onChange={(e) =>
                    setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, speaker: e.target.value } : l)))
                  }
                  className="w-28 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={line.text}
                  onChange={(e) =>
                    setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, text: e.target.value } : l)))
                  }
                  className="flex-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                {lines.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((l) => l.id !== line.id))}
                    className="rounded p-1.5 text-[var(--text-muted)] hover:text-red-400"
                    aria-label={`Delete line ${i + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    id: `dl_${Date.now()}`,
                    speaker: prev.length % 2 === 0 ? "Alex" : "Maya",
                    text: "",
                    style: "Conversational podcast tone",
                  },
                ])
              }
              className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Turn</span>
            </button>

            <button
              type="button"
              onClick={handleGenerateDialogue}
              disabled={isLoading}
              className="flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />}
              <span>Generate Dialogue WAV</span>
            </button>
          </div>

          {dialogueAudioUrl ? (
            <div className="mt-5 flex flex-col gap-2 border-t border-[var(--border-hairline)] pt-4 sm:flex-row sm:items-center">
              <audio controls src={dialogueAudioUrl} className="flex-1" />
              <a
                href={dialogueAudioUrl}
                download="rissey-dialogue.wav"
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download WAV</span>
              </a>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "transcribe" ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleToggleRecording}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium text-white transition-colors ${
                isRecording ? "bg-red-500 hover:bg-red-600" : "bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
              }`}
            >
              {isRecording ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{isRecording ? "Stop Recording" : "Record Voice"}</span>
            </button>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Audio File</span>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) transcribeBlob(file, file.type || "audio/wav");
                }}
              />
            </label>

            {isLoading ? (
              <span className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Transcribing...
              </span>
            ) : null}
          </div>

          <textarea
            rows={8}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Record from your mic or upload an audio clip to generate clean text and SRT captions..."
            className="w-full resize-y rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-sm leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={handleDownloadSrt}
              disabled={!transcript.trim()}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download SRT Captions</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
