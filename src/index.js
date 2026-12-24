import { PieceSelector } from "./piece_selector.js";
import { BoardLoader } from "./board_loader.js";
import { Canvas } from "./canvas.js";
import {
  NUM_ROW,
  NUM_COLUMN,
  REWARDS,
  LINE_CLEAR_DELAY,
  GameState,
  SquareState,
  GetGravity,
  CalculatePushdownPoints,
  StartingBoardType,
  WHITE_COLOR,
} from "./constants.js";
import { Piece } from "./piece.js";
import { InputManager } from "./input_manager.js";
import { BoardEditManager } from "./board_edit_manager.js";
import { TheoryModeManager } from "./theory_mode_manager.js";
import { TheorySetManager } from "./theory_set_manager.js";
import {
  TheoryGameLogRecorder,
  encodeBoardOccupancyHex,
  buildTheorySummaryText,
  buildTheoryLogFileText,
  buildTheoryLogFilename,
  triggerTextFileDownload,
} from "./theory_log_manager.js";
import {
  isOfficialBenchmarkSession,
  isInappropriatePlayerName,
  submitBenchmarkScore,
  fetchLeaderboard,
  OFFICIAL_BENCHMARK_SETTINGS,
} from "./theory_leaderboard.js";
import { BoardGenerator } from "./board_generator.js";
import { HistoryManager } from "./history_manager.js";
import { EngineAnalysisManager } from "./engine_analysis_manager.js";
import { AiPlayer } from "./ai_player.js";
import { openRightDrawer, setRightDrawerLocked } from "./ui_manager";
import {
  CUSTOM_SEQUENCE_PRESET,
  DIG_PRACTICE_PRESET,
  DROUGHT_PRESET,
  EDIT_BOARD_PRESET,
  KILLSCREEN_PRESET,
  SLOW_19_PRESET,
  SLOW_KILLSCREEN_PRESET,
  STACKING_BENCHMARK_PRESET,
  STANDARD_PRESET,
  STANDARD_TAPPER_PRESET,
  THEORY_MODE_PRESET,
} from "./game_settings_presets.js";
import { PIECE_LOOKUP } from "./tetrominoes.js";
import { getUiPrefs, saveUiPrefs } from "./utils.js";
const GameSettings = require("./game_settings_manager");
const GameSettingsUi = require("./game_settings_ui_manager");

const headerTextElement = document.getElementById("header-text");
const ignoreMistakeButton = document.getElementById("ignore-mistake-button");
const retryMistakeButton = document.getElementById("retry-mistake-button");
const continueMistakeButton = document.getElementById(
  "continue-mistake-button"
);
const preGameConfigDiv = document.getElementById("pre-game-config");
const randomBoardResetButton = document.getElementById(
  "random-board-reset-button"
);
const mainCanvas = document.getElementById("main-canvas");
const boardWrapper = document.getElementById("board-wrapper");
const gameContainer = document.getElementById("game-container");
const centerPanel = document.getElementById("center-panel");
const controlsMovePieces = document.getElementById("controls-move-pieces");
const controlsMouseLabel = document.getElementById("controls-mouse-label");
const controlsTheoryLock = document.getElementById("controls-theory-lock");
const theoryModeSettingsBar = document.getElementById("theory-mode-settings");
const theoryTapSpeedSelect = document.getElementById("theory-tap-speed");
const theoryNextBoxCheckbox = document.getElementById(
  "theory-next-box-checkbox"
);
const theoryTimerModeSelect = document.getElementById("theory-timer-mode");
const theorySetModeSelect = document.getElementById("theory-set-mode");
const theoryTimerReadout = document.getElementById("theory-timer-readout");
const theoryTimerBarTrack = document.getElementById("theory-timer-bar-track");
const theoryTimerBarFill = document.getElementById("theory-timer-bar-fill");
const theoryUnreachableToast = document.getElementById(
  "theory-unreachable-toast"
);
const theorySetStatusBar = document.getElementById("theory-set-status-bar");
const theorySetProgressBadge = document.getElementById(
  "theory-set-progress-badge"
);
const theorySetLiveStats = document.getElementById("theory-set-live-stats");
const theorySetShowSummaryBtn = document.getElementById(
  "theory-set-show-summary-btn"
);
const theorySingleDownloadLogBtn = document.getElementById(
  "theory-single-download-log-btn"
);
const theorySingleCopySummaryBtn = document.getElementById(
  "theory-single-copy-summary-btn"
);
const theorySetOverlay = document.getElementById("theory-set-overlay");
const theorySetOverlayTitle = document.getElementById(
  "theory-set-overlay-title"
);
const theorySetOverlayMeta = document.getElementById("theory-set-overlay-meta");
const theorySetViewBoardBtn = document.getElementById(
  "theory-set-view-board-btn"
);
const theorySetAvgScore = document.getElementById("theory-set-avg-score");
const theorySetMedScore = document.getElementById("theory-set-med-score");
const theorySetAvgLines = document.getElementById("theory-set-avg-lines");
const theorySetMedLines = document.getElementById("theory-set-med-lines");
const theorySetGamesBody = document.getElementById("theory-set-games-body");
const theorySetExportActions = document.getElementById(
  "theory-set-export-actions"
);
const theorySetDownloadLogBtn = document.getElementById(
  "theory-set-download-log-btn"
);
const theorySetCopySummaryBtn = document.getElementById(
  "theory-set-copy-summary-btn"
);
const theorySetLeaderboardBtn = document.getElementById(
  "theory-set-leaderboard-btn"
);
const theoryLeaderboardSubmitBox = document.getElementById(
  "theory-leaderboard-submit-box"
);
const theoryLeaderboardNameInput = document.getElementById(
  "theory-leaderboard-name"
);
const theoryLeaderboardSubmitBtn = document.getElementById(
  "theory-leaderboard-submit-btn"
);
const theoryLeaderboardSubmitStatus = document.getElementById(
  "theory-leaderboard-submit-status"
);
const theorySetNextBtn = document.getElementById("theory-set-next-btn");
const theorySetRestartBtn = document.getElementById("theory-set-restart-btn");
const theorySetQuitBtn = document.getElementById("theory-set-quit-btn");
const theorySetHint = document.getElementById("theory-set-hint");
const theoryConfirmModal = document.getElementById("theory-confirm-modal");
const theoryConfirmTitle = document.getElementById("theory-confirm-title");
const theoryConfirmMessage = document.getElementById("theory-confirm-message");
const theoryConfirmCancelBtn = document.getElementById(
  "theory-confirm-cancel-btn"
);
const theoryConfirmOkBtn = document.getElementById("theory-confirm-ok-btn");
const benchmarkIntroModal = document.getElementById("benchmark-intro-modal");
const benchmarkIntroCloseBtn = document.getElementById("benchmark-intro-close");
const benchmarkStart5Btn = document.getElementById("benchmark-start-5-btn");
const benchmarkStart10Btn = document.getElementById("benchmark-start-10-btn");
const benchmarkViewLeaderboardBtn = document.getElementById(
  "benchmark-view-leaderboard-btn"
);
const theoryLeaderboardModal = document.getElementById(
  "theory-leaderboard-modal"
);
const theoryLeaderboardCloseBtn = document.getElementById(
  "theory-leaderboard-close"
);
const theoryLbTab5Btn = document.getElementById("theory-lb-tab-5");
const theoryLbTab10Btn = document.getElementById("theory-lb-tab-10");
const theoryLbRefreshBtn = document.getElementById("theory-lb-refresh-btn");
const theoryLeaderboardStatus = document.getElementById(
  "theory-leaderboard-status"
);
const theoryLeaderboardTableWrap = document.getElementById(
  "theory-leaderboard-table-wrap"
);
const theoryLeaderboardBody = document.getElementById(
  "theory-leaderboard-body"
);
let m_theoryToastTimerId = null;
const THEORY_PREVIEW_DURATION_1S_MS = 400;
const THEORY_PREVIEW_DURATION_5S_MS = 200;
let m_theoryTimerPhase = "active";
let m_theoryPieceTimerRemainingMs = 0;
let m_theoryTimerLastTickTime = null;
let m_isMouseInTheoryPlacementArea = false;
let m_theorySetOverlayMinimized = false;
let m_theoryConfirmModalState = null;
let m_theoryConfirmModalOpenedAtMs = null;
let m_currentGamePrngSeed = null;
let m_currentTheoryGameSettings = null;
let m_lastSingleTheorySession = null;
let m_theoryPieceActiveSinceMs = null;
let m_theoryPieceActiveAccumMs = 0;
let m_currentSetSubmitted = false;
let m_leaderboardSubmitting = false;
let m_leaderboardActiveFormat = 5;
let m_leaderboardCache = null;

// Set up system theme detection
const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");

let hudColor = prefersDark && prefersDark.matches ? "white" : "black";

prefersDark.addEventListener("change", function (e) {
  hudColor = e.matches ? "white" : "black";
  refreshScoreHUD();
});

// Create the initial empty board
const m_board = []; // All board changes are in-place, so it is a const
for (let r = 0; r < NUM_ROW; r++) {
  m_board[r] = [];
  for (let c = 0; c < NUM_COLUMN; c++) {
    m_board[r][c] = SquareState.EMPTY;
  }
}

// Manager objects
let m_inputManager;
let m_canvas = new Canvas(m_board);
let m_boardEditManager = new BoardEditManager(m_board, m_canvas, () => {
  if (m_engineAnalysisManager) {
    m_engineAnalysisManager.invalidatePrecompute();
  }
});
let m_theoryModeManager = new TheoryModeManager(m_board, mainCanvas);
let m_theorySetManager = new TheorySetManager();
let m_theoryGameLog = new TheoryGameLogRecorder();
let m_boardGenerator = new BoardGenerator(m_board);
let m_pieceSelector = new PieceSelector();
let m_boardLoader = new BoardLoader(m_board, m_canvas);
let m_historyManager = new HistoryManager();
let m_engineAnalysisManager = new EngineAnalysisManager(m_board);
let m_aiPlayer = new AiPlayer(m_board);

// State relevant to game itself
let m_currentPiece;
let m_nextPiece;
let m_level;
let m_lines;
let m_nextTransitionLineCount;
let m_gameState;
let m_score;
let m_tetrisCount;
let m_isPaused = false;
let m_engineDidAutoPause = null;
// History index the last mistake pause rewound to (null when no auto-rewind
// is active). Lets Ignore step forward exactly once to the accepted
// placement.
let m_autoRewindIndex = null;
// A mistake rating that arrived before its post-mistake snapshot was written
// (worker beat the end of ARE). Fired when that snapshot lands, so Ignore
// always has a forward entry to step to.
let m_pendingMistake = null;
// Translucent ghost of the player's misplaced piece, shown on the overlay
// canvas while a mistake pause is active. Tracked separately from the canvas
// so the engine panel can restore it after hover previews end or a
// top-moves response lands, instead of clearing the overlay.
let m_mistakeGhostBoard = null;

// State relevant to game **implementation**
let m_gravityFrameCount;
let m_ARE;
let m_lineClearFrames;
let m_firstPieceDelay;
let m_linesPendingClear;
let m_pendingPoints;
let m_gameLoopFrameCount;

// Monitor speed sampling
let m_monitorSampleStartTime = null;
let m_sampleFramesLeft = 100;
let m_monitorStatus = null;

// State relevant to debugging
let m_totalMsElapsed;
let m_numFrames;
let m_maxMsElapsed;

// Exported methods that allow other classes to access the variables in this file

export const GetCurrentPiece = () => {
  return m_currentPiece;
};

export const GetLevel = () => {
  return m_level || GameSettings.getStartingLevel();
};

export const GetLines = () => {
  return m_lines;
};

export const GetHistoryReadIndex = () => {
  return m_historyManager ? m_historyManager.readIndex : 0;
};

export const GetIsPaused = () => {
  return m_isPaused;
};

// Whether the engine's mistake pause is currently active (as opposed to a
// manual pause). Lets the analysis manager tell a validation response for
// the paused move apart from one arriving after the pause was dismissed.
export const GetIsMistakePauseActive = () => {
  return m_engineDidAutoPause != null;
};

// The ghost overlay of the player's misplaced piece, or null when no
// mistake pause is active. The engine panel restores this (instead of
// clearing the overlay) when a top-moves response lands or a hover preview
// ends, so the auto-fetched comparison doesn't wipe the ghost.
export const GetMistakeGhostBoard = () => {
  if (m_engineDidAutoPause == null) {
    return null;
  }
  return m_mistakeGhostBoard;
};

export const G_Restart = function () {
  if (gameStateIsInGame() || m_gameState == GameState.GAME_OVER) {
    if (m_theorySetManager.isLocked()) {
      const gameNum = m_theorySetManager.currentGameNumber;
      const totalGames = m_theorySetManager.targetGames;
      openTheoryConfirmModal({
        type: "restart",
        title: "Restart entire set?",
        message: `You are on Game ${gameNum} of ${totalGames}. Restarting will reset all progress and start over from Game 1.`,
        confirmLabel: "Restart Set",
        onConfirm: () => {
          if (m_aiPlayer) {
            m_aiPlayer.reset();
          }
          startGame();
        },
      });
      return;
    }
    if (m_aiPlayer) {
      m_aiPlayer.reset();
    }
    startGame();
  }
};

