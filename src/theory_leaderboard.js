/**
 * Client for the Stacking Benchmark Google Sheets leaderboard (Apps Script
 * Web App backend). Supports reading Set of 5 and Set of 10 rankings and
 * submitting verified benchmark runs alongside their SHA-256 replay digest.
 */

import {
  buildTheoryLogFileText,
  buildTheoryLogFilename,
  formatFlagsSummary,
  triggerTextFileDownload,
} from "./theory_log_manager.js";

// Paste your deployed Google Apps Script Web App URL here (from
// docs/leaderboard_apps_script.gs -> Deploy -> Web app).
export const LEADERBOARD_WEB_APP_URL =
  "https://script.google.com/macros/s/AKfycbw85z4UC_ql1ExY9mxcb_YEKIFmjUhLlqCTInQZrnSewnQ1uoU_jyKQTj81dSu_M3vL/exec";

export const OFFICIAL_BENCHMARK_SETTINGS = Object.freeze({
  startingLevel: 18,
  inputFrameTimeline: "X.....", // 10 Hz
  timerDurationMs: 5000, // 5s Timed (Next Box hidden, 200ms preview)
});

// Tier 1: Explicit profanity, slurs, and hate terms matched across squeezed
// (separator-stripped, leetspeak-normalized) text to catch evasion like "f.u.c.k"
// or "sh1t".
const SUBSTRING_BLOCKED_PATTERNS = [
  /fuck|fuk|fck|fvck|fack/,
  /shit|shyt/,
  /bitch|biatch/,
  /cunt/,
  /whore|h0re/,
  /slut/,
  /nigg(?:er|a|ah|uh|r|s)?|n1gg/,
  /fagg?ot|faggt/,
  /retard/,
  /chink/,
  /kike/,
  /tranny|trannie/,
  /hitler|nazi|swastika/,
  /penis|vagina|pussy|dildo|scrotum|ballsack|testicle/,
  /blowjob|handjob|rimjob|footjob|cumshot|jizz|bukkake|hentai|masturbat|orgasm|incest/,
  /porn|xxx/,
  /rapist|pedophil|molest/,
  /asshole|dumbass|jackass|fatass|badass|dipshit|bullshit|motherf/,
  /cocksuck|dickhead|douchebag|bastard/,
  /killyourself|killurself/,
];

// Known benign words containing a Tier 1 substring, stripped only as whole
// tokens before substring scanning (so "scunthorpe_fuck" still gets blocked).
const BENIGN_EXCEPTIONS_REGEX = /\b(?:scunthorpe|shiitake|shittake)\b/g;

// Tier 2: Shorter or Scunthorpe-prone terms matched only on non-letter
// boundaries so benign names like "classic", "assassin", "titan", "cocktail",
// "document", "analysis", or "raccoon" are never falsely flagged.
const BOUNDARY_BLOCKED_WORDS = [
  "ass",
  "anal",
  "boob",
  "boobs",
  "cock",
  "cocks",
  "coon",
  "crap",
  "cum",
  "cums",
  "dick",
  "dicks",
  "dyke",
  "fag",
  "fags",
  "gtfo",
  "hoe",
  "hoes",
  "kkk",
  "kys",
  "milf",
  "nsfw",
  "pedo",
  "piss",
  "rape",
  "sex",
  "sexy",
  "spic",
  "stfu",
  "thot",
  "tit",
  "tits",
  "titty",
  "twat",
  "wetback",
  "wtf",
];

const BOUNDARY_BLOCKED_REGEX = new RegExp(
  `(?:^|[^a-z])(?:${BOUNDARY_BLOCKED_WORDS.join("|")})(?:$|[^a-z])`
);

const LEET_MAP = {
  4: "a",
  "@": "a",
  8: "b",
  3: "e",
  1: "i",
  "!": "i",
  "|": "i",
  0: "o",
  $: "s",
  5: "s",
  7: "t",
  "+": "t",
};

