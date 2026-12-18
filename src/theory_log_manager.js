/**
 * Lossless replay log formatter, board occupancy encoder, and SHA-256
 * integrity hashing for Theory Mode single games and benchmark sets.
 */

import { NUM_ROW, NUM_COLUMN, SquareState } from "./constants.js";

/**
 * Encodes a 20x10 board's cell occupancy (empty vs filled) into a 50-char
 * lowercase hex string (200 bits, row-major top-to-bottom, left-to-right,
 * MSB first within each nibble).
 */
export function encodeBoardOccupancyHex(board) {
  let hex = "";
  let nibble = 0;
  let bits = 0;
  for (let r = 0; r < NUM_ROW; r++) {
    const row = board[r];
    for (let c = 0; c < NUM_COLUMN; c++) {
      nibble = (nibble << 1) | (row[c] !== SquareState.EMPTY ? 1 : 0);
      bits += 1;
      if (bits === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bits = 0;
      }
    }
  }
  return hex;
}

/**
 * Pure-JS SHA-256 (FIPS 180-4) over a UTF-8 string, returning 64 lowercase
 * hex characters. Works identically across HTTPS, localhost, file://, and Node
 * without relying on crypto.subtle availability.
 */
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

function encodeUtf8Bytes(str) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str);
  }
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      code = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