export const G_Rewind = function () {
  if (
    (!gameStateIsInGame() && m_gameState !== GameState.GAME_OVER) ||
    m_historyManager.history.length === 0
  ) {
    return;
  }
  const nowMs = window.performance.now();
  const wasGameOver = m_gameState === GameState.GAME_OVER;
  const fromIdx = m_historyManager.readIndex;
  // Manual navigation invalidates any active or queued mistake pause, plus any
  // mistake check still in flight.
  m_pendingMistake = null;
  m_engineDidAutoPause = null;
  m_autoRewindIndex = null;
  if (GameSettings.isTheoryMode()) {
    if (m_isPaused) {
      m_theoryGameLog.recordPauseEnd(nowMs);
      if (m_theorySetManager.isInProgress()) {
        m_theorySetManager.recordPauseEnd(nowMs);
      }
    }
    m_isPaused = false;
  }
  m_engineAnalysisManager.cancelInFlightRateMoveRequest();
  m_historyManager.rewindOnePiece();
  const toIdx = m_historyManager.readIndex;
  if (wasGameOver) {
    m_lastSingleTheorySession = null;
    m_currentSetSubmitted = false;
    if (GameSettings.isTheoryMode()) {
      m_theoryGameLog.reopenFromGameOver(fromIdx, toIdx, nowMs);
    }
    if (m_theorySetManager.isActive()) {
      m_theorySetManager.reopenLastGameFromUndo();
      m_theorySetOverlayMinimized = false;
    }
  } else {
    if (GameSettings.isTheoryMode()) {
      m_theoryGameLog.recordUndo(fromIdx, toIdx, nowMs);
    }
    if (m_theorySetManager.isInProgress()) {
      m_theorySetManager.recordUndo();
    }
  }
  loadSnapshotFromHistory();
  refreshTheorySetUi();
};

export const G_FastForward = function () {
  if (
    (!gameStateIsInGame() && m_gameState !== GameState.GAME_OVER) ||
    m_historyManager.readIndex >= m_historyManager.history.length - 1
  ) {
    return;
  }
  const nowMs = window.performance.now();
  const fromIdx = m_historyManager.readIndex;
  // Manual navigation invalidates any active or queued mistake pause, plus any
  // mistake check still in flight.
  m_pendingMistake = null;
  m_engineDidAutoPause = null;
  m_autoRewindIndex = null;
  if (GameSettings.isTheoryMode()) {
    if (m_isPaused) {
      m_theoryGameLog.recordPauseEnd(nowMs);
      if (m_theorySetManager.isInProgress()) {
        m_theorySetManager.recordPauseEnd(nowMs);
      }
    }
    m_isPaused = false;
  }
  m_engineAnalysisManager.cancelInFlightRateMoveRequest();
  m_historyManager.fastForwardOnePiece();
  const toIdx = m_historyManager.readIndex;
  if (GameSettings.isTheoryMode()) {
    m_theoryGameLog.recordRedo(fromIdx, toIdx, nowMs);
  }
  if (m_theorySetManager.isInProgress()) {
    m_theorySetManager.recordRedo();
  }
  loadSnapshotFromHistory();
  refreshTheorySetUi();
};

export const G_StartPause = function () {
  // Either starts, pauses, or continues after game over
  if (m_gameState == GameState.GAME_OVER) {
    if (m_theorySetManager.isBetweenGames()) {
      startGame({ continuingSet: true });
      return;
    }
    if (m_theorySetManager.isCompleted()) {
      m_theorySetManager.reset();
      m_theorySetOverlayMinimized = false;
    }
    m_lastSingleTheorySession = null;
    m_gameState = GameState.START_SCREEN;
    refreshHeaderText();
    refreshPreGame();
    refreshTheorySetUi();
  } else if (
    m_gameState == GameState.START_SCREEN ||
    m_gameState == GameState.EDIT_STARTING_BOARD ||
    m_gameState == GameState.RANDOM_BOARD
  ) {
    startGame();
  } else if (gameStateIsInGame()) {
    togglePause();
  }
};

export const G_Quit = function (options = {}) {
  if (!options.force && m_theorySetManager.isLocked()) {
    const gameNum = m_theorySetManager.currentGameNumber;
    const totalGames = m_theorySetManager.targetGames;
    openTheoryConfirmModal({
      type: "quit",
      title: "Quit current set?",
      message: `You are on Game ${gameNum} of ${totalGames}. Quitting will discard this set and return to the menu.`,
      confirmLabel: "Quit Set",
      onConfirm: () => G_Quit({ force: true }),
    });
    return;
  }
  console.log("QUIT");
  closeTheoryConfirmModal(false, /* skipTracking */ true);
  if (m_aiPlayer) {
    m_aiPlayer.reset();
  }
  // Drop any mistake state from the abandoned game so it can't leak into the
  // next one.
  m_pendingMistake = null;
  m_engineAnalysisManager.cancelInFlightRateMoveRequest();
  m_engineAnalysisManager.invalidatePrecompute();
  m_isMouseInTheoryPlacementArea = false;
  m_engineAnalysisManager.setPrecomputeBoardHoverDim(false);
  m_autoRewindIndex = null;
  m_engineDidAutoPause = null;
  m_mistakeGhostBoard = null;
  m_theoryModeManager.reset();
  m_theorySetManager.reset();
  m_theoryGameLog.reset();
  m_lastSingleTheorySession = null;
  m_theorySetOverlayMinimized = false;
  hideTheoryUnreachableToast();
  // Quits to menu
  m_gameState = GameState.START_SCREEN;
  resetTheoryPieceTimer();
  refreshHeaderText();
  refreshPreGame();
  refreshTheoryUi();
  refreshTheorySetUi();
};

export const G_PauseForMistake = function (historyIndex, resultBoard) {
  if (m_historyManager.readIndex <= historyIndex) {
    // The post-mistake snapshot doesn't exist yet (the worker beat the end
    // of ARE), so queue the pause until it lands — guaranteeing Ignore
    // always has a forward entry to step to. Fired from updateGameState.
    console.log("QUEUEING PAUSE FOR MISTAKE");
    m_pendingMistake = {
      historyIndex: historyIndex,
      resultBoard: resultBoard,
    };
    return;
  }
  console.log("PAUSING FOR MISTAKE");
  m_isPaused = true;
  // Flag (not data) — the rating banner above the board carries the details.
  m_engineDidAutoPause = true;
  // Rewind to the start of the misplaced piece so the player can retry it.
  // loadSnapshotFromHistory refreshes the header text (and clears any stale
  // preview); then overlay just the misplaced piece as a translucent ghost
  // so the live retry board shows through behind it.
  m_historyManager.rewindToIndex(historyIndex);
  m_autoRewindIndex = historyIndex;
  loadSnapshotFromHistory();
  m_mistakeGhostBoard = diffAgainstBoard(resultBoard, m_board);
  G_SetPreviewBoard(m_mistakeGhostBoard, 0.5, /* greyscale */ true);
  // Automatically fetch the engine's top moves for the rewound position,
  // including the player's move, so the player can compare their placement
  // against the best options (behind the "Auto-analyze after pause" toggle).
  // The board is now back at its pre-placement state, so a GET_TOP_MOVES
  // request targets the right position — the player's resulting board is
  // passed as secondBoard for force-inclusion.
  if (
    resultBoard != null &&
    m_engineAnalysisManager.isAutoAnalyzeAfterPauseEnabled()
  ) {
    // The move-rating banner is waiting on this deeper analysis to confirm
    // (or overturn) the flagged mistake.
    m_engineAnalysisManager.makeRequest(
      /* isRateRequest */ false,
      encodePlayerBoardAfterLineClears(resultBoard),
      /* isMistakeValidation */ true
    );
  }
};

// Encode a post-lock board (lines not yet cleared) the same way rate-move
// secondBoard is encoded: strip full rows and prepend empty rows, so the
// engine can match it against its own resulting boards.
function encodePlayerBoardAfterLineClears(boardAry) {
  let fullRows = 0;
  let boardAfterStr = "";
  for (const row of boardAry) {
    const joinedRow = row.slice(0, 10).join("").replace(/2|3/g, "1");
    if (joinedRow == "1111111111") {
      fullRows++;
    } else {
      boardAfterStr += joinedRow;
    }
  }
  for (let i = 0; i < fullRows; i++) {
    boardAfterStr = "0000000000" + boardAfterStr;
  }
  return boardAfterStr;
}

// Calculate an overlay board containing only the cells where postBoard differs
// from preBoard (i.e. the cells of a just-locked piece — always 4 for a
// legal lock). Everything else is marked TRANSPARENT so the overlay leaves
// those pixels untouched and the board underneath shows through exactly.
function diffAgainstBoard(postBoard, preBoard) {
  const diff = [];
  let numDiffCells = 0;
  for (let r = 0; r < NUM_ROW; r++) {
    diff[r] = [];
    for (let c = 0; c < NUM_COLUMN; c++) {
      if (postBoard[r][c] !== preBoard[r][c]) {
        diff[r][c] = postBoard[r][c];
        numDiffCells += 1;
      } else {
        diff[r][c] = SquareState.TRANSPARENT;
      }
    }
  }
  if (numDiffCells !== 4) {
    console.warn(
      `Expected a 4-cell piece diff, but found ${numDiffCells} cells.`
    );
  }
  return diff;
}

// Line clear stuff

function getFullRows() {
  let fullLines = [];
  for (let r = 0; r < NUM_ROW; r++) {
    let isRowFull = true;
    for (let c = 0; c < NUM_COLUMN; c++) {
      if (m_board[r][c] == SquareState.EMPTY) {
        isRowFull = false;
        break;
      }
    }
    if (isRowFull) {
      fullLines.push(r);
    }
  }
  return fullLines;
}

function getLinesToTransition(levelNum) {
  if (levelNum < 10) {
    // 10 lines per level
    return (levelNum + 1) * 10;
  } else if (levelNum <= 15) {
    // 10 - 15 is all 100 lines
    return 100;
  } else if (levelNum >= 29) {
    // 29 start is 200 lines
    return 200;
  }
  // General case
  return (levelNum - 5) * 10;
}

function removeFullRows() {
  const numLinesCleared = m_linesPendingClear.length;
  for (const r of m_linesPendingClear) {
    m_board.splice(r, 1);
    m_board.splice(0, 0, []);

    // Clear out the very top row (newly shifted into the screen)
    for (let c = 0; c < NUM_COLUMN; c++) {
      m_board[0].push(SquareState.EMPTY);
    }
  }
  m_linesPendingClear = [];

  // Post-line clear processing
  if (numLinesCleared > 0) {
    // Update the lines
    m_lines += numLinesCleared;

    // Update the tetris rate
    if (numLinesCleared == 4) {
      m_tetrisCount += 1;
    }

    // Maybe level transition
    if (
      GameSettings.shouldTransitionEveryLine() ||
      m_lines >= m_nextTransitionLineCount
    ) {
      m_level += 1;

      m_nextTransitionLineCount += 10;
    }

    // Update the score (must be after lines + transition)
    m_pendingPoints += REWARDS[numLinesCleared] * (m_level + 1);

    // Update the board
    m_canvas.drawBoard();
  }
}

function isGameOver() {
  // If the current piece collides with the existing board as it spawns in, you die
  const currentTetromino = m_currentPiece.activeTetromino;
  for (let r = 0; r < currentTetromino.length; r++) {
    for (let c = 0; c < currentTetromino[r].length; c++) {
      if (
        currentTetromino[r][c] &&
        m_board[m_currentPiece.y + r][m_currentPiece.x + c]
      ) {
        return true;
      }
    }
  }
  return false;
}

function getNewPiece() {
  m_currentPiece = m_nextPiece;

  // Piece status is drawn first, since the read index increments when the next
  // piece is selected
  m_nextPiece = new Piece(m_pieceSelector.getNextPiece(), m_board);
}

function resetGameVariables() {
  // Parse the level
  m_level = GameSettings.getStartingLevel();

  // Determine the number of lines till transition
  m_nextTransitionLineCount = GameSettings.shouldTransitionEvery10Lines()
    ? 10
    : getLinesToTransition(m_level);

  // Get the first piece and put it in the next piece slot. Will be bumped to current in getNewPiece()
  m_currentGamePrngSeed = m_pieceSelector.getPrngState();
  m_pieceSelector.generatePieceSequence();

  if (
    (m_gameState != GameState.EDIT_STARTING_BOARD &&
      m_gameState != GameState.RANDOM_BOARD) ||
    m_currentPiece == null ||
    m_nextPiece == null
  ) {
    m_nextPiece = new Piece(m_pieceSelector.getNextPiece(), m_board);
    getNewPiece();
    drawNextBox(m_nextPiece);
  }
  m_canvas.drawPieceStatusDisplay(m_pieceSelector.getStatusDisplay());

  m_score = 0;
  m_tetrisCount = 0;
  m_lines = 0;

  m_isPaused = false;
  m_autoRewindIndex = null;
}

function resetImplementationVariables() {
  // Implementation variables
  m_ARE = 0;
  m_pendingPoints = 0;
  m_lineClearFrames = 0;
  m_linesPendingClear = [];
  m_gravityFrameCount = 0;
  m_gameLoopFrameCount = GameSettings.getFrameSkipCount();
  m_firstPieceDelay = 0;
  m_logicNextTime = 0;
  m_inputManager.resetLocalVariables();

  // Debug variables
  m_totalMsElapsed = 0;
  m_numFrames = 0;
  m_maxMsElapsed = 0;
}

