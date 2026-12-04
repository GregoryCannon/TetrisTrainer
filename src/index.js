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
import { BoardGenerator } from "./board_generator.js";
import { HistoryManager } from "./history_manager.js";
import { EngineAnalysisManager } from "./engine_analysis_manager.js";
import { AiPlayer } from "./ai_player.js";
import { openRightDrawer } from "./ui_manager";
import {
  CUSTOM_SEQUENCE_PRESET,
  DIG_PRACTICE_PRESET,
  DROUGHT_PRESET,
  EDIT_BOARD_PRESET,
  KILLSCREEN_PRESET,
  SLOW_19_PRESET,
  SLOW_KILLSCREEN_PRESET,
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
const theoryModeSettingsBar = document.getElementById("theory-mode-settings");
const theoryTapSpeedSelect = document.getElementById("theory-tap-speed");
const theoryNextBoxCheckbox = document.getElementById(
  "theory-next-box-checkbox"
);
const theoryTimedModeCheckbox = document.getElementById(
  "theory-timed-mode-checkbox"
);
const theoryTimerReadout = document.getElementById("theory-timer-readout");
const theoryTimerBarTrack = document.getElementById("theory-timer-bar-track");
const theoryTimerBarFill = document.getElementById("theory-timer-bar-fill");
const theoryUnreachableToast = document.getElementById(
  "theory-unreachable-toast"
);
let m_theoryToastTimerId = null;
const THEORY_PREVIEW_DURATION_MS = 400;
const THEORY_TIMED_DURATION_MS = 1000;
let m_theoryTimerPhase = "active";
let m_theoryPieceTimerRemainingMs = THEORY_TIMED_DURATION_MS;
let m_theoryTimerLastTickTime = null;
let m_isMouseInTheoryPlacementArea = false;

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
    if (m_aiPlayer) {
      m_aiPlayer.reset();
    }
    startGame();
  }
};

export const G_Rewind = function () {
  // Manual navigation invalidates any active or queued mistake pause, plus any
  // mistake check still in flight.
  m_pendingMistake = null;
  m_engineDidAutoPause = null;
  m_autoRewindIndex = null;
  if (GameSettings.isTheoryMode()) {
    m_isPaused = false;
  }
  m_engineAnalysisManager.cancelInFlightRateMoveRequest();
  m_historyManager.rewindOnePiece();
  loadSnapshotFromHistory();
};

export const G_FastForward = function () {
  // Manual navigation invalidates any active or queued mistake pause, plus any
  // mistake check still in flight.
  m_pendingMistake = null;
  m_engineDidAutoPause = null;
  m_autoRewindIndex = null;
  if (GameSettings.isTheoryMode()) {
    m_isPaused = false;
  }
  m_engineAnalysisManager.cancelInFlightRateMoveRequest();
  m_historyManager.fastForwardOnePiece();
  loadSnapshotFromHistory();
};