function normalizeUsernameForCheck(raw) {
  let str = String(raw || "").toLowerCase();
  if (typeof str.normalize === "function") {
    str = str.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  }
  // Boundary-preserving pass: keep digits at ends of words separate, only map
  // leetspeak characters that appear next to letters (e.g. "sh1t", "b!tch")
  // so names like "titan5" or "player40" don't become "titans"/"playerao".
  const boundaryLeet = str.replace(/[4@831!|0$57+]/g, (ch, idx, full) => {
    const prev = idx > 0 ? full[idx - 1] : "";
    const next = idx + 1 < full.length ? full[idx + 1] : "";
    const touchingLetter = /[a-z]/.test(prev) && /[a-z]/.test(next);
    const leadingSymbol = /[@!$+]/.test(ch);
    return touchingLetter || leadingSymbol ? LEET_MAP[ch] || ch : ch;
  });
  const boundaryCollapsed = boundaryLeet.replace(/([a-z])\1{2,}/g, "$1$1");

  // Squeezed pass: strip known benign whole-word exceptions first, then apply
  // aggressive leetspeak + separator stripping to catch "f.u.c.k", "n1gg3r", etc.
  const withoutBenign = str.replace(BENIGN_EXCEPTIONS_REGEX, " ");
  const leetAll = withoutBenign.replace(
    /[4@831!|0$57+]/g,
    (ch) => LEET_MAP[ch] || ch
  );
  const squeezed = leetAll.replace(/[^a-z]/g, "");
  const squeezedCollapsed = squeezed.replace(/(.)\1{2,}/g, "$1$1");
  const squeezedSingle = squeezed.replace(/(.)\1+/g, "$1");

  return {
    boundaryCollapsed,
    squeezed,
    squeezedCollapsed,
    squeezedSingle,
  };
}

export function isInappropriatePlayerName(playerName) {
  const trimmed = String(playerName || "").trim();
  if (!trimmed) {
    return false;
  }
  const { boundaryCollapsed, squeezed, squeezedCollapsed, squeezedSingle } =
    normalizeUsernameForCheck(trimmed);

  for (const re of SUBSTRING_BLOCKED_PATTERNS) {
    if (
      re.test(squeezed) ||
      re.test(squeezedCollapsed) ||
      re.test(squeezedSingle)
    ) {
      return true;
    }
  }
  if (BOUNDARY_BLOCKED_REGEX.test(boundaryCollapsed)) {
    return true;
  }
  return false;
}

/**
 * Checks whether a completed Theory Mode session matches the official
 * Stacking Benchmark rules: Level 18, 10 Hz, 5s Timed (no Next Box),
 * Set of 5 or Set of 10, Faithful NES RNG, and no custom settings.
 */
export function isOfficialBenchmarkSession(session) {
  if (!session || !session.settings || !Array.isArray(session.games)) {
    return false;
  }
  const targetGames = session.targetGames;
  if (targetGames !== 5 && targetGames !== 10) {
    return false;
  }
  if (session.games.length !== targetGames) {
    return false;
  }
  const s = session.settings;
  if (s.startingLevel !== OFFICIAL_BENCHMARK_SETTINGS.startingLevel) {
    return false;
  }
  if (s.inputFrameTimeline !== OFFICIAL_BENCHMARK_SETTINGS.inputFrameTimeline) {
    return false;
  }
  if (s.timerDurationMs !== OFFICIAL_BENCHMARK_SETTINGS.timerDurationMs) {
    return false;
  }
  if (
    s.nextBoxEnabled ||
    s.droughtMode ||
    s.transition10Lines ||
    s.useFaithfulNesRng === false
  ) {
    return false;
  }
  for (const g of session.games) {
    if (g.customPrefix && g.customPrefix.length > 0) {
      return false;
    }
  }
  return true;
}

export function isLeaderboardConfigured() {
  return (
    typeof LEADERBOARD_WEB_APP_URL === "string" &&
    LEADERBOARD_WEB_APP_URL.trim().length > 0
  );
}

export function extractSha256FromLogText(logText) {
  const match = String(logText).match(/SHA256:\s*([0-9a-f]{64})\s*$/);
  return match ? match[1] : "";
}