function drawActivePiece() {
  if (!gameStateIsInGame()) {
    return;
  }
  if (GameSettings.isTheoryMode()) {
    if (isTheoryInPreviewPhase()) {
      return;
    }
    // Hide the live cursor/landing ghosts while a mistake pause is active, or
    // while the Adjustment Path SVG overlay is visible and the mouse is outside
    // the playfield (plus its ~1-cell margin).
    if (
      m_engineDidAutoPause == null &&
      (m_isMouseInTheoryPlacementArea ||
        !m_engineAnalysisManager.isPrecomputeOverlayVisible())
    ) {
      m_canvas.drawTheoryGhosts(
        m_currentPiece,
        m_theoryModeManager.getPlacement()
      );
    }
  } else {
    m_canvas.drawCurrentPiece();
  }
}

function getTheoryLookupContext() {
  if (!m_currentPiece) {
    return null;
  }
  return {
    currentPieceId: m_currentPiece.id,
    nextPieceId: m_nextPiece ? m_nextPiece.id : "I",
    level: m_level,
    lines: m_lines,
  };
}

function isTheoryNextBoxHidden() {
  return (
    GameSettings.isTheoryMode() &&
    theoryNextBoxCheckbox != null &&
    !theoryNextBoxCheckbox.checked
  );
}

function getTheoryTimerDurationMs() {
  if (!GameSettings.isTheoryMode() || theoryTimerModeSelect == null) {
    return 0;
  }
  const parsed = parseInt(theoryTimerModeSelect.value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function isTheoryTimedModeEnabled() {
  return getTheoryTimerDurationMs() > 0;
}

function getTheoryPreviewDurationMs() {
  if (!isTheoryNextBoxHidden()) {
    return 0;
  }
  const durationMs = getTheoryTimerDurationMs();
  if (durationMs === 1000) {
    return THEORY_PREVIEW_DURATION_1S_MS;
  }
  if (durationMs === 5000) {
    return THEORY_PREVIEW_DURATION_5S_MS;
  }
  return 0;
}

function getSelectedTheorySetTarget() {
  if (!GameSettings.isTheoryMode() || theorySetModeSelect == null) {
    return 1;
  }
  const parsed = parseInt(theorySetModeSelect.value, 10);
  return parsed === 5 || parsed === 10 ? parsed : 1;
}

function isTheoryConfirmModalOpen() {
  return m_theoryConfirmModalState != null;
}

function resetTheoryPieceThinkTimer(startNow) {
  m_theoryPieceActiveAccumMs = 0;
  m_theoryPieceActiveSinceMs = startNow ? window.performance.now() : null;
}

function pauseTheoryPieceThinkTimer(nowMs) {
  if (m_theoryPieceActiveSinceMs != null) {
    m_theoryPieceActiveAccumMs += Math.max(
      0,
      nowMs - m_theoryPieceActiveSinceMs
    );
    m_theoryPieceActiveSinceMs = null;
  }
}

function resumeTheoryPieceThinkTimer(nowMs) {
  if (
    GameSettings.isTheoryMode() &&
    m_gameState === GameState.RUNNING &&
    !m_isPaused &&
    !isTheoryConfirmModalOpen() &&
    !isTheoryInPreviewPhase() &&
    m_theoryPieceActiveSinceMs == null
  ) {
    m_theoryPieceActiveSinceMs = nowMs;
  }
}

function consumeTheoryPieceThinkMs(nowMs) {
  pauseTheoryPieceThinkTimer(nowMs);
  const elapsed = Math.max(0, Math.round(m_theoryPieceActiveAccumMs));
  m_theoryPieceActiveAccumMs = 0;
  return elapsed;
}

function openTheoryConfirmModal(config) {
  if (!theoryConfirmModal) {
    if (config && typeof config.onConfirm === "function") {
      config.onConfirm();
    }
    return;
  }
  const nowMs = window.performance.now();
  m_theoryConfirmModalState = config;
  m_theoryConfirmModalOpenedAtMs = nowMs;
  pauseTheoryPieceThinkTimer(nowMs);
  if (theoryConfirmTitle) {
    theoryConfirmTitle.textContent = config.title || "Confirm";
  }
  if (theoryConfirmMessage) {
    theoryConfirmMessage.textContent = config.message || "";
  }
  if (theoryConfirmOkBtn) {
    theoryConfirmOkBtn.textContent = config.confirmLabel || "Confirm";
  }
  m_theoryTimerLastTickTime = null;
  theoryConfirmModal.style.display = "flex";
}

function closeTheoryConfirmModal(confirmed, skipTracking = false) {
  const nowMs = window.performance.now();
  const prevState = m_theoryConfirmModalState;
  const openedAtMs = m_theoryConfirmModalOpenedAtMs;
  m_theoryConfirmModalState = null;
  m_theoryConfirmModalOpenedAtMs = null;
  if (theoryConfirmModal) {
    theoryConfirmModal.style.display = "none";
  }
  if (
    !confirmed &&
    !skipTracking &&
    prevState &&
    prevState.type === "restart" &&
    m_theorySetManager.isInProgress()
  ) {
    const modalDur = openedAtMs != null ? Math.max(0, nowMs - openedAtMs) : 0;
    m_theorySetManager.recordRestartCancel();
    m_theoryGameLog.recordRestartCancel(modalDur, nowMs);
  }
  m_theoryTimerLastTickTime = null;
  resumeTheoryPieceThinkTimer(nowMs);
  if (
    document.activeElement &&
    typeof document.activeElement.blur === "function"
  ) {
    document.activeElement.blur();
  }
}

function isBenchmarkIntroModalOpen() {
  return (
    benchmarkIntroModal != null && benchmarkIntroModal.style.display !== "none"
  );
}

function isTheoryLeaderboardModalOpen() {
  return (
    theoryLeaderboardModal != null &&
    theoryLeaderboardModal.style.display !== "none"
  );
}

function openBenchmarkIntroModal() {
  if (benchmarkIntroModal) {
    benchmarkIntroModal.style.display = "flex";
  }
}

function closeBenchmarkIntroModal() {
  if (benchmarkIntroModal) {
    benchmarkIntroModal.style.display = "none";
  }
}

function formatLeaderboardDate(isoStr) {
  if (!isoStr) {
    return "";
  }
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) {
    return String(isoStr).slice(0, 10);
  }
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function setLeaderboardActiveTab(format) {
  m_leaderboardActiveFormat = format === 10 ? 10 : 5;
  if (theoryLbTab5Btn) {
    const active = m_leaderboardActiveFormat === 5;
    theoryLbTab5Btn.classList.toggle("active", active);
    theoryLbTab5Btn.setAttribute("aria-selected", active ? "true" : "false");
  }
  if (theoryLbTab10Btn) {
    const active = m_leaderboardActiveFormat === 10;
    theoryLbTab10Btn.classList.toggle("active", active);
    theoryLbTab10Btn.setAttribute("aria-selected", active ? "true" : "false");
  }
  renderTheoryLeaderboard();
}

function setLeaderboardStatus(text, showTable) {
  if (theoryLeaderboardStatus) {
    theoryLeaderboardStatus.textContent = text || "";
    theoryLeaderboardStatus.style.display = text ? "block" : "none";
  }
  if (theoryLeaderboardTableWrap) {
    theoryLeaderboardTableWrap.style.display = showTable ? "block" : "none";
  }
}

function renderTheoryLeaderboard() {
  if (!m_leaderboardCache) {
    return;
  }
  if (m_leaderboardCache.unconfigured) {
    setLeaderboardStatus(
      "Leaderboard is not connected yet. Deploy docs/leaderboard_apps_script.gs and paste its Web App URL into src/theory_leaderboard.js.",
      false
    );
    return;
  }
  const rows =
    m_leaderboardActiveFormat === 10
      ? m_leaderboardCache.set10
      : m_leaderboardCache.set5;
  if (!rows || rows.length === 0) {
    setLeaderboardStatus(
      `No Set of ${m_leaderboardActiveFormat} scores submitted yet. Be the first!`,
      false
    );
    return;
  }
  setLeaderboardStatus("", true);
  if (!theoryLeaderboardBody) {
    return;
  }
  theoryLeaderboardBody.innerHTML = "";
  rows.forEach((entry, index) => {
    const tr = document.createElement("tr");
    const cells = [
      { text: String(index + 1) },
      { text: entry.player || "Anonymous" },
      { text: Math.round(entry.avgScore || 0).toLocaleString("en-US") },
      { text: formatSetMedianScore(entry.medianScore || 0) },
      { text: formatSetLines(entry.avgLines || 0, true) },
      {
        text: entry.flags || "clean",
        cls: "lb-flags-cell",
        title: entry.flags || "clean",
      },
      { text: formatLeaderboardDate(entry.timestamp), cls: "lb-date-cell" },
    ];
    for (const c of cells) {
      const td = document.createElement("td");
      td.textContent = c.text;
      if (c.cls) {
        td.className = c.cls;
      }
      if (c.title) {
        td.title = c.title;
      }
      tr.appendChild(td);
    }
    theoryLeaderboardBody.appendChild(tr);
  });
}

async function loadTheoryLeaderboard(forceRefresh = false) {
  if (m_leaderboardCache && !forceRefresh && !m_leaderboardCache.unconfigured) {
    renderTheoryLeaderboard();
    return;
  }
  setLeaderboardStatus("Loading leaderboard...", false);
  try {
    m_leaderboardCache = await fetchLeaderboard();
    renderTheoryLeaderboard();
  } catch (err) {
    setLeaderboardStatus(
      `Failed to load leaderboard (${
        err && err.message ? err.message : "network error"
      }).`,
      false
    );
  }
}

function openTheoryLeaderboardModal(defaultFormat) {
  if (!theoryLeaderboardModal) {
    return;
  }
  closeBenchmarkIntroModal();
  if (defaultFormat === 5 || defaultFormat === 10) {
    m_leaderboardActiveFormat = defaultFormat;
  }
  theoryLeaderboardModal.style.display = "flex";
  setLeaderboardActiveTab(m_leaderboardActiveFormat);
  loadTheoryLeaderboard(/* forceRefresh */ true);
}

function closeTheoryLeaderboardModal() {
  if (theoryLeaderboardModal) {
    theoryLeaderboardModal.style.display = "none";
  }
}

function startStackingBenchmark(numGames) {
  closeBenchmarkIntroModal();
  GameSettingsUi.loadPreset(STACKING_BENCHMARK_PRESET);
  deselectAllPresets();
  const benchBtn = document.getElementById("preset-stacking-benchmark");
  if (benchBtn) {
    benchBtn.classList.add("selected");
  }
  if (theoryTapSpeedSelect) {
    theoryTapSpeedSelect.value = OFFICIAL_BENCHMARK_SETTINGS.inputFrameTimeline;
    m_theoryModeManager.setInputFrameTimeline(theoryTapSpeedSelect.value);
  }
  if (theoryNextBoxCheckbox) {
    theoryNextBoxCheckbox.checked = false;
  }
  if (theoryTimerModeSelect) {
    theoryTimerModeSelect.value = String(
      OFFICIAL_BENCHMARK_SETTINGS.timerDurationMs
    );
  }
  if (theorySetModeSelect) {
    theorySetModeSelect.value = String(numGames === 10 ? 10 : 5);
  }
  const prefs = getUiPrefs();
  prefs.theoryTapSpeed = OFFICIAL_BENCHMARK_SETTINGS.inputFrameTimeline;
  prefs.theoryNextBoxEnabled = false;
  prefs.theoryTimedModeEnabled = true;
  prefs.theoryTimerDurationMs = String(
    OFFICIAL_BENCHMARK_SETTINGS.timerDurationMs
  );
  prefs.theorySetMode = String(numGames === 10 ? 10 : 5);
  saveUiPrefs(prefs);
  m_theorySetManager.reset();
  refreshTheoryUi();
  refreshTheorySetUi();
  startGame();
}

function setLeaderboardSubmitStatus(text, kind) {
  if (!theoryLeaderboardSubmitStatus) {
    return;
  }
  theoryLeaderboardSubmitStatus.textContent = text;
  theoryLeaderboardSubmitStatus.classList.remove("is-error", "is-success");
  if (kind === "error") {
    theoryLeaderboardSubmitStatus.classList.add("is-error");
  } else if (kind === "success") {
    theoryLeaderboardSubmitStatus.classList.add("is-success");
  }
}

async function handleSubmitBenchmarkScore() {
  if (m_leaderboardSubmitting || m_currentSetSubmitted) {
    return;
  }
  const session = m_theorySetManager.isCompleted()
    ? m_theorySetManager.exportSession()
    : null;
  if (!session || !isOfficialBenchmarkSession(session)) {
    return;
  }
  const playerName = theoryLeaderboardNameInput
    ? theoryLeaderboardNameInput.value.trim()
    : "";
  if (!playerName) {
    setLeaderboardSubmitStatus("Enter a name to submit.", "error");
    if (theoryLeaderboardNameInput) {
      theoryLeaderboardNameInput.focus();
    }
    return;
  }
  if (isInappropriatePlayerName(playerName)) {
    setLeaderboardSubmitStatus("Please choose a different name.", "error");
    if (theoryLeaderboardNameInput) {
      theoryLeaderboardNameInput.focus();
    }
    return;
  }

  const prefs = getUiPrefs();
  prefs.leaderboardPlayerName = playerName;
  saveUiPrefs(prefs);

  m_leaderboardSubmitting = true;
  if (theoryLeaderboardSubmitBtn) {
    theoryLeaderboardSubmitBtn.disabled = true;
    theoryLeaderboardSubmitBtn.textContent = "Submitting...";
  }
  setLeaderboardSubmitStatus("Downloading replay log and submitting...", null);

  try {
    const result = await submitBenchmarkScore(session, playerName);
    if (result.ok) {
      m_currentSetSubmitted = true;
      m_leaderboardCache = null;
      if (theoryLeaderboardSubmitBtn) {
        theoryLeaderboardSubmitBtn.disabled = true;
        theoryLeaderboardSubmitBtn.textContent = "Submitted!";
      }
      if (theoryLeaderboardNameInput) {
        theoryLeaderboardNameInput.disabled = true;
      }
      setLeaderboardSubmitStatus(result.message, "success");
    } else {
      if (theoryLeaderboardSubmitBtn) {
        theoryLeaderboardSubmitBtn.disabled = false;
        theoryLeaderboardSubmitBtn.textContent = "Submit Score";
      }
      setLeaderboardSubmitStatus(result.message, null);
    }
  } catch (err) {
    if (theoryLeaderboardSubmitBtn) {
      theoryLeaderboardSubmitBtn.disabled = false;
      theoryLeaderboardSubmitBtn.textContent = "Submit Score";
    }
    setLeaderboardSubmitStatus(
      `Replay log downloaded, but submission failed: ${
        err && err.message ? err.message : "network error"
      }`,
      "error"
    );
  } finally {
    m_leaderboardSubmitting = false;
  }
}

export function G_HandleTheoryConfirmModalKeyDown(event) {
  if (isTheoryConfirmModalOpen()) {
    event.preventDefault();
    if (event.key === "Escape") {
      closeTheoryConfirmModal(false);
    } else if (event.key === "Enter") {
      const onConfirm = m_theoryConfirmModalState.onConfirm;
      closeTheoryConfirmModal(true);
      if (typeof onConfirm === "function") {
        onConfirm();
      }
    }
    return true;
  }
  if (isBenchmarkIntroModalOpen()) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeBenchmarkIntroModal();
    }
    return true;
  }
  if (isTheoryLeaderboardModalOpen()) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeTheoryLeaderboardModal();
    }
    return true;
  }
  return false;
}

