const mainCanvas = document.getElementById("main-canvas");
const context = mainCanvas.getContext("2d");
const previewCanvas = document.getElementById("preview-canvas");
const previewContext = previewCanvas ? previewCanvas.getContext("2d") : null;

import {
  NUM_ROW,
  NUM_COLUMN,
  SQUARE_SIZE,
  PIXEL_SIZE,
  NEXT_BOX_WIDTH,
  VACANT,
  COLOR_PALETTE,
  BOARD_WIDTH,
  BOARD_HEIGHT,
  DISPLAY_FULL_WIDTH,
  SquareState,
} from "./constants.js";
import { GetLevel, GetCurrentPiece, calcParity } from "./index.js";
const GameSettings = require("./game_settings_manager");

// Resize the canvases based on the square size. Both must use the same dimensions,
// otherwise the overlay stacks misaligned. Note ui_manager.js also resizes the main
// canvas on load, so these must agree with it.
mainCanvas.setAttribute("height", BOARD_HEIGHT);
mainCanvas.setAttribute("width", DISPLAY_FULL_WIDTH);
if (previewCanvas) {
  // Keep the overlay's backing store identical so it stacks exactly.
  previewCanvas.setAttribute("height", BOARD_HEIGHT);
  previewCanvas.setAttribute("width", DISPLAY_FULL_WIDTH);
}

export function Canvas(board) {
  this.board = board;
  this.previewBoard = null;
  this.previewGreyscale = false;
}

// Grey used for the mistake ghost overlay, so the misplaced piece reads as
// distinct from live colored pieces even where it overlaps the stack.
const GHOST_GREY = "rgb(150, 150, 150)";

// Draw the preview board onto the overlay canvas, which sits exactly on top
// of the main canvas.
Canvas.prototype.setPreviewBoard = function (boardAry, opacity, greyscale) {
  this.previewBoard = boardAry;
  this.previewOpacity = opacity == null ? 1 : opacity;
  this.previewGreyscale = !!greyscale;
  this.drawPreviewBoard();
};

Canvas.prototype.clearPreviewBoard = function () {
  this.previewBoard = null;
  this.previewOpacity = 1;
  this.previewGreyscale = false;
  if (previewCanvas && previewContext) {
    previewContext.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    previewCanvas.style.display = "none";
  }
};

Canvas.prototype.drawPreviewBoard = function () {
  if (!previewCanvas || !previewContext || this.previewBoard == null) {
    return;
  }
  // Start from a blank overlay. Boards with TRANSPARENT cells (e.g. the
  // mistake ghost) only repaint a subset of cells, so without this, pixels
  // from a previous preview (such as a hovered engine move) would linger
  // underneath instead of showing the board beneath.
  previewContext.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  const level = GetLevel();
  const boardToDraw = this.previewBoard;
  previewContext.save();
  previewContext.globalAlpha =
    this.previewOpacity == null ? 1 : this.previewOpacity;
  for (let r = 0; r < NUM_ROW; r++) {
    for (let c = 0; c < NUM_COLUMN; c++) {
      const square = boardToDraw[r][c];
      if (square === SquareState.TRANSPARENT) {
        // Leave the overlay pixel untouched so the board underneath shows
        // through exactly as-is.
        continue;
      } else if (square !== 0) {
        // Greyscale ghosts ignore the piece's live color so the mistake
        // stands apart from the colored stack and hover previews.
        const color = this.previewGreyscale
          ? GHOST_GREY
          : COLOR_PALETTE[square][level % 10];
        drawSquareOn(
          previewContext,
          c,
          r,
          color,
          this.previewGreyscale || square === 1
        );
      } else {
        drawSquareOn(previewContext, c, r, VACANT, false);
      }
    }
  }
  previewContext.restore();
  previewCanvas.style.display = "block";
};

/** Runs an animation to clear the lines passed in in an array.
 * Doesn't affect the actual board, those updates come at the end of the animation. */