export function buildLeaderboardSubmissionPayload(session, playerName, sha256) {
  const stats = session.stats || {};
  const flags = stats.totalFlags || {};
  return {
    format: session.targetGames,
    player: String(playerName || "")
      .trim()
      .slice(0, 24),
    avgScore: Math.round(stats.avgScore || 0),
    medianScore:
      Math.abs((stats.medianScore || 0) - Math.round(stats.medianScore || 0)) <
      1e-6
        ? Math.round(stats.medianScore || 0)
        : Number((stats.medianScore || 0).toFixed(1)),
    avgLines: Number((stats.avgLines || 0).toFixed(1)),
    medianLines:
      Math.abs((stats.medianLines || 0) - Math.round(stats.medianLines || 0)) <
      1e-6
        ? Math.round(stats.medianLines || 0)
        : Number((stats.medianLines || 0).toFixed(1)),
    gameScores: (session.games || []).map((g) => g.score).join(", "),
    flags: formatFlagsSummary(flags),
    undoCount: flags.undoCount || 0,
    pauseCount: flags.pauseCount || 0,
    setSeed: session.setSeed != null ? session.setSeed >>> 0 : 0,
    sha256: sha256 || "",
    completedAt: session.completedAt || new Date().toISOString(),
  };
}

/**
 * Auto-downloads the lossless replay log file for verification, then submits
 * the summary + SHA-256 hash to the Google Sheets Apps Script endpoint.
 */
export async function submitBenchmarkScore(session, playerName) {
  const trimmedName = String(playerName || "")
    .trim()
    .slice(0, 24);
  if (!trimmedName) {
    throw new Error("Please enter a player name.");
  }
  if (isInappropriatePlayerName(trimmedName)) {
    throw new Error("Please choose a different name.");
  }
  if (!isOfficialBenchmarkSession(session)) {
    throw new Error(
      "Only official Level 18, 10 Hz, 5s Timed sets of 5 or 10 are eligible."
    );
  }

  // Always auto-download the replay log on submit so the player has it ready
  // for Discord verification.
  const logText = buildTheoryLogFileText(session);
  const filename = buildTheoryLogFilename(session);
  const sha256 = extractSha256FromLogText(logText);
  triggerTextFileDownload(filename, logText);

  if (!isLeaderboardConfigured()) {
    return {
      ok: false,
      downloaded: true,
      unconfigured: true,
      sha256,
      message: "Replay log downloaded. Leaderboard URL is not configured yet.",
    };
  }

  const payload = buildLeaderboardSubmissionPayload(
    session,
    trimmedName,
    sha256
  );

  // Send as text/plain (no custom Content-Type header) so the browser skips
  // CORS preflight OPTIONS, which Google Apps Script Web Apps do not support.
  const response = await fetch(LEADERBOARD_WEB_APP_URL, {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Server returned HTTP ${response.status}`);
  }

  let data = null;
  try {
    data = await response.json();
  } catch (err) {
    // Some Apps Script redirects may return plain text; treat HTTP 200 as ok.
    data = { ok: true };
  }

  if (data && data.ok === false) {
    throw new Error(data.error || "Leaderboard rejected submission.");
  }

  return {
    ok: true,
    downloaded: true,
    sha256,
    message:
      "Submitted! Replay log downloaded. Hold on to it for verification of your scores",
  };
}

/**
 * Fetches the Set of 5 and Set of 10 leaderboards from the Google Apps Script
 * Web App endpoint.
 */
export async function fetchLeaderboard() {
  if (!isLeaderboardConfigured()) {
    return {
      ok: false,
      unconfigured: true,
      set5: [],
      set10: [],
    };
  }

  const response = await fetch(LEADERBOARD_WEB_APP_URL, {
    method: "GET",
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const data = await response.json();
  if (!data || data.ok === false) {
    throw new Error((data && data.error) || "Failed to load leaderboard.");
  }
  return {
    ok: true,
    set5: Array.isArray(data.set5) ? data.set5 : [],
    set10: Array.isArray(data.set10) ? data.set10 : [],
  };
}