function formatSetAvgScore(val) {
  return Math.round(val).toLocaleString("en-US");
}

function formatSetMedianScore(val) {
  if (Math.abs(val - Math.round(val)) < 1e-6) {
    return Math.round(val).toLocaleString("en-US");
  }
  return val.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function formatSetLines(val, forceDecimal) {
  if (forceDecimal) {
    return val.toFixed(1);
  }
  if (Math.abs(val - Math.round(val)) < 1e-6) {
    return String(Math.round(val));
  }
  return val.toFixed(1);
}

function captureTheorySetSettings() {
  const selectedTapOption =
    theoryTapSpeedSelect && theoryTapSpeedSelect.selectedOptions[0]
      ? theoryTapSpeedSelect.selectedOptions[0].textContent
      : "Unlimited";
  return {
    startingLevel: GameSettings.getStartingLevel(),
    inputFrameTimeline: theoryTapSpeedSelect ? theoryTapSpeedSelect.value : "",
    tapSpeedLabel: selectedTapOption,
    nextBoxEnabled: Boolean(
      theoryNextBoxCheckbox && theoryNextBoxCheckbox.checked
    ),
    timerDurationMs: getTheoryTimerDurationMs(),
    droughtMode: GameSettings.shouldReduceLongBars(),
    transition10Lines: GameSettings.shouldTransitionEvery10Lines(),
    useFaithfulNesRng: m_pieceSelector.useFaithfulNesRng,
  };
}

function formatTheorySetMeta(settings) {
  if (!settings) {
    return "";
  }
  const parts = [`Level ${settings.startingLevel}`];
  if (settings.tapSpeedLabel) {
    parts.push(settings.tapSpeedLabel);
  }
  if (settings.timerDurationMs > 0) {
    parts.push(`${settings.timerDurationMs / 1000}s Timed`);
    if (settings.nextBoxEnabled) {
      parts.push("Next Box");
    }
  } else {
    parts.push("Untimed");
    parts.push(settings.nextBoxEnabled ? "Next Box" : "No Next Box");
  }
  return parts.join(" \u2022 ");
}

function syncTheorySetLocks() {
  const locked = m_theorySetManager.isLocked();
  if (theoryTapSpeedSelect) {
    theoryTapSpeedSelect.disabled = locked;
  }
  if (theoryNextBoxCheckbox) {
    theoryNextBoxCheckbox.disabled = locked;
  }
  if (theoryTimerModeSelect) {
    theoryTimerModeSelect.disabled = locked;
  }
  if (theorySetModeSelect) {
    theorySetModeSelect.disabled = locked;
  }
  GameSettingsUi.setGameplaySettingsLocked(locked);
  setRightDrawerLocked(locked);
  if (locked) {
    m_engineAnalysisManager.cancelInFlightRateMoveRequest();
    m_engineAnalysisManager.invalidatePrecompute();
    m_engineAnalysisManager.clearMoveRating();
    if (m_aiPlayer) {
      m_aiPlayer.reset();
    }
  }
}

function getExportableTheorySession() {
  if (m_theorySetManager.isCompleted()) {
    return m_theorySetManager.exportSession();
  }
  if (
    m_gameState === GameState.GAME_OVER &&
    m_lastSingleTheorySession != null
  ) {
    return m_lastSingleTheorySession;
  }
  return null;
}

function downloadCurrentTheoryLog() {
  const session = getExportableTheorySession();
  if (!session) {
    return;
  }
  const text = buildTheoryLogFileText(session);
  const filename = buildTheoryLogFilename(session);
  triggerTextFileDownload(filename, text);
}

function copyTextToClipboard(text) {
  if (
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    return navigator.clipboard.writeText(text).catch(() => {
      fallbackCopyText(text);
    });
  }
  fallbackCopyText(text);
  return Promise.resolve();
}

function fallbackCopyText(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  try {
    document.execCommand("copy");
  } catch (err) {
    console.warn("Clipboard copy failed:", err);
  }
  document.body.removeChild(ta);
}

function copyCurrentTheorySummary(buttonEl) {
  const session = getExportableTheorySession();
  if (!session) {
    return;
  }
  const summary = buildTheorySummaryText(session);
  copyTextToClipboard(summary).then(() => {
    if (!buttonEl) {
      return;
    }
    const orig = buttonEl.dataset.origLabel || buttonEl.textContent;
    buttonEl.dataset.origLabel = orig;
    buttonEl.textContent = "Copied!";
    window.setTimeout(() => {
      buttonEl.textContent = orig;
    }, 1500);
  });
}

function refreshTheorySetUi() {
  syncTheorySetLocks();
  const isSetActive = m_theorySetManager.isActive();
  if (!isSetActive) {
    if (theorySetOverlay) {
      theorySetOverlay.style.display = "none";
    }
    const showSingleGameOverBar =
      GameSettings.isTheoryMode() &&
      m_gameState === GameState.GAME_OVER &&
      m_lastSingleTheorySession != null;
    if (theorySetStatusBar) {
      theorySetStatusBar.style.display = showSingleGameOverBar
        ? "flex"
        : "none";
    }
    if (theorySetShowSummaryBtn) {
      theorySetShowSummaryBtn.style.display = "none";
    }
    if (theorySingleDownloadLogBtn) {
      theorySingleDownloadLogBtn.style.display = showSingleGameOverBar
        ? "inline-block"
        : "none";
    }
    if (theorySingleCopySummaryBtn) {
      theorySingleCopySummaryBtn.style.display = showSingleGameOverBar
        ? "inline-block"
        : "none";
    }
    if (showSingleGameOverBar) {
      const g = m_lastSingleTheorySession.games[0];
      if (theorySetProgressBadge) {
        theorySetProgressBadge.textContent = "Game Complete";
      }
      if (theorySetLiveStats && g) {
        theorySetLiveStats.textContent = `${g.score.toLocaleString("en-US")} (${
          g.lines
        } L)`;
      }
    }
    return;
  }

  if (theorySingleDownloadLogBtn) {
    theorySingleDownloadLogBtn.style.display = "none";
  }
  if (theorySingleCopySummaryBtn) {
    theorySingleCopySummaryBtn.style.display = "none";
  }

  const stats = m_theorySetManager.getSummaryStats();
  const isBetween = m_theorySetManager.isBetweenGames();
  const isCompleted = m_theorySetManager.isCompleted();

  if (theorySetStatusBar) {
    theorySetStatusBar.style.display = "flex";
  }
  if (theorySetProgressBadge) {
    if (isCompleted) {
      theorySetProgressBadge.textContent = `Set of ${stats.targetGames} Complete`;
    } else if (isBetween) {
      theorySetProgressBadge.textContent = `Set of ${stats.targetGames} \u2014 ${stats.completedCount}/${stats.targetGames} Done`;
    } else {
      theorySetProgressBadge.textContent = `Game ${m_theorySetManager.currentGameNumber} / ${stats.targetGames}`;
    }
  }
  if (theorySetLiveStats) {
    if (stats.completedCount > 0) {
      theorySetLiveStats.textContent = `Avg ${formatSetAvgScore(
        stats.avgScore
      )} (${formatSetLines(
        stats.avgLines,
        true
      )} L) \u2022 Med ${formatSetMedianScore(
        stats.medianScore
      )} (${formatSetLines(stats.medianLines, false)} L)`;
    } else {
      theorySetLiveStats.textContent = `Set of ${stats.targetGames}`;
    }
  }
  if (theorySetShowSummaryBtn) {
    theorySetShowSummaryBtn.style.display =
      m_gameState === GameState.GAME_OVER &&
      (isBetween || isCompleted) &&
      m_theorySetOverlayMinimized
        ? "inline-block"
        : "none";
  }

  const showOverlay =
    m_gameState === GameState.GAME_OVER &&
    (isBetween || isCompleted) &&
    !m_theorySetOverlayMinimized;
  if (!theorySetOverlay) {
    return;
  }
  theorySetOverlay.style.display = showOverlay ? "flex" : "none";
  if (!showOverlay) {
    return;
  }

  if (theorySetOverlayTitle) {
    theorySetOverlayTitle.textContent = isCompleted
      ? `Set of ${stats.targetGames} Complete!`
      : `Game ${stats.completedCount} of ${stats.targetGames} Complete`;
  }
  if (theorySetOverlayMeta) {
    theorySetOverlayMeta.textContent = formatTheorySetMeta(
      m_theorySetManager.settings
    );
  }
  if (theorySetAvgScore) {
    theorySetAvgScore.textContent = formatSetAvgScore(stats.avgScore);
  }
  if (theorySetMedScore) {
    theorySetMedScore.textContent = formatSetMedianScore(stats.medianScore);
  }
  if (theorySetAvgLines) {
    theorySetAvgLines.textContent = formatSetLines(stats.avgLines, true);
  }
  if (theorySetMedLines) {
    theorySetMedLines.textContent = formatSetLines(stats.medianLines, false);
  }

  if (theorySetGamesBody) {
    theorySetGamesBody.innerHTML = "";
    for (let i = 0; i < stats.targetGames; i++) {
      const tr = document.createElement("tr");
      const record = m_theorySetManager.completedGames[i];
      if (record) {
        if (isBetween && i === stats.completedCount - 1) {
          tr.classList.add("theory-set-row-latest");
        }
        const cells = [
          `#${record.gameNumber}`,
          record.score.toLocaleString("en-US"),
          String(record.lines),
          String(record.endLevel),
          `${record.tetrisRate}%`,
        ];
        for (const text of cells) {
          const td = document.createElement("td");
          td.textContent = text;
          tr.appendChild(td);
        }
      } else {
        tr.classList.add("theory-set-row-pending");
        const cells = [`#${i + 1}`, "\u2014", "\u2014", "\u2014", "\u2014"];
        for (const text of cells) {
          const td = document.createElement("td");
          td.textContent = text;
          tr.appendChild(td);
        }
      }
      theorySetGamesBody.appendChild(tr);
    }
  }

  if (theoryLeaderboardSubmitBox) {
    const showSubmit =
      isCompleted &&
      isOfficialBenchmarkSession(m_theorySetManager.exportSession());
    theoryLeaderboardSubmitBox.style.display = showSubmit ? "flex" : "none";
    if (showSubmit) {
      if (theoryLeaderboardNameInput) {
        if (!theoryLeaderboardNameInput.value) {
          const savedName = getUiPrefs().leaderboardPlayerName;
          if (savedName) {
            theoryLeaderboardNameInput.value = savedName;
          }
        }
        theoryLeaderboardNameInput.disabled =
          m_currentSetSubmitted || m_leaderboardSubmitting;
      }
      if (theoryLeaderboardSubmitBtn) {
        theoryLeaderboardSubmitBtn.disabled =
          m_currentSetSubmitted || m_leaderboardSubmitting;
        theoryLeaderboardSubmitBtn.textContent = m_currentSetSubmitted
          ? "Submitted!"
          : m_leaderboardSubmitting
          ? "Submitting..."
          : "Submit Score";
      }
      if (!m_currentSetSubmitted && !m_leaderboardSubmitting) {
        setLeaderboardSubmitStatus(
          "Submitting also downloads your replay log for verification.",
          null
        );
      }
    }
  }
  if (theorySetExportActions) {
    theorySetExportActions.style.display = isCompleted ? "flex" : "none";
  }
  if (theorySetNextBtn) {
    theorySetNextBtn.textContent = isCompleted
      ? "New Set"
      : `Next Game (${stats.completedCount + 1}/${stats.targetGames})`;
  }
  if (theorySetRestartBtn) {
    theorySetRestartBtn.style.display = isBetween ? "inline-block" : "none";
  }
  if (theorySetQuitBtn) {
    theorySetQuitBtn.textContent = isCompleted
      ? "Back to Menu"
      : "Quit to Menu";
  }
  if (theorySetHint) {
    theorySetHint.textContent = isCompleted
      ? "Press R for a new set \u2022 Enter for menu"
      : "Press Enter for next game \u2022 R to restart set";
  }
}

function isTheoryInPreviewPhase() {
  return (
    isTheoryTimedModeEnabled() &&
    m_theoryTimerPhase === "preview" &&
    m_gameState === GameState.RUNNING
  );
}

function refreshTheoryTimerDisplay() {
  const durationMs = getTheoryTimerDurationMs();
  const timedEnabled = durationMs > 0;
  const showBar = timedEnabled && gameStateIsInGame();
  // During the 400ms preview phase, show full duration / 100% bar without exposing
  // the preview countdown in the UI.
  const displayMs =
    m_theoryTimerPhase === "preview"
      ? durationMs
      : m_theoryPieceTimerRemainingMs;
  if (theoryTimerReadout) {
    theoryTimerReadout.style.display = showBar ? "inline" : "none";
    theoryTimerReadout.textContent = `${(Math.max(0, displayMs) / 1000).toFixed(
      1
    )}s`;
  }
  if (theoryTimerBarTrack) {
    theoryTimerBarTrack.style.display = showBar ? "block" : "none";
  }
  if (theoryTimerBarFill) {
    const frac =
      durationMs > 0 ? Math.max(0, Math.min(1, displayMs / durationMs)) : 0;
    theoryTimerBarFill.style.width = `${frac * 100}%`;
    if (frac <= 0.25) {
      theoryTimerBarFill.style.background = "#ff5a52";
    } else if (frac <= 0.5) {
      theoryTimerBarFill.style.background = "#e08e3c";
    } else {
      theoryTimerBarFill.style.background = "#4fc176";
    }
  }
}

function resetTheoryPieceTimer() {
  const durationMs = getTheoryTimerDurationMs();
  const previewDurationMs = getTheoryPreviewDurationMs();
  if (previewDurationMs > 0 && gameStateIsInGame()) {
    m_theoryTimerPhase = "preview";
    m_theoryPieceTimerRemainingMs = previewDurationMs;
    resetTheoryPieceThinkTimer(false);
  } else {
    m_theoryTimerPhase = "active";
    m_theoryPieceTimerRemainingMs = durationMs;
    resetTheoryPieceThinkTimer(gameStateIsInGame());
  }
  m_theoryTimerLastTickTime = null;
  refreshTheoryTimerDisplay();
  drawNextBox(gameStateIsInGame() ? m_nextPiece : null);
}

function expireTheoryPieceTimer() {
  hideTheoryUnreachableToast();
  const targetPlacement =
    m_theoryModeManager.hasMouseMoved() &&
    m_theoryModeManager.hasValidPlacement()
      ? m_theoryModeManager.getPlacement()
      : m_theoryModeManager.getSpawnDropPlacement(m_currentPiece);
  if (targetPlacement) {
    placeTheoryPiece(targetPlacement, /* isTimeout */ true);
  } else {
    triggerGameOver();
  }
}

function tickTheoryTimer() {
  if (
    !isTheoryTimedModeEnabled() ||
    m_isPaused ||
    isTheoryConfirmModalOpen() ||
    m_gameState !== GameState.RUNNING
  ) {
    m_theoryTimerLastTickTime = null;
    return;
  }
  const now = window.performance.now();
  if (m_theoryTimerLastTickTime == null) {
    m_theoryTimerLastTickTime = now;
    return;
  }
  const dt = Math.max(0, now - m_theoryTimerLastTickTime);
  m_theoryTimerLastTickTime = now;
  m_theoryPieceTimerRemainingMs = Math.max(
    0,
    m_theoryPieceTimerRemainingMs - dt
  );
  if (m_theoryTimerPhase === "preview") {
    if (m_theoryPieceTimerRemainingMs <= 0) {
      m_theoryTimerPhase = "active";
      m_theoryPieceTimerRemainingMs = getTheoryTimerDurationMs();
      resetTheoryPieceThinkTimer(true);
      drawNextBox(m_nextPiece);
      m_theoryModeManager.recomputePlacement(m_currentPiece);
      refreshTheoryTimerDisplay();
    }
    return;
  }
  refreshTheoryTimerDisplay();
  if (m_theoryPieceTimerRemainingMs <= 0) {
    expireTheoryPieceTimer();
  }
}

function refreshTheoryUi() {
  const isTheory = GameSettings.isTheoryMode();
  if (controlsMovePieces) {
    controlsMovePieces.style.display = isTheory ? "none" : "";
  }
  if (controlsMouseLabel) {
    controlsMouseLabel.innerText = isTheory ? "Place pieces" : "Edit board";
  }
  if (controlsTheoryLock) {
    controlsTheoryLock.style.display = isTheory ? "" : "none";
  }
  if (theoryModeSettingsBar) {
    theoryModeSettingsBar.style.display = isTheory ? "flex" : "none";
  }
  if (!isTheory) {
    hideTheoryUnreachableToast();
  }
  drawNextBox(gameStateIsInGame() ? m_nextPiece : null);
  refreshTheoryTimerDisplay();
}

function hideTheoryUnreachableToast() {
  if (m_theoryToastTimerId != null) {
    window.clearTimeout(m_theoryToastTimerId);
    m_theoryToastTimerId = null;
  }
  if (theoryUnreachableToast) {
    theoryUnreachableToast.classList.remove("visible");
  }
}

function showTheoryUnreachableToast(clientX, clientY) {
  if (!theoryUnreachableToast) {
    return;
  }
  if (m_theoryToastTimerId != null) {
    window.clearTimeout(m_theoryToastTimerId);
  }
  const toastWidth = theoryUnreachableToast.offsetWidth || 260;
  const toastHeight = theoryUnreachableToast.offsetHeight || 28;
  const x = Math.max(
    8,
    Math.min(clientX + 12, window.innerWidth - toastWidth - 8)
  );
  const y = Math.max(
    8,
    Math.min(clientY - toastHeight - 10, window.innerHeight - toastHeight - 8)
  );
  theoryUnreachableToast.style.left = `${x}px`;
  theoryUnreachableToast.style.top = `${y}px`;
  theoryUnreachableToast.classList.add("visible");
  m_theoryToastTimerId = window.setTimeout(() => {
    theoryUnreachableToast.classList.remove("visible");
    m_theoryToastTimerId = null;
  }, 1600);
}

function startGame(options = {}) {
  closeTheoryConfirmModal(false, /* skipTracking */ true);
  closeBenchmarkIntroModal();
  closeTheoryLeaderboardModal();
  m_theorySetOverlayMinimized = false;
  m_currentSetSubmitted = false;
  m_leaderboardSubmitting = false;

  if (options.continuingSet && m_theorySetManager.isBetweenGames()) {
    m_theorySetManager.startNextGame();
  } else if (GameSettings.isTheoryMode() && getSelectedTheorySetTarget() > 1) {
    m_theorySetManager.startNewSet(
      getSelectedTheorySetTarget(),
      captureTheorySetSettings()
    );
  } else {
    m_theorySetManager.reset();
  }

  // Generate the starting board based on the desired starting board type
  switch (GameSettings.getStartingBoardType()) {
    case StartingBoardType.EMPTY:
      m_boardGenerator.loadEmptyBoard();
      break;

    case StartingBoardType.DIG_PRACTICE:
      m_boardGenerator.loadDigBoard();
      break;

    case StartingBoardType.CUSTOM:
      if (
        m_gameState == GameState.EDIT_STARTING_BOARD ||
        m_gameState == GameState.RANDOM_BOARD
      ) {
        // do nothing, since there's already a board there
      } else {
        m_boardGenerator.loadEmptyBoard();
      }
      break;
  }

  // Reset game values
  resetGameVariables();
  resetImplementationVariables();
  // A new game gets a fresh history; stale snapshots (and any mistake state
  // pointing at them) must not leak across games.
  m_historyManager.resetHistory();
  m_pendingMistake = null;
  m_mistakeGhostBoard = null;
  m_engineAnalysisManager.cancelInFlightRateMoveRequest();
  m_engineAnalysisManager.invalidatePrecompute();
  m_isMouseInTheoryPlacementArea = false;
  m_engineAnalysisManager.setPrecomputeBoardHoverDim(false);
  saveSnapshotToHistory();

  if (GameSettings.isTheoryMode()) {
    m_firstPieceDelay = 0;
    m_gameState = GameState.RUNNING;
    m_theoryModeManager.clearHover();
    m_lastSingleTheorySession = null;
    m_currentTheoryGameSettings = captureTheorySetSettings();
    if (m_theorySetManager.isActive()) {
      m_theorySetManager.setInitialSeed(m_currentGamePrngSeed);
    }
    m_theoryGameLog.startGame({
      gameNumber: m_theorySetManager.isActive()
        ? m_theorySetManager.currentGameNumber
        : 1,
      prngSeed: m_currentGamePrngSeed,
      customPrefix: GameSettings.getPieceSequence(),
      startLevel: m_level,
      startPerfMs: window.performance.now(),
    });
  } else {
    m_theoryGameLog.reset();
    m_lastSingleTheorySession = null;
    // Start the game in the first piece state
    m_firstPieceDelay = 90; // Extra delay for first piece
    m_gameState = GameState.FIRST_PIECE;
  }

  if (m_aiPlayer) {
    m_aiPlayer.onGameStart(m_currentPiece.id, m_level, m_lines);
  }

  // Refresh UI
  document.activeElement.blur();
  G_ClearPreviewBoard();
  m_canvas.drawBoard();
  refreshHeaderText();
  refreshScoreHUD();
  refreshStats();
  refreshPreGame();
  refreshTheoryUi();
  refreshTheorySetUi();
  if (GameSettings.isTheoryMode()) {
    resetTheoryPieceTimer();
    m_theoryModeManager.onNewPiece(m_currentPiece, getTheoryLookupContext());
  }
  drawActivePiece();
  m_engineAnalysisManager.maybeAutoCalculateAdjustmentPath();
}

function triggerGameOver() {
  closeTheoryConfirmModal(false, /* skipTracking */ true);
  if (m_aiPlayer) {
    m_aiPlayer.reset();
  }
  // A queued mistake pause is meaningless on a dead game.
  m_pendingMistake = null;
  // Same for any in-flight mistake check or pending rating banner.
  m_engineAnalysisManager.cancelInFlightRateMoveRequest();
  m_theoryModeManager.reset();
  hideTheoryUnreachableToast();
  const nowMs = window.performance.now();
  pauseTheoryPieceThinkTimer(nowMs);
  let finishedLogRecord = null;
  if (GameSettings.isTheoryMode() && m_theoryGameLog.active) {
    finishedLogRecord = m_theoryGameLog.finishGame({
      score: m_score,
      lines: m_lines,
      tetrisCount: m_tetrisCount,
      endLevel: m_level,
      pieceCount: Math.max(0, m_historyManager.readIndex),
      topoutPieceId: m_currentPiece ? m_currentPiece.id : "?",
      nextPieceId: m_nextPiece ? m_nextPiece.id : "?",
      boardHex: encodeBoardOccupancyHex(m_board),
      nowPerfMs: nowMs,
    });
  }
  if (m_theorySetManager.isInProgress()) {
    m_theorySetManager.recordGameFinished(
      finishedLogRecord || {
        score: m_score,
        lines: m_lines,
        tetrisCount: m_tetrisCount,
        endLevel: m_level,
      },
      nowMs
    );
    m_theorySetOverlayMinimized = false;
  } else if (finishedLogRecord != null) {
    m_lastSingleTheorySession = {
      targetGames: 1,
      setSeed: finishedLogRecord.prngSeed,
      startedAt: finishedLogRecord.startedAt,
      completedAt: finishedLogRecord.completedAt,
      settings: m_currentTheoryGameSettings || captureTheorySetSettings(),
      games: [finishedLogRecord],
      stats: {
        completedCount: 1,
        targetGames: 1,
        avgScore: finishedLogRecord.score,
        medianScore: finishedLogRecord.score,
        avgLines: finishedLogRecord.lines,
        medianLines: finishedLogRecord.lines,
        totalFlags: finishedLogRecord.flags,
      },
    };
  }
  m_gameState = GameState.GAME_OVER;
  resetTheoryPieceTimer();
  refreshPreGame();
  refreshHeaderText();
  refreshTheorySetUi();
  m_canvas.drawBoard();
}

function finishTurnAndSpawnNextPiece() {
  // Add pending score to score total and refresh score UI
  m_score += m_pendingPoints;
  m_pendingPoints = 0;
  refreshScoreHUD();

  saveSnapshotToHistory();

  if (
    GameSettings.isTheoryMode() &&
    m_theoryGameLog.active &&
    m_historyManager.readIndex > 0 &&
    m_historyManager.readIndex % 50 === 0
  ) {
    m_theoryGameLog.recordBoardCheckpoint(
      m_historyManager.readIndex,
      encodeBoardOccupancyHex(m_board)
    );
  }

  // Draw the next piece, since it's the end of ARE (and that's how NES does it)
  drawNextBox(m_nextPiece);
  m_canvas.drawPieceStatusDisplay(m_pieceSelector.getStatusDisplay());

  // Checked here because the game over condition depends on the newly spawned piece
  if (isGameOver()) {
    triggerGameOver();

    // debugging
    console.log(
      "Average:",
      (m_totalMsElapsed / m_numFrames).toFixed(3),
      "Max:",
      m_maxMsElapsed.toFixed(3)
    );
  } else {
    m_gameState = GameState.RUNNING;
    if (GameSettings.isTheoryMode()) {
      resetTheoryPieceTimer();
      m_theoryModeManager.onNewPiece(m_currentPiece, getTheoryLookupContext());
    }
    drawActivePiece();
    m_engineAnalysisManager.maybeAutoCalculateAdjustmentPath();
    // Fire any mistake pause that was queued while waiting for this
    // snapshot — its forward history entry is guaranteed to exist now.
    if (m_pendingMistake != null) {
      const pending = m_pendingMistake;
      m_pendingMistake = null;
      G_PauseForMistake(pending.historyIndex, pending.resultBoard);
    }
  }
}

/** Progress the game state, and perform any other updates that occur on
 * particular game state transitions
 * */
function updateGameState() {
  // FIRST PIECE -> RUNNING
  if (m_gameState == GameState.FIRST_PIECE && m_firstPieceDelay == 0) {
    m_gameState = GameState.RUNNING;
  }
  // LINE CLEAR -> ARE
  else if (m_gameState == GameState.LINE_CLEAR && m_lineClearFrames == 0) {
    m_gameState = GameState.ARE;
  }
  // ARE -> RUNNING
  else if (m_gameState == GameState.ARE && m_ARE == 0) {
    finishTurnAndSpawnNextPiece();
  } else if (m_gameState == GameState.RUNNING) {
    // RUNNING -> LINE CLEAR
    if (m_lineClearFrames > 0) {
      m_gameState = GameState.LINE_CLEAR;
    }
    // RUNNING -> ARE
    else if (m_ARE > 0) {
      m_gameState = GameState.ARE;
    }
  }
  // Otherwise, unchanged.
}

// Main implementation game logic, triggered by gameLoop()
function runOneFrame() {
  // If paused, skip the game logic below. Last-tick button memory is still
  // shifted at the end, so unpausing doesn't replay holds as new presses.
  if (!m_isPaused && !isTheoryConfirmModalOpen()) {
    switch (m_gameState) {
      case GameState.FIRST_PIECE:
        // Waiting for first piece
        m_firstPieceDelay -= 1;

        // Allow piece movement during first piece
        if (m_aiPlayer && m_aiPlayer.isEnabled()) {
          m_aiPlayer.handleFrame();
        } else {
          m_inputManager.handleInputsThisFrame();
        }
        break;

      case GameState.LINE_CLEAR:
        // Still animating line clear (rendering is handled in renderScene()
        // so this stays a pure logic tick for frame-perfect timing).
        m_lineClearFrames -= 1;
        if (m_lineClearFrames == 0) {
          // Clear the lines for real and shift stuff down
          removeFullRows();
        }
        break;

      case GameState.ARE:
        // Waiting for next piece
        m_ARE -= 1;
        break;

      case GameState.RUNNING:
        // Handle inputs
        if (m_aiPlayer && m_aiPlayer.isEnabled()) {
          m_aiPlayer.handleFrame();
        } else if (GameSettings.isTheoryMode()) {
          // No piece gravity or polled d-pad inputs in Theory Mode.
          tickTheoryTimer();
          break;
        } else {
          m_inputManager.handleInputsThisFrame();
        }

        // Handle gravity
        if (m_inputManager.getIsSoftDropping()) {
          // Reset gravity for if they stop soft dropping
          m_gravityFrameCount = 0;
        } else {
          // Increment gravity and shift down if appropriate
          m_gravityFrameCount += 1;

          // Move the piece down when appropriate
          if (m_gravityFrameCount >= GetGravity(m_level)) {
            G_MoveCurrentPieceDown();
            m_gravityFrameCount = 0;
          }
        }

        break;
    }

    updateGameState();
  }

  // Single place where last-tick button memory shifts forward, every tick in
  // every state (playing, ARE, LINE_CLEAR, paused, AI). Holding through a
  // delay therefore still counts as holding on spawn and keeps DAS charged.
  m_inputManager.markHeldButtonsAsSeen();
}

// Logic runs on its own wall-clock timer at flat 60 Hz. Render just samples the latest
// state on requestAnimationFrame, so display jitter never makes gravity irregular.
const NES_FRAME_MS = 1000 / 60;
let m_logicNextTime = 0;
let m_logicTimerId = null;

function renderScene() {
  // Render every vsync, even if no logic tick ran this display frame.
  // On 120/144Hz displays this just repeats the same NES frame, which is
  // correct — no interpolation, so frame-perfect visual cues are preserved.
  // NB: engine hover previews render on a separate overlay canvas, so the
  // main canvas underneath keeps rendering (or staying exactly as it was).
  if (!gameStateIsInGame()) {
    return;
  }
  if (GameSettings.isTheoryMode()) {
    tickTheoryTimer();
    if (!gameStateIsInGame()) {
      return;
    }
  }
  m_canvas.drawBoard();
  if (m_gameState == GameState.LINE_CLEAR) {
    // Re-apply the animation overlay from scratch each render, since
    // drawBoard() above just cleared it.
    m_canvas.drawLineClears(
      m_linesPendingClear,
      LINE_CLEAR_DELAY - m_lineClearFrames
    );
    // Don't draw the current piece during LINE_CLEAR/ARE: m_currentPiece
    // is already the *next* piece, and NES keeps it hidden until ARE ends.
  } else if (
    m_gameState == GameState.RUNNING ||
    m_gameState == GameState.FIRST_PIECE
  ) {
    drawActivePiece();
  }
}

function getLogicIntervalMs() {
  const speed = parseFloat(GameSettings.getGameSpeedMultiplier()) || 1;
  return NES_FRAME_MS / speed;
}

function logicTick() {
  // Drift-corrected timeout chain, independent of rAF/display refresh.
  const now = window.performance.now();
  const interval = getLogicIntervalMs();
  if (!m_logicNextTime) {
    m_logicNextTime = now;
  }
  // Too far behind (tab switch, hitch)? Drop missed ticks instead of
  // bunching 2 drops into one display frame.
  if (now - m_logicNextTime > interval * 5) {
    m_logicNextTime = now;
  }
  runOneFrame();
  m_logicNextTime += interval;
  const delay = Math.max(0, m_logicNextTime - window.performance.now());
  m_logicTimerId = window.setTimeout(logicTick, delay);
}

function frameLoop() {
  requestAnimationFrame(frameLoop);
  renderScene();
}

function refreshHeaderText() {
  let newText = "";
  if (m_engineDidAutoPause != null) {
    // The severity detail lives in the move-rating banner above the board;
    // the global header just names the state.
    newText = "Paused for analysis";
  } else if (m_isPaused) {
    newText = "Paused";
  } else {
    switch (m_gameState) {
      case GameState.START_SCREEN:
        newText = "Welcome to Tetris Trainer!";
        break;
      case GameState.EDIT_STARTING_BOARD:
        newText =
          "Use your mouse to edit the board, then click enter to start!";
        break;
      case GameState.RANDOM_BOARD:
        newText =
          "Try to guess what StackRabbit would play, or click enter to start!";
        break;
      case GameState.GAME_OVER:
        if (m_theorySetManager.isCompleted()) {
          newText = `Set of ${m_theorySetManager.targetGames} complete!`;
        } else if (m_theorySetManager.isBetweenGames()) {
          newText = `Game ${m_theorySetManager.completedGames.length} of ${m_theorySetManager.targetGames} complete!`;
        } else {
          newText = "Game over!";
        }
        break;
    }
  }

  headerTextElement.innerText = newText;
  headerTextElement.style.color = WHITE_COLOR;
}

export function calcParity(startCol, endCol) {
  // Calculate parity, where the top left square is "1" and adjacent squares are "-1"
  let parity = 0;
  for (let r = 0; r < NUM_ROW; r++) {
    for (let c = Math.max(0, startCol); c < Math.min(endCol, 10); c++) {
      if (r >= 18) {
      }
      if (m_board[r][c] != SquareState.EMPTY) {
        // Add 1 or -1 to parity total based on the square's location
        const cellConstant = (r + c) % 2 == 0 ? 1 : -1;
        parity += cellConstant;
      }
    }
  }
  return Math.abs(parity);
}

// Does nothing at the moment, I don't like how parity stats turned out
function refreshStats() {
  // const leftParity = calcParity(0, 5);
  // const middleParity = calcParity(3, 7);
  // const rightParity = calcParity(5, 10);
  // parityStatsDiv.innerText = `Left: ${leftParity} \nMiddle: ${middleParity} \nRight: ${rightParity}`;
}

function drawNextBox(nextPiece) {
  if (isTheoryTimedModeEnabled() && isTheoryNextBoxHidden()) {
    m_canvas.drawNextBox(
      gameStateIsInGame() && m_theoryTimerPhase === "preview"
        ? m_currentPiece
        : null
    );
  } else {
    m_canvas.drawNextBox(isTheoryNextBoxHidden() ? null : nextPiece);
  }
  if (nextPiece !== null) {
    m_engineAnalysisManager.updatePieces(m_currentPiece.id, m_nextPiece.id);
  }
}

function refreshScoreHUD() {
  m_canvas.drawLevelDisplay(m_level, hudColor);
  m_canvas.drawScoreDisplay(m_score, hudColor);
  m_canvas.drawLinesDisplay(m_lines, hudColor);
  m_canvas.drawTetrisRateDisplay(m_tetrisCount, m_lines, hudColor);
}

function refreshPreGame() {
  if (m_gameState == GameState.START_SCREEN) {
    preGameConfigDiv.style.visibility = "visible";
  } else {
    preGameConfigDiv.style.visibility = "hidden";
  }
  if (m_gameState == GameState.RANDOM_BOARD) {
    randomBoardResetButton.style.visibility = "visible";
  } else {
    randomBoardResetButton.style.visibility = "hidden";
  }
}

/** Delegate functions to controls code */

export function G_MovePieceLeft() {
  // Logic only — rendering is deferred to renderScene() on the next vsync
  // so keydown handlers never draw mid-frame (tearing / extra paints).
  return m_currentPiece.moveLeft();
}

/** @returns whether the piece moved */
export function G_MovePieceRight() {
  // Logic only — rendering is deferred to renderScene() on the next vsync
  // so keydown handlers never draw mid-frame (tearing / extra paints).
  return m_currentPiece.moveRight();
}

/** @returns whether the piece moved */
export function G_MoveCurrentPieceDown() {
  if (m_currentPiece.shouldLock()) {
    lockPiece();
    return false; // Return false because the piece didn't shift down
  } else {
    m_currentPiece.moveDown();
    return true; // Return true because the piece moved down
  }
}

function lockPiece() {
  // A fresh lock supersedes any mistake-ghost preview from an earlier pause.
  G_ClearPreviewBoard();
  m_engineAnalysisManager.invalidatePrecompute();
  // Save the board before locking the piece
  m_engineAnalysisManager.snapshotBoard();

  const lockHeight = m_currentPiece.getHeightFromBottom();
  m_currentPiece.lock();
  m_theorySetManager.recordPieceLocked();
  m_inputManager.onPieceLock();
  m_canvas.drawBoard();

  // Maybe auto-rate the placement that was just made
  m_engineAnalysisManager.makeRequest(/* isRateRequest */ true);

  // Refresh board-based stats
  refreshStats();

  // Get a new piece but --don't render it-- till after ARE
  getNewPiece();

  // Update the engine piece
  m_engineAnalysisManager.updatePieces(m_currentPiece.id, null);

  // Clear lines
  m_linesPendingClear = getFullRows();
  if (m_linesPendingClear.length > 0) {
    m_lineClearFrames = LINE_CLEAR_DELAY; // Clear delay counts down from max val
  }

  if (m_aiPlayer) {
    m_aiPlayer.onPieceLock(
      m_currentPiece.id,
      m_level,
      m_lines,
      m_nextTransitionLineCount
    );
  }

  // Add pushdown points
  m_pendingPoints += CalculatePushdownPoints(
    m_inputManager.getCellsSoftDropped()
  );

  // Get the ARE based on piece lock height
  /* ARE (frame delay before next piece) is 10 frames for 0-2 height, then an additional
      2 frames for each group of 4 above that.
        E.g. 9 high would be: 10 + 2 + 2 = 14 frames */
  if (GameSettings.isTheoryMode()) {
    // Only wait 1 tick after a line-clear animation; otherwise spawn immediately.
    m_ARE = m_linesPendingClear.length > 0 ? 1 : 0;
  } else {
    m_ARE = 10 + Math.floor((lockHeight + 2) / 4) * 2;
  }
}

function placeTheoryPiece(placement, isTimeout = false) {
  if (!m_currentPiece || !placement || !placement.isValid) {
    return;
  }
  if (GameSettings.isTheoryMode() && m_theoryGameLog.active) {
    const nowMs = window.performance.now();
    m_theoryGameLog.recordPlacement({
      isTimeout: Boolean(isTimeout),
      stepIdx: Math.max(0, m_historyManager.readIndex),
      pieceId: m_currentPiece.id,
      rot: placement.rotationIndex,
      x: placement.x,
      y: placement.dropY,
      dtMs: consumeTheoryPieceThinkMs(nowMs),
      nowPerfMs: nowMs,
    });
  }
  m_currentPiece.rotationIndex = placement.rotationIndex;
  m_currentPiece.activeTetromino = placement.tetromino;
  m_currentPiece.x = placement.x;
  m_currentPiece.y = placement.dropY;

  lockPiece();

  if (m_linesPendingClear.length > 0) {
    // Transition RUNNING -> LINE_CLEAR so clicks pause until rows finish clearing
    updateGameState();
  } else {
    finishTurnAndSpawnNextPiece();
  }
}

function saveSnapshotToHistory() {
  m_historyManager.addSnapshotToHistory([
    m_currentPiece.id,
    m_nextPiece.id,
    m_pieceSelector.getReadIndex(),
    m_level,
    m_lines,
    m_nextTransitionLineCount,
    m_score,
    m_tetrisCount,
    JSON.parse(JSON.stringify(m_board)),
  ]);
}

function loadSnapshotFromHistory() {
  // The board is about to change, so any mistake-ghost preview is stale.
  m_mistakeGhostBoard = null;
  G_ClearPreviewBoard();
  m_engineAnalysisManager.invalidatePrecompute();
  const snapshotObj = m_historyManager.loadSnapshotFromHistory();
  let tempBoard, currentPieceId, nextPieceId, pieceReadIndex;
  if (snapshotObj !== null) {
    [
      currentPieceId,
      nextPieceId,
      pieceReadIndex,
      m_level,
      m_lines,
      m_nextTransitionLineCount,
      m_score,
      m_tetrisCount,
      tempBoard,
    ] = snapshotObj;

    // Load the board from snapshot in place
    for (let r = 0; r < NUM_ROW; r++) {
      for (let c = 0; c < NUM_COLUMN; c++) {
        m_board[r][c] = tempBoard[r][c];
      }
    }
    m_currentPiece = new Piece(PIECE_LOOKUP[currentPieceId], m_board);
    m_nextPiece = new Piece(PIECE_LOOKUP[nextPieceId], m_board);
    m_pieceSelector.setReadIndex(pieceReadIndex);
    m_canvas.drawPieceStatusDisplay(m_pieceSelector.getStatusDisplay());

    /* ---------- START GAME ----------- */
    // Reset game values
    resetImplementationVariables();

    if (GameSettings.isTheoryMode()) {
      m_firstPieceDelay = 0;
      m_gameState = GameState.RUNNING;
      resetTheoryPieceTimer();
      m_theoryModeManager.onNewPiece(m_currentPiece, getTheoryLookupContext());
    } else {
      // Start the game in the first piece state
      m_firstPieceDelay = 90; // Extra delay for first piece
      m_gameState = GameState.FIRST_PIECE;
    }

    if (m_aiPlayer) {
      m_aiPlayer.onGameStart(m_currentPiece.id, m_level, m_lines);
    }

    // Refresh UI
    document.activeElement.blur();
    m_canvas.drawBoard();
    drawActivePiece();
    drawNextBox(m_nextPiece);
    refreshHeaderText();
    refreshScoreHUD();
    refreshStats();
    refreshPreGame();
    m_engineAnalysisManager.maybeAutoCalculateAdjustmentPath();
  }
}

export function G_RotatePieceLeft() {
  m_currentPiece.rotate(false);
}

export function G_RotatePieceRight() {
  m_currentPiece.rotate(true);
}

export function G_TheoryRotateLeft() {
  if (isTheoryInPreviewPhase()) {
    return;
  }
  if (m_currentPiece && m_theoryModeManager) {
    m_theoryModeManager.rotate(m_currentPiece, false);
  }
}

export function G_TheoryRotateRight() {
  if (isTheoryInPreviewPhase()) {
    return;
  }
  if (m_currentPiece && m_theoryModeManager) {
    m_theoryModeManager.rotate(m_currentPiece, true);
  }
}

function togglePause() {
  // Pause using an independent variable so it'll finish all the
  // calculations for the current frame, then stop subsequent frames
  m_isPaused = !m_isPaused;
  const now = window.performance.now();
  if (GameSettings.isTheoryMode()) {
    if (m_isPaused) {
      pauseTheoryPieceThinkTimer(now);
      m_theoryGameLog.recordPauseStart(now);
    } else {
      m_theoryGameLog.recordPauseEnd(now);
      resumeTheoryPieceThinkTimer(now);
    }
  }
  if (m_theorySetManager.isInProgress()) {
    if (m_isPaused) {
      m_theorySetManager.recordPauseStart(now);
    } else {
      m_theorySetManager.recordPauseEnd(now);
    }
  }
  m_engineDidAutoPause = null; // Clear this state
  m_autoRewindIndex = null;
  m_mistakeGhostBoard = null;
  if (!m_isPaused && GameSettings.isTheoryMode()) {
    m_theoryModeManager.recomputePlacement(m_currentPiece);
  }
  m_theoryTimerLastTickTime = null;
  // Unpausing ends the move-rating banner's context (any in-flight
  // validation is left to finish in the analysis panel).
  m_engineAnalysisManager.clearMoveRating();
  G_ClearPreviewBoard();
  refreshHeaderText();
}

// Dismiss a mistake pause by retrying the flagged piece: resume right where
// the pause left us — rewound to the start of that piece — without stepping
// forward to the flagged placement.
function retryMistakeAndResume() {
  if (m_engineDidAutoPause == null) {
    return;
  }
  // Unpausing via togglePause clears exactly the mistake-pause bookkeeping
  // (pause flag, auto-rewind index, ghost overlay, rating banner).
  togglePause();
}

// Dismiss a mistake pause by accepting the flagged placement: step forward
// to its aftermath (no new lock happens, so nothing is re-rated) and resume.
function ignoreMistakeAndResume() {
  if (m_engineDidAutoPause == null) {
    return;
  }
  m_engineDidAutoPause = null;
  const rewindIndex = m_autoRewindIndex;
  m_autoRewindIndex = null;
  m_mistakeGhostBoard = null;
  // Only step if we're still sitting on the rewind point — the player may
  // have navigated with undo/redo while paused, in which case just resume
  // where they are. If no forward entry exists yet, this harmlessly clamps
  // and we resume at the retry position instead.
  if (rewindIndex != null && m_historyManager.readIndex === rewindIndex) {
    m_historyManager.fastForwardOnePiece();
    loadSnapshotFromHistory();
  }
  m_isPaused = false;
  m_engineAnalysisManager.clearMoveRating();
  G_ClearPreviewBoard();
  refreshHeaderText();
}

function gameStateIsInGame() {
  return (
    m_gameState == GameState.FIRST_PIECE ||
    m_gameState == GameState.RUNNING ||
    m_gameState == GameState.ARE ||
    m_gameState == GameState.LINE_CLEAR
  );
}

export function G_IsAiPlayerRunning() {
  return (
    !m_theorySetManager.isLocked() &&
    m_aiPlayer &&
    m_aiPlayer.isEnabled() &&
    gameStateIsInGame()
  );
}

export function G_IsTheorySetLocked() {
  return m_theorySetManager.isLocked();
}

export function G_GetGameState() {
  return m_gameState;
}

export function G_SetPreviewBoard(boardAry, opacity, greyscale) {
  m_canvas.setPreviewBoard(boardAry, opacity, greyscale);
}

export function G_ClearPreviewBoard() {
  m_canvas.clearPreviewBoard();
}

export function G_IsTheoryNextBoxHidden() {
  return isTheoryNextBoxHidden();
}

export function G_IsTheoryTimedModeEnabled() {
  return isTheoryTimedModeEnabled();
}

export function G_ApplyTheoryPlacement(rot, x, y) {
  if (
    !GameSettings.isTheoryMode() ||
    m_gameState !== GameState.RUNNING ||
    m_isPaused ||
    isTheoryConfirmModalOpen() ||
    !m_currentPiece ||
    isTheoryInPreviewPhase()
  ) {
    return false;
  }
  const rotationList = m_currentPiece.rotationList;
  const normRot =
    ((rot % rotationList.length) + rotationList.length) % rotationList.length;
  const tetromino = rotationList[normRot];
  hideTheoryUnreachableToast();
  placeTheoryPiece({
    isValid: true,
    isReachable: true,
    rotationIndex: normRot,
    tetromino,
    x,
    hoverY: y,
    dropY: y,
  });
  return true;
}

function G_GetARE() {
  return m_ARE;
}

/* --------- MOUSE & KEY INPUT ---------- */

gameContainer.addEventListener("mousemove", function (e) {
  m_theoryModeManager.updateMouseCoordsFromEvent(e);
  if (
    GameSettings.isTheoryMode() &&
    !isTheoryInPreviewPhase() &&
    !isTheoryConfirmModalOpen() &&
    m_gameState === GameState.RUNNING &&
    !m_isPaused &&
    !G_IsAiPlayerRunning()
  ) {
    m_theoryModeManager.recomputePlacement(m_currentPiece);
    m_isMouseInTheoryPlacementArea =
      m_theoryModeManager.isEventInPlacementArea(e);
    m_engineAnalysisManager.setPrecomputeBoardHoverDim(
      m_isMouseInTheoryPlacementArea
    );
  } else {
    m_isMouseInTheoryPlacementArea = false;
    m_engineAnalysisManager.setPrecomputeBoardHoverDim(false);
  }
});

gameContainer.addEventListener("mouseleave", function () {
  m_theoryModeManager.clearHover();
  m_isMouseInTheoryPlacementArea = false;
  m_engineAnalysisManager.setPrecomputeBoardHoverDim(false);
});

function tryLockCurrentTheoryPlacement(toastX, toastY) {
  if (
    !GameSettings.isTheoryMode() ||
    !gameStateIsInGame() ||
    isTheoryInPreviewPhase() ||
    isTheoryConfirmModalOpen() ||
    m_gameState !== GameState.RUNNING ||
    m_isPaused ||
    G_IsAiPlayerRunning()
  ) {
    return false;
  }
  const placement = m_theoryModeManager.getPlacement();
  if (m_theoryModeManager.hasValidPlacement()) {
    hideTheoryUnreachableToast();
    placeTheoryPiece(placement);
    return true;
  }
  if (placement && placement.isValid && placement.isReachable === false) {
    showTheoryUnreachableToast(toastX, toastY);
  }
  return false;
}

export function G_TheoryLockPlacement() {
  if (
    m_theoryModeManager.lastClientX == null ||
    m_theoryModeManager.lastClientY == null
  ) {
    return false;
  }
  if (
    !m_theoryModeManager.isEventInPlacementArea({
      clientX: m_theoryModeManager.lastClientX,
      clientY: m_theoryModeManager.lastClientY,
    })
  ) {
    return false;
  }
  return tryLockCurrentTheoryPlacement(
    m_theoryModeManager.lastClientX,
    m_theoryModeManager.lastClientY
  );
}

gameContainer.addEventListener("mousedown", function (e) {
  if (GameSettings.isTheoryMode() && gameStateIsInGame()) {
    if (
      e.button === 0 &&
      !isTheoryInPreviewPhase() &&
      !isTheoryConfirmModalOpen() &&
      m_gameState === GameState.RUNNING &&
      !m_isPaused &&
      !G_IsAiPlayerRunning() &&
      (e.target === mainCanvas ||
        e.target === boardWrapper ||
        e.target === gameContainer) &&
      m_theoryModeManager.isEventInPlacementArea(e)
    ) {
      e.preventDefault();
      m_theoryModeManager.onMouseMove(e, m_currentPiece);
      tryLockCurrentTheoryPlacement(e.clientX, e.clientY);
    }
  }
});

mainCanvas.addEventListener("mousedown", function (e) {
  if (GameSettings.isTheoryMode() && gameStateIsInGame()) {
    return;
  }
  m_boardEditManager.onMouseDown(e);
});
mainCanvas.addEventListener("mousemove", function (e) {
  if (GameSettings.isTheoryMode() && gameStateIsInGame()) {
    return;
  }
  m_boardEditManager.onMouseDrag(e);
});
mainCanvas.addEventListener("mouseup", function (e) {
  if (GameSettings.isTheoryMode() && gameStateIsInGame()) {
    return;
  }
  m_boardEditManager.onMouseUp(e);
});
centerPanel.addEventListener("mouseleave", function (e) {
  m_boardEditManager.onMouseUp(e);
});

document.addEventListener("keydown", (e) => {
  m_inputManager.keyDownListener(e);
});
document.addEventListener("keyup", (e) => {
  m_inputManager.keyUpListener(e);
});

/* --------- Preset buttons --------- */

const presetsMap = {
  "preset-standard": STANDARD_PRESET,
  "preset-theory-mode": THEORY_MODE_PRESET,
  // "preset-standard-tap": STANDARD_TAPPER_PRESET,
  "preset-dig-practice": DIG_PRACTICE_PRESET,
  "preset-drought": DROUGHT_PRESET,
  "preset-slow-killscreen": SLOW_KILLSCREEN_PRESET,
  "preset-slow-19": SLOW_19_PRESET,
  // "preset-custom-sequence": CUSTOM_SEQUENCE_PRESET,
};

function deselectAllPresets() {
  for (const id in presetsMap) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.remove("selected");
    }
  }
  const benchBtn = document.getElementById("preset-stacking-benchmark");
  if (benchBtn) {
    benchBtn.classList.remove("selected");
  }
}

