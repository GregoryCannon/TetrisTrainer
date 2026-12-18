import { PIECE_LIST, PIECE_LOOKUP } from "./tetrominoes.js";
const GameSettings = require("./game_settings_manager");

// Code-level toggle between the faithful NES randomizer (seeded at the start of
// the game, like TetrisGYM Set Seed) and the legacy Math.random() approximation.
export const USE_FAITHFUL_NES_RNG = true;

// Hardware constants from the NTSC NES Tetris (1989) 6502 ROM:
// - Spawn table ($994E-$9954) mapping indices 0..6 to piece orientation IDs.
const NES_SPAWN_TABLE = [0x02, 0x07, 0x08, 0x0a, 0x0b, 0x0e, 0x12];
const NES_PIECE_IDS = ["T", "J", "Z", "O", "S", "L", "I"];
const PIECE_ID_TO_NES_SPAWN_ID = {
  T: 0x02,
  J: 0x07,
  Z: 0x08,
  O: 0x0a,
  S: 0x0b,
  L: 0x0e,
  I: 0x12,
};
const INITIAL_SEQUENCE_LENGTH = 2000;

/**
 * Advance the 16-bit NES Tetris Fibonacci LFSR ($0017-$0018) by one step,
 * matching ROM subroutine $AB47 (XOR bits 1 and 9, rotate right through carry).
 */
export function stepNesLfsr(rng) {
  const state = rng & 0xffff;
  const feedback = ((state >> 9) ^ (state >> 1)) & 1;
  return ((feedback << 15) | (state >>> 1)) & 0xffff;
}

/**
 * Deterministic 32-bit seeded PRNG step (Mulberry32) used to advance the
 * 16-bit RNG register between piece draws without frame-timing dependence or
 * the short cycles of fixed-stride 16-bit LFSR stepping.
 */
function nextPrngWord(state) {
  const nextState = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return {
    state: nextState,
    value: (t ^ (t >>> 14)) >>> 0,
  };
}

function normalizeSeed(seed) {
  const numeric = Number.isFinite(seed) ? Math.trunc(seed) : Date.now();
  return numeric >>> 0;
}

/**
 * A class that handles the piece selection logic.
 * Pregenerates a sequence of 2000 pieces at the start of the game (extending on
 * demand if a game runs longer), optionally starting with a custom piece prefix.
 * Supports two code paths controlled by USE_FAITHFUL_NES_RNG (or options):
 * - Faithful NES mode (TetrisGYM-style fixed sequence): seeded from a timestamp
 *   (or explicit seed) and uses the exact NES 6502 piece-selection and reroll
 *   algorithm ($9907-$993A, $AB47, $994E-$9954), independent of placement timing.
 * - Legacy mode: original Math.random() uniform-reroll approximation.
 */
export function PieceSelector(options = {}) {
  this.useFaithfulNesRng =
    typeof options.useFaithfulNesRng === "boolean"
      ? options.useFaithfulNesRng
      : USE_FAITHFUL_NES_RNG;
  this.sequence = []; // Array of piece IDs
  this.startOfRandomSequence = 0; // The first index that is randomly generated, i.e. not part of a custom inputted sequence
  this.readIndex = 0;

  // Faithful NES RNG state, seeded at instantiation from the current millisecond
  // (or an explicit seed) and carried forward across games unless re-seeded.
  this.initialSeed = normalizeSeed(options.seed);
  this.prngState = this.initialSeed;
  this.spawnCount = 0;
  this.spawnID = 0;
}

/**
  Public functions
  */

PieceSelector.prototype.generatePieceSequence = function (seed) {
  // Get piece sequence (with spaces trimmed)
  const pieceSequenceStr = GameSettings.getPieceSequence();

  if (this.useFaithfulNesRng) {
    if (Number.isFinite(seed)) {
      this.prngState = normalizeSeed(seed);
    }
    this.spawnID = 0;
  }

  this.sequence = [];
  let writeIndex = 0;

  // Copy the custom sequence into the main sequence
  if (pieceSequenceStr.length > 0) {
    for (let i = 0; i < pieceSequenceStr.length; i++) {
      const pieceId = pieceSequenceStr.charAt(i);
      this.sequence[i] = pieceId;
      if (this.useFaithfulNesRng) {
        const mappedSpawnId = PIECE_ID_TO_NES_SPAWN_ID[pieceId];
        if (mappedSpawnId != null) {
          this.spawnID = mappedSpawnId;
        }
      }
      writeIndex++;
    }
  }

  if (this.useFaithfulNesRng) {
    // Seed spawnCount from the PRNG so opening games cover all spawnCount % 8
    // buckets instead of always starting at 0.
    const opening = nextPrngWord(this.prngState);
    this.prngState = opening.state;
    this.spawnCount = (opening.value >>> 16) & 0xff;

    // When starting with random pieces, draw piece 1 and piece 2 with a single
    // LFSR step between them (matching NES initGameState), which preserves exact
    // opening-pair probabilities including 0% chance of opening I -> I.
    if (writeIndex === 0) {
      const first = this._pickFaithfulNesPiece(opening.value & 0xffff);
      this.sequence.push(first.pieceId);
      const second = this._pickFaithfulNesPiece(stepNesLfsr(first.rng));
      this.sequence.push(second.pieceId);
      writeIndex = 2;
    }
  }

  // Fill the rest with a random sequence
  while (writeIndex < INITIAL_SEQUENCE_LENGTH) {
    this._appendRandomPiece();
    writeIndex++;
  }

  this.readIndex = 0;
  this.startOfRandomSequence = pieceSequenceStr.length;
};