Canvas.prototype.drawLineClears = function (rowsArray, frameNum) {
  // Must be idempotent: renderScene() redraws the full board every vsync,
  // so draw the whole cleared span (middle-outward), not just 2 new cells.
  // Old incremental version relied on previous black cells persisting.
  const clampedFrame = Math.min(Math.max(frameNum, 0), 14);
  const rightColToClear = 5 + Math.floor(clampedFrame / 3);
  const leftColToClear = 9 - rightColToClear;
  for (const rowNum of rowsArray) {
    context.fillStyle = "black";
    context.fillRect(
      leftColToClear * SQUARE_SIZE,
      rowNum * SQUARE_SIZE,
      (rightColToClear - leftColToClear + 1) * SQUARE_SIZE,
      SQUARE_SIZE
    );
  }
};

// draw a square on an arbitrary 2d context (main or overlay canvas context)
function drawSquareOn(ctx, x, y, color, border = false) {
  if (color == VACANT) {
    ctx.fillStyle = "black";
    ctx.fillRect(x * SQUARE_SIZE, y * SQUARE_SIZE, SQUARE_SIZE, SQUARE_SIZE);
    return;
  }

  // For I, T, and O
  ctx.fillStyle = color;
  ctx.fillRect(
    x * SQUARE_SIZE,
    y * SQUARE_SIZE,
    7 * PIXEL_SIZE,
    7 * PIXEL_SIZE
  );

  if (border && color !== VACANT) {
    ctx.fillStyle = "white";
    ctx.fillRect(
      x * SQUARE_SIZE + PIXEL_SIZE,
      y * SQUARE_SIZE + PIXEL_SIZE,
      5 * PIXEL_SIZE,
      5 * PIXEL_SIZE
    );
  }
  // Draw 'shiny' part
  if (color !== VACANT) {
    ctx.fillStyle = "white";
    ctx.fillRect(x * SQUARE_SIZE, y * SQUARE_SIZE, PIXEL_SIZE, PIXEL_SIZE);
    ctx.fillRect(
      x * SQUARE_SIZE + PIXEL_SIZE,
      y * SQUARE_SIZE + PIXEL_SIZE,
      PIXEL_SIZE,
      PIXEL_SIZE
    );
    ctx.fillRect(
      x * SQUARE_SIZE + PIXEL_SIZE + PIXEL_SIZE,
      y * SQUARE_SIZE + PIXEL_SIZE,
      PIXEL_SIZE,
      PIXEL_SIZE
    );
    ctx.fillRect(
      x * SQUARE_SIZE + PIXEL_SIZE,
      y * SQUARE_SIZE + PIXEL_SIZE + PIXEL_SIZE,
      PIXEL_SIZE,
      PIXEL_SIZE
    );
  }
}

Canvas.prototype.drawSquare = function (x, y, color, border = false) {
  drawSquareOn(context, x, y, color, border);
};

/**
 * Draws the next box. If nextPiece is nonnull, draws the piece in it.
 * @param {Piece object} nextPiece
 */
Canvas.prototype.drawNextBox = function (nextPiece) {
  // All in units of SQUARE_SIZE
  const startX = NUM_COLUMN + 1;
  const startY = 8;
  const width = 5;
  const height = 4.5;

  // background
  context.fillStyle = "BLACK";
  context.fillRect(
    startX * SQUARE_SIZE,
    startY * SQUARE_SIZE,
    width * SQUARE_SIZE,
    height * SQUARE_SIZE
  );

  if (nextPiece != null) {
    const pieceStartX =
      nextPiece.id === "I" || nextPiece.id === "O" ? startX + 0.5 : startX;
    const pieceStartY = nextPiece.id === "I" ? startY - 0.25 : startY + 0.25;
    const color = COLOR_PALETTE[nextPiece.colorId][GetLevel() % 10];

    // draw the piece

    for (let r = 0; r < nextPiece.activeTetromino.length; r++) {
      for (let c = 0; c < nextPiece.activeTetromino[r].length; c++) {
        // Draw only occupied squares
        if (nextPiece.activeTetromino[r][c]) {
          this.drawSquare(
            pieceStartX + c,
            pieceStartY + r,
            color,
            nextPiece.colorId === 1
          );
        }
      }
    }
  }
};