// Add click listeners for all the standard preset buttons
for (const id in presetsMap) {
  const presetObj = presetsMap[id];
  const el = document.getElementById(id);
  if (!el) {
    continue;
  }

  el.addEventListener("click", (e) => {
    // Load the corresponding preset
    GameSettingsUi.loadPreset(presetObj);
    // Select that preset
    deselectAllPresets();
    console.log("selecting:", id);
    el.classList.add("selected");
    m_theorySetManager.reset();
    refreshTheoryUi();
    refreshTheorySetUi();
  });
}

document
  .getElementById("preset-adjustment-optimization")
  .addEventListener("click", (e) => {
    GameSettingsUi.loadPreset(THEORY_MODE_PRESET);
    deselectAllPresets();
    if (theoryNextBoxCheckbox != null) {
      theoryNextBoxCheckbox.checked = true;
    }
    if (theoryTimerModeSelect != null) {
      theoryTimerModeSelect.value = "0";
    }
    if (theorySetModeSelect != null) {
      theorySetModeSelect.value = "1";
    }
    const prefs = getUiPrefs();
    prefs.theoryNextBoxEnabled = true;
    prefs.theoryTimedModeEnabled = false;
    prefs.theoryTimerDurationMs = "0";
    prefs.theorySetMode = "1";
    saveUiPrefs(prefs);
    m_theorySetManager.reset();
    refreshTheorySetUi();
    openRightDrawer();
    m_engineAnalysisManager.enableAdjustmentOptimizationMode();
    startGame();
  });