export const G_StartPause = function () {
  // Either starts, pauses, or continues after game over
  if (m_gameState == GameState.GAME_OVER) {
    m_gameState = GameState.START_SCREEN;
    refreshHeaderText();
    refreshPreGame();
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

export const G_Quit = function () {
  console.log("QUIT");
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
  hideTheoryUnreachableToast();
  // Quits to menu
  m_gameState = GameState.START_SCREEN;
  resetTheoryPieceTimer();
  refreshHeaderText();
  refreshPreGame();
  refreshTheoryUi();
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

function isTheoryTimedModeEnabled() {
  return (
    GameSettings.isTheoryMode() &&
    theoryTimedModeCheckbox != null &&
    theoryTimedModeCheckbox.checked
  );
}

function isTheoryInPreviewPhase() {
  return (
    isTheoryTimedModeEnabled() &&
    m_theoryTimerPhase === "preview" &&
    m_gameState === GameState.RUNNING
  );
}

function refreshTheoryTimerDisplay() {
  const timedEnabled = isTheoryTimedModeEnabled();
  const showBar = timedEnabled && gameStateIsInGame();
  // During the 400ms preview phase, show full 1.0s / 100% bar without exposing
  // the preview countdown in the UI.
  const displayMs =
    m_theoryTimerPhase === "preview"
      ? THEORY_TIMED_DURATION_MS
      : m_theoryPieceTimerRemainingMs;
  if (theoryTimerReadout) {
    theoryTimerReadout.style.display = timedEnabled ? "inline" : "none";
    theoryTimerReadout.textContent = `${(Math.max(0, displayMs) / 1000).toFixed(
      1
    )}s`;
  }
  if (theoryTimerBarTrack) {
    theoryTimerBarTrack.style.display = showBar ? "block" : "none";
  }
  if (theoryTimerBarFill) {
    const frac = Math.max(0, Math.min(1, displayMs / THEORY_TIMED_DURATION_MS));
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
  if (isTheoryTimedModeEnabled() && gameStateIsInGame()) {
    m_theoryTimerPhase = "preview";
    m_theoryPieceTimerRemainingMs = THEORY_PREVIEW_DURATION_MS;
  } else {
    m_theoryTimerPhase = "active";
    m_theoryPieceTimerRemainingMs = THEORY_TIMED_DURATION_MS;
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
    placeTheoryPiece(targetPlacement);
  } else {
    triggerGameOver();
  }
}

function tickTheoryTimer() {
  if (
    !isTheoryTimedModeEnabled() ||
    m_isPaused ||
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
      m_theoryPieceTimerRemainingMs = THEORY_TIMED_DURATION_MS;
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

function startGame() {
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
  G_ClearPreviewBoard();
  m_canvas.drawBoard();
  refreshHeaderText();
  refreshScoreHUD();
  refreshStats();
  refreshPreGame();
  refreshTheoryUi();
  if (GameSettings.isTheoryMode()) {
    resetTheoryPieceTimer();
    m_theoryModeManager.onNewPiece(m_currentPiece, getTheoryLookupContext());
  }
  drawActivePiece();
  m_engineAnalysisManager.maybeAutoCalculateAdjustmentPath();
}

function triggerGameOver() {
  if (m_aiPlayer) {
    m_aiPlayer.reset();
  }
  // A queued mistake pause is meaningless on a dead game.
  m_pendingMistake = null;
  // Same for any in-flight mistake check or pending rating banner.
  m_engineAnalysisManager.cancelInFlightRateMoveRequest();
  m_theoryModeManager.reset();
  hideTheoryUnreachableToast();
  m_gameState = GameState.GAME_OVER;
  resetTheoryPieceTimer();
  refreshPreGame();
  refreshHeaderText();
  m_canvas.drawBoard();
}

function finishTurnAndSpawnNextPiece() {
  // Add pending score to score total and refresh score UI
  m_score += m_pendingPoints;
  m_pendingPoints = 0;
  refreshScoreHUD();

  saveSnapshotToHistory();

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
  if (!m_isPaused) {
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
        newText = "Game over!";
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
  if (isTheoryTimedModeEnabled()) {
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

function placeTheoryPiece(placement) {
  if (!m_currentPiece || !placement || !placement.isValid) {
    return;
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
  return m_aiPlayer && m_aiPlayer.isEnabled() && gameStateIsInGame();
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

gameContainer.addEventListener("mousedown", function (e) {
  if (GameSettings.isTheoryMode() && gameStateIsInGame()) {
    if (
      e.button === 0 &&
      !isTheoryInPreviewPhase() &&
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
      const placement = m_theoryModeManager.getPlacement();
      if (m_theoryModeManager.hasValidPlacement()) {
        hideTheoryUnreachableToast();
        placeTheoryPiece(placement);
      } else if (
        placement &&
        placement.isValid &&
        placement.isReachable === false
      ) {
        showTheoryUnreachableToast(e.clientX, e.clientY);
      }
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
    refreshTheoryUi();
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
    if (theoryTimedModeCheckbox != null) {
      theoryTimedModeCheckbox.checked = false;
    }
    const prefs = getUiPrefs();
    prefs.theoryNextBoxEnabled = true;
    prefs.theoryTimedModeEnabled = false;
    saveUiPrefs(prefs);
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
    const prefs = getUiPrefs();
    prefs.theoryNextBoxEnabled = theoryNextBoxCheckbox.checked;
    saveUiPrefs(prefs);
    refreshTheoryUi();
    m_engineAnalysisManager.refreshPrecomputeHighlight();
    e.target.blur();
  });
}
if (theoryTimedModeCheckbox) {
  const uiPrefs = getUiPrefs();
  theoryTimedModeCheckbox.checked =
    typeof uiPrefs.theoryTimedModeEnabled === "boolean"
      ? uiPrefs.theoryTimedModeEnabled
      : false;
  theoryTimedModeCheckbox.addEventListener("change", (e) => {
    const prefs = getUiPrefs();
    prefs.theoryTimedModeEnabled = theoryTimedModeCheckbox.checked;
    saveUiPrefs(prefs);
    resetTheoryPieceTimer();
    refreshTheoryUi();
    drawActivePiece();
    e.target.blur();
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