Canvas.prototype.drawScoreDisplay = function (score, color) {
  const width = NEXT_BOX_WIDTH;
  const startX = BOARD_WIDTH + SQUARE_SIZE;
  const startY = 0.5 * SQUARE_SIZE;

  const size = score >= 1000000 ? 7 : 6;
  const formattedScore = ("0".repeat(size) + score).slice(-1 * size);
  this.drawMultiLineText(
    ["SCORE", formattedScore],
    startX,
    startY,
    width,
    "center",
    color
  );
};

Canvas.prototype.drawLinesDisplay = function (numLines, color) {
  const width = NEXT_BOX_WIDTH;
  const startX = BOARD_WIDTH + SQUARE_SIZE;
  const startY = 3 * SQUARE_SIZE;

  const formattedScore = ("0".repeat(3) + numLines).slice(-3);
  this.drawMultiLineText(
    ["LINES", formattedScore],
    startX,
    startY,
    width,
    "center",
    color
  );
};

Canvas.prototype.drawLevelDisplay = function (level, color) {
  const width = NEXT_BOX_WIDTH;
  const startX = BOARD_WIDTH + SQUARE_SIZE;
  const startY = 14 * SQUARE_SIZE;

  const formattedScore = ("0".repeat(2) + level).slice(-2);
  this.drawMultiLineText(
    ["LEVEL", formattedScore],
    startX,
    startY,
    width,
    "center",
    color
  );
};

Canvas.prototype.drawTetrisRateDisplay = function (tetrisCount, lines, color) {
  const width = NEXT_BOX_WIDTH;
  const startX = BOARD_WIDTH + SQUARE_SIZE;
  const startY = 17 * SQUARE_SIZE;

  let tetrisRate = 0;
  if (lines > 0) {
    tetrisRate = (4 * tetrisCount) / lines;
  }
  const formattedTetrisRate = parseInt(tetrisRate * 100);
  this.drawMultiLineText(
    ["TRT", formattedTetrisRate + "%"],
    startX,
    startY,
    width,
    "center",
    color
  );
};

Canvas.prototype.drawPieceStatusDisplay = function (linesOfText) {
  const width = NEXT_BOX_WIDTH;
  const startX = BOARD_WIDTH + SQUARE_SIZE;
  const startY = 6 * SQUARE_SIZE;

  this.drawMultiLineText(linesOfText, startX, startY, width, "center");
};

Canvas.prototype.drawMultiLineText = function (
  linesOfText,
  startX,
  startY,
  width,
  align,
  color
) {
  const lineHeight = 20;

  // Clear previous text
  context.clearRect(startX, startY, width, linesOfText.length * lineHeight);

  // Write "x of x" text
  context.textAlign = "center";
  context.font = "18px 'Press Start 2P'";
  context.fillStyle = typeof color === "string" ? color : "BLACK";

  const alignOffsetFactor = align == "center" ? width / 2 : 0;

  let lineIndex = 0;
  for (let line of linesOfText) {
    context.fillText(
      line.toUpperCase(),
      startX + alignOffsetFactor,
      startY + (lineIndex + 1) * lineHeight
    );
    lineIndex++;
  }
};

Canvas.prototype.drawPiece = function (piece) {
  if (piece == undefined) {
    return;
  }
  const level = GetLevel();
  const border = piece.id === "T" || piece.id === "O" || piece.id === "I";
  for (let r = 0; r < piece.activeTetromino.length; r++) {
    for (let c = 0; c < piece.activeTetromino[r].length; c++) {
      // Draw only occupied squares
      if (piece.activeTetromino[r][c]) {
        if (piece.colorId !== 0) {
          this.drawSquare(
            piece.x + c,
            piece.y + r,
            COLOR_PALETTE[piece.colorId][level % 10],
            border
          );
        } else {
          this.drawSquare(piece.x + c, piece.y + r, VACANT, border);
        }
      }
    }
  }
};

Canvas.prototype.unDrawPiece = function (piece) {
  if (piece == undefined) {
    return;
  }
  for (let r = 0; r < piece.activeTetromino.length; r++) {
    for (let c = 0; c < piece.activeTetromino[r].length; c++) {
      // Erase occupied squares
      if (piece.activeTetromino[r][c]) {
        this.drawSquare(piece.x + c, piece.y + r, VACANT, false);
      }
    }
  }
};

Canvas.prototype.drawCurrentPiece = function () {
  this.drawPiece(GetCurrentPiece());
};