document.getElementById("preset-edit-board").addEventListener("click", (e) => {
  GameSettingsUi.loadPreset(EDIT_BOARD_PRESET);
  deselectAllPresets();
  refreshTheoryUi();

  if (m_aiPlayer) {
    m_aiPlayer.reset();
  }
  m_engineAnalysisManager.invalidatePrecompute();

  m_level = GameSettings.getStartingLevel();
  m_lines = 0;
  m_score = 0;
  m_boardGenerator.loadEmptyBoard();
  m_currentPiece = null; // Don't want a piece to be rendered at the top of the screen during editing
  m_canvas.drawBoard();
  m_gameState = GameState.EDIT_STARTING_BOARD;
  refreshPreGame();
  refreshHeaderText();
  refreshScoreHUD();
});

const loadRandomBoard = (e) => {
  GameSettingsUi.loadPreset(EDIT_BOARD_PRESET);
  deselectAllPresets();
  refreshTheoryUi();

  if (m_aiPlayer) {
    m_aiPlayer.reset();
  }
  m_engineAnalysisManager.invalidatePrecompute();

  m_level = GameSettings.getStartingLevel();
  m_lines = 0;
  m_score = 0;
  m_boardGenerator.loadStandardBoard();
  m_pieceSelector.generatePieceSequence();
  m_nextPiece = new Piece(m_pieceSelector.getNextPiece(), m_board);
  getNewPiece();
  m_canvas.drawBoard();
  drawNextBox(m_nextPiece);
  m_canvas.drawCurrentPiece();
  m_gameState = GameState.RANDOM_BOARD;
  refreshPreGame();
  refreshHeaderText();
  refreshScoreHUD();
};
document
  .getElementById("preset-random-board")
  .addEventListener("click", loadRandomBoard);
