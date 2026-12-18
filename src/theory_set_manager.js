/**
 * Manages multi-game Theory Mode benchmark sets (Set of 5, Set of 10),
 * per-game records, aggregate summary statistics (average and median score
 * and lines), and suspicious-action telemetry for future replay/log export.
 */

export const TheorySetStatus = Object.freeze({
  IDLE: "idle",
  IN_PROGRESS: "in_progress",
  BETWEEN_GAMES: "between_games",
  COMPLETED: "completed",
});

function createEmptyGameFlags() {
  return {
    pauseCount: 0,
    totalPauseMs: 0,
    undoCount: 0,
    redoCount: 0,
    undoFromGameOverCount: 0,
    restartCancelCount: 0,
  };
}

export function computeAverage(values) {
  if (!values || values.length === 0) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
  }
  return sum / values.length;
}

export function computeMedian(values) {
  if (!values || values.length === 0) {
    return 0;
  }
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function TheorySetManager() {
  this.reset();
}

TheorySetManager.prototype.reset = function () {
  this.status = TheorySetStatus.IDLE;
  this.targetGames = 1;
  this.currentGameNumber = 0;
  this.startedAt = null;
  this.completedAt = null;
  this.setSeed = null;
  this.settings = null;
  this.completedGames = [];
  this.currentGameFlags = createEmptyGameFlags();
  this.currentGamePieceCount = 0;
  this.currentGameStartLevel = 0;
  this.pauseStartedAtMs = null;
};

TheorySetManager.prototype.startNewSet = function (targetGames, settings) {
  this.reset();
  if (!Number.isFinite(targetGames) || targetGames <= 1) {
    return;
  }
  this.targetGames = Math.trunc(targetGames);
  this.status = TheorySetStatus.IN_PROGRESS;
  this.currentGameNumber = 1;
  this.startedAt = new Date().toISOString();
  this.settings = settings ? Object.assign({}, settings) : {};
  this.currentGameStartLevel =
    settings && Number.isFinite(settings.startingLevel)
      ? settings.startingLevel
      : 0;
  this.currentGameFlags = createEmptyGameFlags();
  this.currentGamePieceCount = 0;
  this.pauseStartedAtMs = null;
};

TheorySetManager.prototype.startNextGame = function () {
  if (this.status !== TheorySetStatus.BETWEEN_GAMES) {
    return false;
  }
  if (this.completedGames.length >= this.targetGames) {
    return false;
  }
  this.status = TheorySetStatus.IN_PROGRESS;
  this.currentGameNumber = this.completedGames.length + 1;
  this.currentGameStartLevel =
    this.settings && Number.isFinite(this.settings.startingLevel)
      ? this.settings.startingLevel
      : 0;
  this.currentGameFlags = createEmptyGameFlags();
  this.currentGamePieceCount = 0;
  this.pauseStartedAtMs = null;
  return true;
};

TheorySetManager.prototype.isActive = function () {
  return this.status !== TheorySetStatus.IDLE;
};

TheorySetManager.prototype.isLocked = function () {
  return (
    this.status === TheorySetStatus.IN_PROGRESS ||
    this.status === TheorySetStatus.BETWEEN_GAMES
  );
};

TheorySetManager.prototype.isInProgress = function () {
  return this.status === TheorySetStatus.IN_PROGRESS;
};

TheorySetManager.prototype.isBetweenGames = function () {
  return this.status === TheorySetStatus.BETWEEN_GAMES;
};

TheorySetManager.prototype.isCompleted = function () {
  return this.status === TheorySetStatus.COMPLETED;
};

TheorySetManager.prototype.recordPieceLocked = function () {
  if (this.status !== TheorySetStatus.IN_PROGRESS) {
    return;
  }
  this.currentGamePieceCount += 1;
};

TheorySetManager.prototype.recordPauseStart = function (nowMs) {
  if (this.status !== TheorySetStatus.IN_PROGRESS) {
    return;
  }
  this.currentGameFlags.pauseCount += 1;
  this.pauseStartedAtMs = Number.isFinite(nowMs) ? nowMs : null;
};

TheorySetManager.prototype.recordPauseEnd = function (nowMs) {
  if (this.pauseStartedAtMs == null) {
    return;
  }
  if (Number.isFinite(nowMs)) {
    this.currentGameFlags.totalPauseMs += Math.max(
      0,
      nowMs - this.pauseStartedAtMs
    );
  }
  this.pauseStartedAtMs = null;
};

TheorySetManager.prototype.recordUndo = function () {
  if (this.status !== TheorySetStatus.IN_PROGRESS) {
    return;
  }
  this.currentGameFlags.undoCount += 1;
};

TheorySetManager.prototype.recordRedo = function () {
  if (this.status !== TheorySetStatus.IN_PROGRESS) {
    return;
  }
  this.currentGameFlags.redoCount += 1;
};

TheorySetManager.prototype.recordRestartCancel = function () {
  if (this.status !== TheorySetStatus.IN_PROGRESS) {
    return;
  }
  this.currentGameFlags.restartCancelCount += 1;
};

/**
 * Re-opens the most recently completed game when a player undoes out of
 * Game Over, avoiding duplicate entries when that game ends again.
 */
TheorySetManager.prototype.reopenLastGameFromUndo = function () {
  if (
    (this.status !== TheorySetStatus.BETWEEN_GAMES &&
      this.status !== TheorySetStatus.COMPLETED) ||
    this.completedGames.length === 0
  ) {
    return false;
  }
  const lastGame = this.completedGames.pop();
  this.status = TheorySetStatus.IN_PROGRESS;
  this.completedAt = null;
  this.currentGameNumber = lastGame.gameNumber;
  this.currentGameStartLevel = lastGame.startLevel;
  this.currentGamePieceCount = lastGame.pieceCount || 0;
  this.currentGameFlags = Object.assign(
    createEmptyGameFlags(),
    lastGame.flags || {}
  );
  this.currentGameFlags.undoCount += 1;
  this.currentGameFlags.undoFromGameOverCount += 1;
  this.pauseStartedAtMs = null;
  return true;
};

TheorySetManager.prototype.setInitialSeed = function (seed) {
  if (this.setSeed == null && seed != null) {
    this.setSeed = seed >>> 0;
  }
};

TheorySetManager.prototype.recordGameFinished = function (result, nowMs) {
  if (this.status !== TheorySetStatus.IN_PROGRESS) {
    return null;
  }
  this.recordPauseEnd(nowMs);

  const score = Number.isFinite(result.score) ? result.score : 0;
  const lines = Number.isFinite(result.lines) ? result.lines : 0;
  const tetrisCount = Number.isFinite(result.tetrisCount)
    ? result.tetrisCount
    : 0;
  const tetrisRate =
    lines > 0 ? Math.floor(((4 * tetrisCount) / lines) * 100) : 0;
  const endLevel = Number.isFinite(result.endLevel)
    ? result.endLevel
    : this.currentGameStartLevel;
  const pieceCount = Number.isFinite(result.pieceCount)
    ? result.pieceCount
    : this.currentGamePieceCount;
  const flags = result.flags
    ? Object.assign(createEmptyGameFlags(), result.flags)
    : Object.assign({}, this.currentGameFlags);

  const record = {
    gameNumber: this.currentGameNumber,
    prngSeed: result.prngSeed != null ? result.prngSeed >>> 0 : null,
    customPrefix: result.customPrefix || "",
    startedAt: result.startedAt || null,
    completedAt: result.completedAt || new Date().toISOString(),
    score,
    lines,
    tetrisCount,
    tetrisRate,
    startLevel: this.currentGameStartLevel,
    endLevel,
    pieceCount,
    flags,
    events: Array.isArray(result.events) ? result.events.slice() : [],
  };

  if (this.setSeed == null && record.prngSeed != null) {
    this.setSeed = record.prngSeed;
  }

  this.completedGames.push(record);

  if (this.completedGames.length >= this.targetGames) {
    this.status = TheorySetStatus.COMPLETED;
    this.completedAt = new Date().toISOString();
  } else {
    this.status = TheorySetStatus.BETWEEN_GAMES;
  }

  return record;
};

TheorySetManager.prototype.exportSession = function () {
  return {
    targetGames: this.targetGames,
    setSeed: this.setSeed,
    startedAt: this.startedAt,
    completedAt: this.completedAt || new Date().toISOString(),
    settings: this.settings ? Object.assign({}, this.settings) : {},
    games: this.completedGames.slice(),
    stats: this.getSummaryStats(),
  };
};

TheorySetManager.prototype.getSummaryStats = function () {
  const scores = this.completedGames.map((g) => g.score);
  const lines = this.completedGames.map((g) => g.lines);
  const totalFlags = createEmptyGameFlags();
  for (const game of this.completedGames) {
    if (!game.flags) {
      continue;
    }
    totalFlags.pauseCount += game.flags.pauseCount || 0;
    totalFlags.totalPauseMs += game.flags.totalPauseMs || 0;
    totalFlags.undoCount += game.flags.undoCount || 0;
    totalFlags.redoCount += game.flags.redoCount || 0;
    totalFlags.undoFromGameOverCount += game.flags.undoFromGameOverCount || 0;
    totalFlags.restartCancelCount += game.flags.restartCancelCount || 0;
  }
  return {
    completedCount: this.completedGames.length,
    targetGames: this.targetGames,
    avgScore: computeAverage(scores),
    medianScore: computeMedian(scores),
    avgLines: computeAverage(lines),
    medianLines: computeMedian(lines),
    totalFlags,
  };
};