Canvas.prototype.unDrawCurrentPiece = function () {
  this.unDrawPiece(GetCurrentPiece());
};

// Alpha used for the faint-but-colored cursor ghost in Theory Mode.
const THEORY_CURSOR_GHOST_ALPHA = 0.5;
const THEORY_INVALID_GHOST_ALPHA = 0.25;
const THEORY_LANDING_BORDER_COLOR = "rgba(255, 255, 255, 0.9)";
const THEORY_LANDING_FILL_COLOR = "rgb(55, 55, 55)";
const THEORY_HYBRID_BORDER_COLOR = "rgba(255, 255, 255, 0.95)";
const THEORY_HYBRID_CORE_ALPHA = 0.88;
const THEORY_HYBRID_INNER_WHITE_COLOR = "rgba(255, 255, 255, 0.6)";
const THEORY_UNREACHABLE_BORDER_COLOR = "rgba(255, 65, 65, 0.95)";
const THEORY_UNREACHABLE_FILL_COLOR = "rgb(115, 22, 22)";

// Draw a single square of the landing-zone ghost piece (modern-Tetris style:
// thick pixel border with a dark interior, aligned to the 7x7 NES mino grid).
function drawLandingGhostSquare(x, y, isReachable) {
  if (x < 0 || x >= NUM_COLUMN || y < 0 || y >= NUM_ROW) {
    return;
  }
  context.fillStyle = isReachable
    ? THEORY_LANDING_BORDER_COLOR
    : THEORY_UNREACHABLE_BORDER_COLOR;
  context.fillRect(
    x * SQUARE_SIZE,
    y * SQUARE_SIZE,
    7 * PIXEL_SIZE,
    7 * PIXEL_SIZE
  );
  context.fillStyle = isReachable
    ? THEORY_LANDING_FILL_COLOR
    : THEORY_UNREACHABLE_FILL_COLOR;
  context.fillRect(
    x * SQUARE_SIZE + PIXEL_SIZE,
    y * SQUARE_SIZE + PIXEL_SIZE,
    5 * PIXEL_SIZE,
    5 * PIXEL_SIZE
  );
}

// Draw a hybrid square where the cursor ghost and landing ghost overlap:
// keeps the bright thick border from the landing ghost (white if reachable,
// red if unreachable) with a colored interior from the piece.
function drawHybridGhostSquare(x, y, color, border, isReachable) {
  if (x < 0 || x >= NUM_COLUMN || y < 0 || y >= NUM_ROW) {
    return;
  }
  context.fillStyle = isReachable
    ? THEORY_HYBRID_BORDER_COLOR
    : THEORY_UNREACHABLE_BORDER_COLOR;
  context.fillRect(
    x * SQUARE_SIZE,
    y * SQUARE_SIZE,
    7 * PIXEL_SIZE,
    7 * PIXEL_SIZE
  );
  context.fillStyle = isReachable
    ? THEORY_LANDING_FILL_COLOR
    : THEORY_UNREACHABLE_FILL_COLOR;
  context.fillRect(
    x * SQUARE_SIZE + PIXEL_SIZE,
    y * SQUARE_SIZE + PIXEL_SIZE,
    5 * PIXEL_SIZE,
    5 * PIXEL_SIZE
  );
  context.save();
  context.globalAlpha *= isReachable ? THEORY_HYBRID_CORE_ALPHA : 0.4;
  context.fillStyle = color;
  context.fillRect(
    x * SQUARE_SIZE + PIXEL_SIZE,
    y * SQUARE_SIZE + PIXEL_SIZE,
    5 * PIXEL_SIZE,
    5 * PIXEL_SIZE
  );
  context.restore();
  if (border) {
    context.fillStyle = isReachable
      ? THEORY_HYBRID_INNER_WHITE_COLOR
      : "rgba(255, 160, 160, 0.55)";
    context.fillRect(
      x * SQUARE_SIZE + 2 * PIXEL_SIZE,
      y * SQUARE_SIZE + 2 * PIXEL_SIZE,
      3 * PIXEL_SIZE,
      3 * PIXEL_SIZE
    );
  }
}