export function sha256Hex(str) {
  const msg = encodeUtf8Bytes(str);
  const bitLen = msg.length * 8;
  const paddedLen = Math.ceil((msg.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(msg);
  padded[msg.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, "0"))
    .join("");
}

function formatDurationSeconds(ms) {
  const secs = Math.max(0, ms) / 1000;
  if (secs < 60) {
    return `${secs.toFixed(1)}s`;
  }
  const mins = Math.floor(secs / 60);
  const rem = secs - mins * 60;
  return `${mins}m ${rem.toFixed(1)}s`;
}

function formatScoreNumber(val) {
  if (Math.abs(val - Math.round(val)) < 1e-6) {
    return Math.round(val).toLocaleString("en-US");
  }
  return val.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function formatLinesNumber(val, forceDecimal) {
  if (forceDecimal) {
    return val.toFixed(1);
  }
  if (Math.abs(val - Math.round(val)) < 1e-6) {
    return String(Math.round(val));
  }
  return val.toFixed(1);
}

export function formatFlagsSummary(flags) {
  if (!flags) {
    return "clean";
  }
  const parts = [];
  if (flags.undoCount > 0) {
    const label = `${flags.undoCount} undo${flags.undoCount === 1 ? "" : "s"}`;
    parts.push(
      flags.undoFromGameOverCount > 0
        ? `${label} (${flags.undoFromGameOverCount} from topout)`
        : label
    );
  }
  if (flags.redoCount > 0) {
    parts.push(`${flags.redoCount} redo${flags.redoCount === 1 ? "" : "s"}`);
  }
  if (flags.pauseCount > 0) {
    parts.push(
      `${flags.pauseCount} pause${
        flags.pauseCount === 1 ? "" : "s"
      } (${formatDurationSeconds(flags.totalPauseMs || 0)})`
    );
  }
  if (flags.restartCancelCount > 0) {
    parts.push(
      `${flags.restartCancelCount} restart-cancel${
        flags.restartCancelCount === 1 ? "" : "s"
      }`
    );
  }
  return parts.length > 0 ? parts.join(", ") : "clean";
}

function formatSettingsLine(targetGames, settings) {
  const s = settings || {};
  const formatLabel = targetGames > 1 ? `Set of ${targetGames}` : "Single Game";
  const inputLabel = s.inputFrameTimeline
    ? `${s.tapSpeedLabel || "Custom"} (${s.inputFrameTimeline})`
    : "Unlimited";
  const timedLabel =
    s.timerDurationMs > 0 ? `${s.timerDurationMs / 1000}s` : "Off";
  const nextBoxLabel =
    s.timerDurationMs === 1000
      ? "Off (400ms preview)"
      : s.timerDurationMs === 5000
      ? "Off (200ms preview)"
      : s.timerDurationMs > 0
      ? "Off (Timed)"
      : s.nextBoxEnabled
      ? "On"
      : "Off";
  const parts = [
    `Format: ${formatLabel}`,
    `Level ${s.startingLevel != null ? s.startingLevel : 18}`,
    `Input: ${inputLabel}`,
    `Timed: ${timedLabel}`,
    `Next Box: ${nextBoxLabel}`,
    `RNG: ${s.useFaithfulNesRng === false ? "Legacy" : "Faithful NES"}`,
  ];
  if (s.droughtMode) {
    parts.push("Drought Mode");
  }
  if (s.transition10Lines) {
    parts.push("Transition Every 10 Lines");
  }
  return parts.join(" | ");
}

/**
 * Builds the human-readable score summary block (shared by both Copy Summary
 * and the top of the downloadable .txt replay log).
 */
export function buildTheorySummaryText(session) {
  const lines = [];
  const targetGames = session.targetGames || 1;
  const games = session.games || [];
  const stats = session.stats || {
    avgScore: 0,
    medianScore: 0,
    avgLines: 0,
    medianLines: 0,
    totalFlags: null,
  };

  lines.push("TetrisTrainer Theory Log v1");
  lines.push(`Date: ${session.completedAt || new Date().toISOString()}`);
  lines.push(formatSettingsLine(targetGames, session.settings));
  if (session.setSeed != null) {
    lines.push(
      `${targetGames > 1 ? "Set Seed" : "Seed"}: ${session.setSeed >>> 0}`
    );
  }
  if (session.startedAt && session.completedAt) {
    const elapsedMs =
      Date.parse(session.completedAt) - Date.parse(session.startedAt);
    if (Number.isFinite(elapsedMs) && elapsedMs >= 0) {
      lines.push(`Elapsed: ${formatDurationSeconds(elapsedMs)}`);
    }
  }

  if (targetGames > 1) {
    lines.push(
      `Avg Score: ${Math.round(stats.avgScore).toLocaleString(
        "en-US"
      )} | Median Score: ${formatScoreNumber(stats.medianScore)}`
    );
    lines.push(
      `Avg Lines: ${formatLinesNumber(
        stats.avgLines,
        true
      )} | Median Lines: ${formatLinesNumber(stats.medianLines, false)}`
    );
    lines.push(`Flags: ${formatFlagsSummary(stats.totalFlags)}`);
    lines.push("");
    for (const g of games) {
      lines.push(
        `Game ${g.gameNumber}: ${g.score.toLocaleString("en-US")} | ${
          g.lines
        } lines | Lv ${g.startLevel}->${g.endLevel} | ${g.tetrisRate}% TRT | ${
          g.pieceCount
        } pieces | Flags: ${formatFlagsSummary(g.flags)}`
      );
    }
  } else if (games.length > 0) {
    const g = games[0];
    lines.push(
      `Score: ${g.score.toLocaleString("en-US")} | Lines: ${g.lines} | Lv ${
        g.startLevel
      }->${g.endLevel} | ${g.tetrisRate}% TRT | ${g.pieceCount} pieces`
    );
    lines.push(`Flags: ${formatFlagsSummary(g.flags)}`);
  }

  return lines.join("\n");
}

function formatReplayEventLine(ev) {
  switch (ev.type) {
    case "P":
    case "T":
      return `${ev.type} ${ev.stepIdx} ${ev.pieceId} ${ev.rot} ${ev.x} ${ev.y} ${ev.dtMs} ${ev.tMs}`;
    case "B":
      return `B ${ev.pieceCount} ${ev.boardHex}`;
    case "UNDO":
      return `UNDO ${ev.fromIdx}->${ev.toIdx} ${ev.tMs}`;
    case "UNDO_GAMEOVER":
      return `UNDO_GAMEOVER ${ev.fromIdx}->${ev.toIdx} ${ev.tMs}`;
    case "REDO":
      return `REDO ${ev.fromIdx}->${ev.toIdx} ${ev.tMs}`;
    case "PAUSE":
      return `PAUSE ${ev.durationMs} ${ev.tMs}`;
    case "RESTART_CANCEL":
      return `RESTART_CANCEL ${ev.durationMs} ${ev.tMs}`;
    case "END":
      return `END score=${ev.score} lines=${ev.lines} level=${ev.endLevel} trt=${ev.tetrisRate}% pieces=${ev.pieceCount} topout=${ev.topoutPieceId} next=${ev.nextPieceId} t=${ev.tMs} board=${ev.boardHex}`;
    default:
      return `# UNKNOWN ${JSON.stringify(ev)}`;
  }
}

/**
 * Builds the full downloadable .txt replay log including the summary header,
 * chronological replay event streams for all games, and trailing SHA-256 hash.
 */
export function buildTheoryLogFileText(session) {
  const lines = [buildTheorySummaryText(session), "", "--- REPLAY ---"];
  const games = session.games || [];

  for (const g of games) {
    const headerParts = [`# Game ${g.gameNumber}`];
    if (g.prngSeed != null) {
      headerParts.push(`seed=${g.prngSeed >>> 0}`);
    }
    if (g.startedAt) {
      headerParts.push(`started=${g.startedAt}`);
    }
    if (g.customPrefix) {
      headerParts.push(`prefix=${g.customPrefix}`);
    }
    lines.push(headerParts.join(" "));
    const events = g.events || [];
    for (const ev of events) {
      lines.push(formatReplayEventLine(ev));
    }
  }

  lines.push("--- END REPLAY ---");
  const body = lines.join("\n") + "\n";
  const digest = sha256Hex(body);
  return `${body}SHA256: ${digest}\n`;
}

/**
 * Verifies a log file's trailing SHA-256 checksum.
 */
export function verifyTheoryLogChecksum(logText) {
  const normalized = String(logText).replace(/\r\n/g, "\n");
  const match = normalized.match(/^([\s\S]*\n)SHA256: ([0-9a-f]{64})\n?$/);
  if (!match) {
    return { valid: false, reason: "Missing or malformed SHA256 footer" };
  }
  const body = match[1];
  const expected = match[2];
  const actual = sha256Hex(body);
  return {
    valid: actual === expected,
    expected,
    actual,
    reason: actual === expected ? null : "SHA256 mismatch (file was modified)",
  };
}

export function buildTheoryLogFilename(session) {
  const targetGames = session.targetGames || 1;
  const s = session.settings || {};
  const modeSlug = targetGames > 1 ? `set${targetGames}` : "single";
  const levelSlug = `lv${s.startingLevel != null ? s.startingLevel : 18}`;
  const speedSlug = s.tapSpeedLabel
    ? s.tapSpeedLabel.toLowerCase().replace(/[^a-z0-9]+/g, "")
    : "unlimited";
  const timerSlug =
    s.timerDurationMs > 0 ? `${s.timerDurationMs / 1000}s` : "untimed";
  const dt = new Date(session.completedAt || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  const dateSlug = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(
    dt.getDate()
  )}_${pad(dt.getHours())}${pad(dt.getMinutes())}${pad(dt.getSeconds())}`;
  return `theory_${modeSlug}_${levelSlug}_${speedSlug}_${timerSlug}_${dateSlug}.txt`;
}

export function triggerTextFileDownload(filename, textContent) {
  const blob = new Blob([textContent], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function createEmptyFlags() {
  return {
    pauseCount: 0,
    totalPauseMs: 0,
    undoCount: 0,
    redoCount: 0,
    undoFromGameOverCount: 0,
    restartCancelCount: 0,
  };
}

/**
 * Records a single Theory Mode game's lossless chronological event stream
 * (placements, timeouts, periodic board checkpoints, pauses, undos/redos,
 * restart-cancels, and final END snapshot).
 */
export function TheoryGameLogRecorder() {
  this.reset();
}

TheoryGameLogRecorder.prototype.reset = function () {
  this.active = false;
  this.finished = false;
  this.gameNumber = 1;
  this.prngSeed = null;
  this.customPrefix = "";
  this.startLevel = 18;
  this.startedAt = null;
  this.completedAt = null;
  this.startPerfMs = 0;
  this.pauseStartedPerfMs = null;
  this.events = [];
  this.flags = createEmptyFlags();
};

TheoryGameLogRecorder.prototype.startGame = function (info) {
  this.reset();
  this.active = true;
  this.gameNumber = info.gameNumber || 1;
  this.prngSeed = info.prngSeed != null ? info.prngSeed >>> 0 : null;
  this.customPrefix = info.customPrefix || "";
  this.startLevel = Number.isFinite(info.startLevel) ? info.startLevel : 18;
  this.startedAt = info.startedAt || new Date().toISOString();
  this.startPerfMs = Number.isFinite(info.startPerfMs) ? info.startPerfMs : 0;
};

TheoryGameLogRecorder.prototype._elapsedMs = function (nowPerfMs) {
  if (!Number.isFinite(nowPerfMs)) {
    return 0;
  }
  return Math.max(0, Math.round(nowPerfMs - this.startPerfMs));
};

TheoryGameLogRecorder.prototype.recordPlacement = function (info) {
  if (!this.active) {
    return;
  }
  this.events.push({
    type: info.isTimeout ? "T" : "P",
    stepIdx: info.stepIdx,
    pieceId: info.pieceId,
    rot: info.rot,
    x: info.x,
    y: info.y,
    dtMs: Math.max(0, Math.round(info.dtMs || 0)),
    tMs: this._elapsedMs(info.nowPerfMs),
  });
};

TheoryGameLogRecorder.prototype.recordBoardCheckpoint = function (
  pieceCount,
  boardHex
) {
  if (!this.active) {
    return;
  }
  this.events.push({
    type: "B",
    pieceCount,
    boardHex,
  });
};

TheoryGameLogRecorder.prototype.recordPauseStart = function (nowPerfMs) {
  if (!this.active) {
    return;
  }
  this.flags.pauseCount += 1;
  this.pauseStartedPerfMs = Number.isFinite(nowPerfMs) ? nowPerfMs : null;
};

TheoryGameLogRecorder.prototype.recordPauseEnd = function (nowPerfMs) {
  if (this.pauseStartedPerfMs == null) {
    return;
  }
  const durationMs = Number.isFinite(nowPerfMs)
    ? Math.max(0, Math.round(nowPerfMs - this.pauseStartedPerfMs))
    : 0;
  this.flags.totalPauseMs += durationMs;
  this.pauseStartedPerfMs = null;
  if (this.active) {
    this.events.push({
      type: "PAUSE",
      durationMs,
      tMs: this._elapsedMs(nowPerfMs),
    });
  }
};

TheoryGameLogRecorder.prototype.recordUndo = function (
  fromIdx,
  toIdx,
  nowPerfMs
) {
  if (!this.active) {
    return;
  }
  this.flags.undoCount += 1;
  this.events.push({
    type: "UNDO",
    fromIdx,
    toIdx,
    tMs: this._elapsedMs(nowPerfMs),
  });
};

TheoryGameLogRecorder.prototype.recordRedo = function (
  fromIdx,
  toIdx,
  nowPerfMs
) {
  if (!this.active) {
    return;
  }
  this.flags.redoCount += 1;
  this.events.push({
    type: "REDO",
    fromIdx,
    toIdx,
    tMs: this._elapsedMs(nowPerfMs),
  });
};

TheoryGameLogRecorder.prototype.recordRestartCancel = function (
  durationMs,
  nowPerfMs
) {
  if (!this.active) {
    return;
  }
  const clampedMs = Math.max(0, Math.round(durationMs || 0));
  this.flags.restartCancelCount += 1;
  this.events.push({
    type: "RESTART_CANCEL",
    durationMs: clampedMs,
    tMs: this._elapsedMs(nowPerfMs),
  });
};

TheoryGameLogRecorder.prototype.reopenFromGameOver = function (
  fromIdx,
  toIdx,
  nowPerfMs
) {
  if (!this.finished) {
    return false;
  }
  if (
    this.events.length > 0 &&
    this.events[this.events.length - 1].type === "END"
  ) {
    this.events.pop();
  }
  this.active = true;
  this.finished = false;
  this.completedAt = null;
  this.flags.undoCount += 1;
  this.flags.undoFromGameOverCount += 1;
  this.events.push({
    type: "UNDO_GAMEOVER",
    fromIdx,
    toIdx,
    tMs: this._elapsedMs(nowPerfMs),
  });
  return true;
};

TheoryGameLogRecorder.prototype.finishGame = function (info) {
  if (!this.active) {
    return null;
  }
  this.recordPauseEnd(info.nowPerfMs);
  const score = Number.isFinite(info.score) ? info.score : 0;
  const lines = Number.isFinite(info.lines) ? info.lines : 0;
  const tetrisCount = Number.isFinite(info.tetrisCount) ? info.tetrisCount : 0;
  const tetrisRate =
    lines > 0 ? Math.floor(((4 * tetrisCount) / lines) * 100) : 0;
  const endLevel = Number.isFinite(info.endLevel)
    ? info.endLevel
    : this.startLevel;
  const pieceCount = Number.isFinite(info.pieceCount) ? info.pieceCount : 0;
  const tMs = this._elapsedMs(info.nowPerfMs);

  this.events.push({
    type: "END",
    score,
    lines,
    endLevel,
    tetrisRate,
    pieceCount,
    topoutPieceId: info.topoutPieceId || "?",
    nextPieceId: info.nextPieceId || "?",
    tMs,
    boardHex: info.boardHex || "",
  });

  this.active = false;
  this.finished = true;
  this.completedAt = new Date().toISOString();

  return {
    gameNumber: this.gameNumber,
    prngSeed: this.prngSeed,
    customPrefix: this.customPrefix,
    startedAt: this.startedAt,
    completedAt: this.completedAt,
    score,
    lines,
    tetrisCount,
    tetrisRate,
    startLevel: this.startLevel,
    endLevel,
    pieceCount,
    flags: Object.assign({}, this.flags),
    events: this.events.slice(),
  };
};