randomBoardResetButton.addEventListener("click", loadRandomBoard);

document
  .getElementById("start-button")
  .addEventListener("click", (e) => startGame());

if (ignoreMistakeButton != null) {
  ignoreMistakeButton.addEventListener("click", (e) =>
    ignoreMistakeAndResume()
  );
}

if (continueMistakeButton != null) {
  continueMistakeButton.addEventListener("click", (e) =>
    ignoreMistakeAndResume()
  );
}

if (retryMistakeButton != null) {
  retryMistakeButton.addEventListener("click", (e) => retryMistakeAndResume());
}

/**
 * SCRIPT START
 */
m_inputManager = new InputManager();
resetImplementationVariables();
m_theoryModeManager.setOnNoMovesCallback(() => {
  if (GameSettings.isTheoryMode() && gameStateIsInGame()) {
    triggerGameOver();
  }
});
if (theoryTapSpeedSelect) {
  const uiPrefs = getUiPrefs();
  if (
    uiPrefs.theoryTapSpeed != null &&
    Array.from(theoryTapSpeedSelect.options).some(
      (opt) => opt.value === uiPrefs.theoryTapSpeed
    )
  ) {
    theoryTapSpeedSelect.value = uiPrefs.theoryTapSpeed;
  }
  m_theoryModeManager.setInputFrameTimeline(theoryTapSpeedSelect.value);
  theoryTapSpeedSelect.addEventListener("change", (e) => {
    if (m_theorySetManager.isLocked()) {
      return;
    }
    m_theoryModeManager.setInputFrameTimeline(theoryTapSpeedSelect.value);
    const prefs = getUiPrefs();
    prefs.theoryTapSpeed = theoryTapSpeedSelect.value;
    saveUiPrefs(prefs);
    e.target.blur();
  });
}
if (theoryNextBoxCheckbox) {
  const uiPrefs = getUiPrefs();
  theoryNextBoxCheckbox.checked =
    typeof uiPrefs.theoryNextBoxEnabled === "boolean"
      ? uiPrefs.theoryNextBoxEnabled
      : false;
  theoryNextBoxCheckbox.addEventListener("change", (e) => {
    if (m_theorySetManager.isLocked()) {
      return;
    }
    const prefs = getUiPrefs();
    prefs.theoryNextBoxEnabled = theoryNextBoxCheckbox.checked;
    saveUiPrefs(prefs);
    refreshTheoryUi();
    m_engineAnalysisManager.refreshPrecomputeHighlight();
    e.target.blur();
  });
}
if (theoryTimerModeSelect) {
  const uiPrefs = getUiPrefs();
  const savedDuration =
    uiPrefs.theoryTimerDurationMs != null
      ? String(uiPrefs.theoryTimerDurationMs)
      : uiPrefs.theoryTimedModeEnabled === true
      ? "1000"
      : "0";
  if (
    Array.from(theoryTimerModeSelect.options).some(
      (opt) => opt.value === savedDuration
    )
  ) {
    theoryTimerModeSelect.value = savedDuration;
  }
  theoryTimerModeSelect.addEventListener("change", (e) => {
    if (m_theorySetManager.isLocked()) {
      return;
    }
    const prefs = getUiPrefs();
    prefs.theoryTimerDurationMs = theoryTimerModeSelect.value;
    prefs.theoryTimedModeEnabled =
      parseInt(theoryTimerModeSelect.value, 10) > 0;
    saveUiPrefs(prefs);
    resetTheoryPieceTimer();
    refreshTheoryUi();
    drawActivePiece();
    e.target.blur();
  });
}
if (theorySetModeSelect) {
  const uiPrefs = getUiPrefs();
  const savedSetMode =
    uiPrefs.theorySetMode != null ? String(uiPrefs.theorySetMode) : "1";
  if (
    Array.from(theorySetModeSelect.options).some(
      (opt) => opt.value === savedSetMode
    )
  ) {
    theorySetModeSelect.value = savedSetMode;
  }
  theorySetModeSelect.addEventListener("change", (e) => {
    if (m_theorySetManager.isLocked()) {
      return;
    }
    const prefs = getUiPrefs();
    prefs.theorySetMode = theorySetModeSelect.value;
    saveUiPrefs(prefs);
    e.target.blur();
  });
}
if (theorySetNextBtn) {
  theorySetNextBtn.addEventListener("click", () => {
    if (m_theorySetManager.isBetweenGames()) {
      startGame({ continuingSet: true });
    } else if (m_theorySetManager.isCompleted()) {
      startGame();
    }
  });
}
if (theorySetRestartBtn) {
  theorySetRestartBtn.addEventListener("click", () => {
    G_Restart();
  });
}
if (theorySetQuitBtn) {
  theorySetQuitBtn.addEventListener("click", () => {
    G_Quit();
  });
}
if (theorySetViewBoardBtn) {
  theorySetViewBoardBtn.addEventListener("click", () => {
    m_theorySetOverlayMinimized = true;
    refreshTheorySetUi();
  });
}
if (theorySetShowSummaryBtn) {
  theorySetShowSummaryBtn.addEventListener("click", () => {
    m_theorySetOverlayMinimized = false;
    refreshTheorySetUi();
  });
}
if (theorySetDownloadLogBtn) {
  theorySetDownloadLogBtn.addEventListener("click", (e) => {
    downloadCurrentTheoryLog();
    e.target.blur();
  });
}
if (theorySetCopySummaryBtn) {
  theorySetCopySummaryBtn.addEventListener("click", (e) => {
    copyCurrentTheorySummary(theorySetCopySummaryBtn);
    e.target.blur();
  });
}
if (theorySingleDownloadLogBtn) {
  theorySingleDownloadLogBtn.addEventListener("click", (e) => {
    downloadCurrentTheoryLog();
    e.target.blur();
  });
}
if (theorySingleCopySummaryBtn) {
  theorySingleCopySummaryBtn.addEventListener("click", (e) => {
    copyCurrentTheorySummary(theorySingleCopySummaryBtn);
    e.target.blur();
  });
}
if (theoryConfirmCancelBtn) {
  theoryConfirmCancelBtn.addEventListener("click", () => {
    closeTheoryConfirmModal(false);
  });
}
if (theoryConfirmOkBtn) {
  theoryConfirmOkBtn.addEventListener("click", () => {
    const onConfirm =
      m_theoryConfirmModalState && m_theoryConfirmModalState.onConfirm;
    closeTheoryConfirmModal(true);
    if (typeof onConfirm === "function") {
      onConfirm();
    }
  });
}
if (theoryConfirmModal) {
  theoryConfirmModal.addEventListener("click", (e) => {
    if (e.target === theoryConfirmModal) {
      closeTheoryConfirmModal(false);
    }
  });
}
const presetStackingBenchmarkBtn = document.getElementById(
  "preset-stacking-benchmark"
);
if (presetStackingBenchmarkBtn) {
  presetStackingBenchmarkBtn.addEventListener("click", () => {
    openBenchmarkIntroModal();
  });
}
if (benchmarkIntroCloseBtn) {
  benchmarkIntroCloseBtn.addEventListener("click", () => {
    closeBenchmarkIntroModal();
  });
}
if (benchmarkIntroModal) {
  benchmarkIntroModal.addEventListener("click", (e) => {
    if (e.target === benchmarkIntroModal) {
      closeBenchmarkIntroModal();
    }
  });
}
if (benchmarkStart5Btn) {
  benchmarkStart5Btn.addEventListener("click", () => {
    startStackingBenchmark(5);
  });
}
if (benchmarkStart10Btn) {
  benchmarkStart10Btn.addEventListener("click", () => {
    startStackingBenchmark(10);
  });
}
if (benchmarkViewLeaderboardBtn) {
  benchmarkViewLeaderboardBtn.addEventListener("click", () => {
    openTheoryLeaderboardModal(5);
  });
}
if (theorySetLeaderboardBtn) {
  theorySetLeaderboardBtn.addEventListener("click", (e) => {
    const fmt = m_theorySetManager.targetGames === 10 ? 10 : 5;
    openTheoryLeaderboardModal(fmt);
    e.target.blur();
  });
}
if (theoryLeaderboardSubmitBtn) {
  theoryLeaderboardSubmitBtn.addEventListener("click", () => {
    handleSubmitBenchmarkScore();
  });
}
if (theoryLeaderboardNameInput) {
  theoryLeaderboardNameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSubmitBenchmarkScore();
    }
  });
}
if (theoryLeaderboardCloseBtn) {
  theoryLeaderboardCloseBtn.addEventListener("click", () => {
    closeTheoryLeaderboardModal();
  });
}
if (theoryLeaderboardModal) {
  theoryLeaderboardModal.addEventListener("click", (e) => {
    if (e.target === theoryLeaderboardModal) {
      closeTheoryLeaderboardModal();
    }
  });
}
if (theoryLbTab5Btn) {
  theoryLbTab5Btn.addEventListener("click", () => {
    setLeaderboardActiveTab(5);
  });
}
if (theoryLbTab10Btn) {
  theoryLbTab10Btn.addEventListener("click", () => {
    setLeaderboardActiveTab(10);
  });
}
if (theoryLbRefreshBtn) {
  theoryLbRefreshBtn.addEventListener("click", () => {
    loadTheoryLeaderboard(/* forceRefresh */ true);
  });
}
document.getElementById("preset-standard").click();

// Render after a small delay so the font loads
window.setTimeout(() => {
  m_canvas.drawBoard();
  drawNextBox(null);
  m_inputManager.refreshDebugText();
  refreshHeaderText();
  refreshStats();
  refreshScoreHUD();
  m_logicNextTime = 0;
  if (m_logicTimerId != null) {
    window.clearTimeout(m_logicTimerId);
  }
  logicTick();
  requestAnimationFrame(frameLoop);
}, 200);