/**
 * Renders Theory Mode's ghost piece(s) onto the main canvas:
 * - A faint-but-colored piece at the mouse cursor (hoverY).
 * - When in midair (hoverY < dropY), a greyscale piece with a thick white
 *   border at the landing location (dropY), highlighted red if unreachable.
 * - Where the two ghosts overlap (including when resting at the landing
 *   location, such as a tuck), a hybrid combining the landing border with a
 *   colored interior.
 */
Canvas.prototype.drawTheoryGhosts = function (
  piece,
  placement,
  opacityScale = 1
) {
  if (!piece || !placement) {
    return;
  }
  const { isValid, isReachable, x, hoverY, dropY, tetromino } = placement;
  const reachable = isReachable !== false;
  const level = GetLevel();
  const color = COLOR_PALETTE[piece.colorId][level % 10];
  const border = piece.colorId === 1;
  const deltaY = dropY - hoverY;

  context.save();
  if (opacityScale != null && opacityScale !== 1) {
    context.globalAlpha *= opacityScale;
  }

  // 1. Draw non-overlapping landing-zone cells when the cursor ghost is in midair
  if (isValid && hoverY < dropY) {
    for (let r = 0; r < tetromino.length; r++) {
      for (let c = 0; c < tetromino[r].length; c++) {
        if (!tetromino[r][c]) {
          continue;
        }
        // Overlapping cells are rendered as hybrid in step 2 below
        const cursorR = r + deltaY;
        if (
          cursorR >= 0 &&
          cursorR < tetromino.length &&
          tetromino[cursorR][c]
        ) {
          continue;
        }
        drawLandingGhostSquare(x + c, dropY + r, reachable);
      }
    }
  }

  // 2. Draw cursor-ghost cells (hybrid where overlapping the landing ghost,
  //    faint colored square where in midair)
  for (let r = 0; r < tetromino.length; r++) {
    for (let c = 0; c < tetromino[r].length; c++) {
      if (!tetromino[r][c]) {
        continue;
      }
      const boardX = x + c;
      const boardY = hoverY + r;
      if (
        boardX < 0 ||
        boardX >= NUM_COLUMN ||
        boardY < 0 ||
        boardY >= NUM_ROW
      ) {
        continue;
      }
      const landingR = r - deltaY;
      const overlapsLanding =
        isValid &&
        landingR >= 0 &&
        landingR < tetromino.length &&
        tetromino[landingR][c];

      if (overlapsLanding) {
        drawHybridGhostSquare(boardX, boardY, color, border, reachable);
      } else {
        context.save();
        context.globalAlpha *= isValid
          ? THEORY_CURSOR_GHOST_ALPHA
          : THEORY_INVALID_GHOST_ALPHA;
        this.drawSquare(boardX, boardY, color, border);
        context.restore();
      }
    }
  }
  context.restore();
};

// Draw the pieces locked into the board (NB: does not render the current piece)
Canvas.prototype.drawBoard = function () {
  // const drawStart = window.performance.now();
  const level = GetLevel();
  for (let r = 0; r < NUM_ROW; r++) {
    for (let c = 0; c < NUM_COLUMN; c++) {
      let square = this.board[r][c];
      if (square !== 0) {
        this.drawSquare(c, r, COLOR_PALETTE[square][level % 10], square === 1);
      } else {
        this.drawSquare(c, r, VACANT, square === 1);
      }
    }
  }

  if (GameSettings.shouldShowDiggingHints()) {
    this.drawDiggingHints();
  }
  if (GameSettings.shouldShowParityHints()) {
    this.drawParityHints();
  }
  // const drawEnd = window.performance.now();
  // console.log(drawEnd - drawStart);
};

function filledIfExists(row, col, board) {
  if (col < 0 || col >= NUM_COLUMN || row < 0 || row >= NUM_ROW) {
    return true;
  }
  return board[row][col] != SquareState.EMPTY;
}

function getTopmostHole(board) {
  for (let r = 0; r < NUM_ROW; r++) {
    for (let c = 0; c < NUM_COLUMN; c++) {
      if (
        board[r][c] == SquareState.EMPTY &&
        filledIfExists(r - 1, c, board) &&
        filledIfExists(r + 1, c, board) &&
        filledIfExists(r, c - 1, board) &&
        filledIfExists(r, c + 1, board)
      ) {
        return [r, c];
      }
    }
  }
  return [];
}

