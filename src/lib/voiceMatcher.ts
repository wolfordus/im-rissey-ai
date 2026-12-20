export interface VoiceSampleProfile {
  fileName: string;
  estimatedPitchHz: number;
  brightness: "warm" | "balanced" | "bright";
  energy: "calm" | "steady" | "punchy";
  matchedVoice: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  stylePrompt: string;
  playbackRate: number;
  summary: string;
}

/**
 * Analyzes an uploaded PC voice recording (MP3 / WAV / M4A / WebM) using Web Audio
 * to estimate fundamental pitch (via autocorrelation), brightness, and energy,
 * then maps it to the closest neural TTS voice & speaking style so newly generated
 * narration scripts are spoken using a matching voice profile.
 */
export async function analyzeVoiceSample(file: File): Promise<VoiceSampleProfile> {
  const fallback: VoiceSampleProfile = {
    fileName: file.name,
    estimatedPitchHz: 155,
    brightness: "balanced",
    energy: "steady",
    matchedVoice: "Kore",
    stylePrompt: "Natural, warm, conversational creator voice",
    playbackRate: 1,
    summary: "Matched balanced creator voice",
  };

  try {
    const arr = await file.arrayBuffer();
    const ctx = new AudioContext();
    const decoded = await ctx.decodeAudioData(arr);
    const channel = decoded.getChannelData(0);
    const sampleRate = decoded.sampleRate;
    await ctx.close().catch(() => {});

    // Grab up to 4 seconds from the middle (most likely active speech)
    const maxSamples = Math.min(channel.length, sampleRate * 4);
    const startOffset = Math.max(0, Math.floor((channel.length - maxSamples) / 2));

    // RMS energy
    let sumSq = 0;
    let zeroCrossings = 0;
    for (let i = startOffset + 1; i < startOffset + maxSamples; i++) {
      const v = channel[i];
      sumSq += v * v;
      if ((v >= 0 && channel[i - 1] < 0) || (v < 0 && channel[i - 1] >= 0)) {
        zeroCrossings++;
      }
    }
    const rms = Math.sqrt(sumSq / maxSamples);
    const zcr = zeroCrossings / (maxSamples / sampleRate);

    // Autocorrelation pitch estimation over voiced windows (80 Hz - 320 Hz)
    const winSize = Math.min(2048, maxSamples);
    const minLag = Math.floor(sampleRate / 320);
    const maxLag = Math.floor(sampleRate / 80);
    const pitchEstimates: number[] = [];

    const numWindows = Math.min(10, Math.floor(maxSamples / winSize));
    for (let w = 0; w < numWindows; w++) {
      const off = startOffset + w * winSize;
      let winEnergy = 0;
      for (let i = 0; i < winSize; i++) {
        winEnergy += channel[off + i] * channel[off + i];
      }
      if (Math.sqrt(winEnergy / winSize) < 0.015) continue;

      let bestLag = 0;
      let bestCorr = 0;
      for (let lag = minLag; lag <= maxLag && lag < winSize; lag++) {
        let corr = 0;
        for (let i = 0; i < winSize - lag; i += 2) {
          corr += channel[off + i] * channel[off + i + lag];
        }
        if (corr > bestCorr) {
          bestCorr = corr;
          bestLag = lag;
        }
      }
      if (bestLag > 0) {
        pitchEstimates.push(sampleRate / bestLag);
      }
    }

    pitchEstimates.sort((a, b) => a - b);
    const medianPitch =
      pitchEstimates.length > 0
        ? Math.round(pitchEstimates[Math.floor(pitchEstimates.length / 2)])
        : 155;

    const brightness: VoiceSampleProfile["brightness"] =
      zcr > 2100 ? "bright" : zcr < 1200 ? "warm" : "balanced";

    const energy: VoiceSampleProfile["energy"] =
      rms > 0.12 ? "punchy" : rms < 0.055 ? "calm" : "steady";

    // Select closest neural voice based on acoustic pitch + warmth + energy
    let matchedVoice: VoiceSampleProfile["matchedVoice"] = "Kore";
    let basePitchTarget = 175;
    if (medianPitch < 125) {
      matchedVoice = energy === "punchy" ? "Fenrir" : "Charon";
      basePitchTarget = 112;
    } else if (medianPitch < 160) {
      matchedVoice = energy === "punchy" ? "Puck" : "Charon";
      basePitchTarget = 142;
    } else if (medianPitch < 205) {
      matchedVoice = brightness === "bright" ? "Puck" : "Kore";
      basePitchTarget = 182;
    } else {
      matchedVoice = energy === "punchy" ? "Zephyr" : "Kore";
      basePitchTarget = 225;
    }

    // Gentle pitch-tracking playback adjustment (kept natural within ±8%)
    const rawRate = medianPitch / basePitchTarget;
    const playbackRate = Number(Math.max(0.93, Math.min(1.08, rawRate)).toFixed(2));

    const stylePrompt = `${brightness === "warm" ? "Warm, rich" : brightness === "bright" ? "Crisp, clear" : "Balanced, natural"} ${
      energy === "punchy" ? "high-energy YouTube Shorts" : energy === "calm" ? "calm documentary" : "steady conversational"
    } narrator matching a ${medianPitch} Hz vocal tone`;

    return {
      fileName: file.name,
      estimatedPitchHz: medianPitch,
      brightness,
      energy,
      matchedVoice,
      stylePrompt,
      playbackRate,
      summary: `~${medianPitch} Hz · ${brightness} · ${energy} → ${matchedVoice}`,
    };
  } catch {
    return fallback;
  }
}