PieceSelector.prototype.getReadIndex = function () {
  return this.readIndex;
};

PieceSelector.prototype.getPrngState = function () {
  return this.prngState >>> 0;
};

PieceSelector.prototype.setReadIndex = function (value) {
  this.readIndex = value;
};

// Get the next piece, whether that be specified or random
PieceSelector.prototype.getNextPiece = function () {
  while (this.readIndex >= this.sequence.length) {
    this._appendRandomPiece();
  }
  const nextPieceId = this.sequence[this.readIndex];
  this.readIndex++;
  return PIECE_LOOKUP[nextPieceId];
};

/**
 * Get summary of piece status (e.g. "Random piece" or e.g. "Piece 5 of 13"),
 * split over two lines.
 */
PieceSelector.prototype.getStatusDisplay = function () {
  if (this.readIndex < this.startOfRandomSequence) {
    // The piece number equals the read index since the read index is always pointing to the piece *after* the one on screen
    return ["Piece ", this.readIndex + "/" + this.startOfRandomSequence];
  }
  return [];
};

/**
  "Private" functions - unused outside of this file
  */

PieceSelector.prototype._appendRandomPiece = function () {
  if (this.useFaithfulNesRng) {
    this.sequence.push(this._getNextFaithfulNesPieceId());
  } else {
    const prevPieceId =
      this.sequence.length === 0
        ? null
        : this.sequence[this.sequence.length - 1];
    this.sequence.push(getLegacyRandomPiece(prevPieceId));
  }
};

// Faithful NES Tetris piece selection matching ROM $9907-$993A and $AB47
PieceSelector.prototype._getNextFaithfulNesPieceId = function () {
  const next = nextPrngWord(this.prngState);
  this.prngState = next.state;
  return this._pickFaithfulNesPiece(next.value & 0xffff).pieceId;
};

PieceSelector.prototype._pickFaithfulNesPiece = function (initialRng) {
  let rng = initialRng & 0xffff;

  // $9907: INC $001A (8-bit spawn counter)
  this.spawnCount = (this.spawnCount + 1) & 0xff;

  // $9909-$9912: index = (highByte + spawnCount) & 7; reroll on 7
  const highByte = (rng >> 8) & 0xff;
  let index = (highByte + this.spawnCount) & 7;
  if (index !== 7) {
    // $9914-$991A: lookup spawnTable[index]; accept unless it repeats spawnID
    // (or is an I piece while Drought Mode is enabled)
    const candidateSpawnId = NES_SPAWN_TABLE[index];
    const isDroughtReroll =
      GameSettings.shouldReduceLongBars() &&
      candidateSpawnId === PIECE_ID_TO_NES_SPAWN_ID.I;
    if (candidateSpawnId !== this.spawnID && !isDroughtReroll) {
      this.spawnID = candidateSpawnId;
      return { pieceId: NES_PIECE_IDS[index], rng };
    }
  }

  // $991C-$9938: reroll via $AB47, then ((highByte & 7) + spawnID) % 7
  rng = stepNesLfsr(rng);
  const rerollHighByte = (rng >> 8) & 0xff;
  index = ((rerollHighByte & 7) + this.spawnID) % 7;
  this.spawnID = NES_SPAWN_TABLE[index];
  return { pieceId: NES_PIECE_IDS[index], rng };
};

// Legacy approximation of the NES Tetris randomizer using Math.random()
function getLegacyRandomPiece(previousPieceId) {
  // Roll once 0-7, where 7 is a dummy value
  let r = Math.floor(Math.random() * (PIECE_LIST.length + 1));
  const tempPieceId = r !== PIECE_LIST.length ? PIECE_LIST[r][2] : "";
  if (
    r == PIECE_LIST.length || // Re-roll dummy value
    tempPieceId === previousPieceId || // Re-roll repeat piece
    (GameSettings.shouldReduceLongBars() && tempPieceId == "I") // Re-roll I pieces when drought mode on
  ) {
    // Reroll once for repeats (or dummy) to reduce repeated pieces
    r = Math.floor(Math.random() * PIECE_LIST.length);
  }
  const nextPieceData = PIECE_LIST[r];
  return nextPieceData[2]; // Return the string ID of the new piece
}