function getRowsCoveringWell(board) {
  let r = NUM_ROW - 1;
  let rowsCoveringWell = [];
  while (!filledIfExists(r, NUM_COLUMN - 1, board)) {
    r--;
  }
  while (r >= 0 && filledIfExists(r, NUM_COLUMN - 1, board)) {
    rowsCoveringWell.push(r);
    r--;
  }
  return rowsCoveringWell;
}

function fillSquare(row, col, color) {
  context.fillStyle = color;
  context.fillRect(
    col * SQUARE_SIZE + PIXEL_SIZE,
    row * SQUARE_SIZE + PIXEL_SIZE,
    SQUARE_SIZE - 3 * PIXEL_SIZE,
    SQUARE_SIZE - 3 * PIXEL_SIZE
  );
}

function fillRow(row, color, board) {
  for (let loopCol = 0; loopCol < NUM_COLUMN; loopCol++) {
    if (board[row][loopCol] == SquareState.EMPTY) {
      fillSquare(row, loopCol, color);
    }
  }
}

Canvas.prototype.drawDiggingHints = function () {
  const topMostHole = getTopmostHole(this.board);
  const rowsCoveringWell = getRowsCoveringWell(this.board);

  if (topMostHole.length > 0) {
    // Find the rows that need to be cleared
    const row = topMostHole[0];
    const col = topMostHole[1];
    let rowsToClear = [];

    let currentRow = row - 1;
    while (currentRow >= 0 && filledIfExists(currentRow, col, this.board)) {
      rowsToClear.push(currentRow);
      currentRow -= 1;
    }

    // Draw a yellow circle in the topmost hole
    const centerY = (row + 0.45) * SQUARE_SIZE;
    const centerX = (col + 0.45) * SQUARE_SIZE;
    const radius = SQUARE_SIZE / 4;
    context.fillStyle = "yellow";
    context.beginPath();
    context.arc(centerX, centerY, radius, 0, 2 * Math.PI, false);
    context.fill();

    // Fill in the empty spaces with red in rows that need to be cleared
    for (let loopRow of rowsToClear) {
      fillRow(loopRow, "#842424", this.board);
    }
  } else if (rowsCoveringWell.length > 0) {
    // Fill in the empty spaces with red in rows that need to be cleared
    for (let loopRow of rowsCoveringWell) {
      fillRow(loopRow, "#215E30", this.board);
    }
  }
};

function numToSingleDigiHex(num) {
  num = Math.floor(num);
  if (num < 0) {
    throw new Error("Can't convert negative num to hex");
  }
  if (num < 10) {
    return "" + num;
  } else if (num < 16) {
    return ["a", "b", "c", "d", "e", "f"][num - 10];
  } else {
    // Max out at 16 because single digit
    return "f";
  }
}

Canvas.prototype.drawParityHints = function () {
  const localParities = [];
  for (let c = 0; c < NUM_COLUMN; c++) {
    localParities[c] = calcParity(c - 2, c + 3);
  }

  // Normalize over the nearby columns
  let normalizedLocalParities = [];
  for (let i = 0; i < NUM_COLUMN; i++) {
    let total = 0;
    let numAdded = 0;
    [i - 1, i, i + 1].forEach((x) => {
      if (x >= 0 && x < NUM_COLUMN) {
        total += localParities[x];
        numAdded += 1;
      }
    });
    if (numAdded == 0) {
      throw new Error("None added");
    }
    normalizedLocalParities[i] = total / numAdded; // numAdded is never 0 since the col itself will always be added
  }

  for (let c = 0; c < NUM_COLUMN; c++) {
    const normalizedLocalParity = normalizedLocalParities[c];
    for (let r = 0; r < NUM_ROW; r++) {
      if (this.board[r][c] == SquareState.EMPTY) {
        // Get a shade of red proportional to the parity
        const transformedParity = Math.max(5 * normalizedLocalParity - 4, 0);
        const alphaChannel = numToSingleDigiHex(transformedParity);
        const fillColor = "#ff0000" + alphaChannel + alphaChannel;
        fillSquare(r, c, fillColor);
      }
    }
  }
};
