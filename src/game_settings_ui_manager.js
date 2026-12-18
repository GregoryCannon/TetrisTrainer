import { DASSpeed, DASBehavior, StartingBoardType } from "./constants";
import { fullscreen } from "./fullscreen";
import {
  SettingType,
  SITE_DEFAULTS,
  STANDARD_PRESET,
  STANDARD_TAPPER_PRESET,
} from "./game_settings_presets";

const dasSpeedDropdown = document.getElementById("das-speed-dropdown");
const dasBehaviorDropdown = document.getElementById("das-behavior-dropdown");
const gameSpeedDropdown = document.getElementById("game-speed-dropdown");
const startingBoardDropdown = document.getElementById("starting-board");
const droughtCheckbox = document.getElementById("drought-checkbox");
// const diggingHintsCheckbox = document.getElementById("digging-hints-checkbox");
// const parityHintsCheckbox = document.getElementById("parity-hints-checkbox");
const transition10Checkbox = document.getElementById("transition-10-checkbox");
const pieceSequenceText = document.getElementById("piece-sequence");
const levelSelectElement = document.getElementById("level-select");
const fullscreenCheckbox = document.getElementById("fullscreen-checkbox");
const theoryModeCheckbox = document.getElementById("theory-mode-checkbox");

const playerSettings = getUserPreferencesFromCookie();

/* List of DAS speeds in order that they're listed in the UI dropdown.
   This essentially acts as a lookup table because the <option>s in the HTML have 
   value according to the index here. 
   e.g. value="2" maps to index 2, etc. */
const DAS_SPEED_LIST = [
  DASSpeed.STANDARD,
  DASSpeed.SLOW_MEDIUM,
  DASSpeed.MEDIUM,
  DASSpeed.FAST,
  DASSpeed.FASTDAS,
];

/* List of DAS charging behaviors in order that they're listed in the UI dropdown.
     This essentially acts as a lookup table because the <option>s in the HTML have 
     value according to the index here. 
     e.g. value="2" maps to index 2, etc. */
const DAS_BEHAVIOR_LIST = [
  DASBehavior.STANDARD,
  DASBehavior.ALWAYS_CHARGED,
  DASBehavior.CHARGE_ON_PIECE_SPAWN,
];

/* List of starting board types in order that they're listed in the UI dropdown. */
const STARTING_BOARD_LIST = [
  StartingBoardType.EMPTY,
  StartingBoardType.DIG_PRACTICE,
  StartingBoardType.CUSTOM,
];

function saveUserPreferencesToCookie() {
  document.cookie =
    "userPrefs=" +
    escape(JSON.stringify(playerSettings)) +
    "; expires=Thu, 18 Dec 2030 12:00:00 UTC";
  console.log("cookie:", document.cookie);
}

function getUserPreferencesFromCookie() {
  if (document.cookie) {
    const userPrefsCookie = document.cookie
      .split("; ")
      .find((row) => row.startsWith("userPrefs="));
    if (userPrefsCookie) {
      try {
        const parsed = JSON.parse(unescape(userPrefsCookie.split("=")[1]));
        return Object.assign({}, SITE_DEFAULTS, parsed);
      } catch (err) {
        // Corrupt or unrecognized cookie value: fall through to the site
        // defaults instead of crashing startup.
      }
    }
  }
  return JSON.parse(JSON.stringify(SITE_DEFAULTS));
}

function onLevelChanged() {
  // Select the button corresponding to the current level, if there is one
  for (const button of document.getElementById("level-choice-buttons")
    .children) {
    if (button.id.split("-")[1] === levelSelectElement.value) {
      button.classList.add("selected");
    } else {
      button.classList.remove("selected");
    }
  }
}

function addOnChangeListeners() {
  // When user changes a preference manually, associate it with their user cookie so the preference is remembered
  dasSpeedDropdown.addEventListener("change", (e) => {
    playerSettings["DASSpeed"] = getDASSpeed();
    saveUserPreferencesToCookie();
  });
  dasBehaviorDropdown.addEventListener("change", (e) => {
    playerSettings["DASBehavior"] = getDASBehavior();
    saveUserPreferencesToCookie();
  });
  // diggingHintsCheckbox.addEventListener("change", (e) => {
  //   playerSettings["DiggingHintsEnabled"] = getDiggingHintsEnabled();
  //   saveUserPreferencesToCookie();
  // });
  // parityHintsCheckbox.addEventListener("change", (e) => {
  //   playerSettings["ParityHintsEnabled"] = getParityHintsEnabled();
  //   saveUserPreferencesToCookie();
  // });

  if (fullscreen.available()) {
    fullscreenCheckbox.disabled = false;

    fullscreenCheckbox.onchange = () => {
      if (fullscreen.enabled()) {
        fullscreen.exit();
        fullscreenCheckbox.checked = false;
      } else {
        let gameContainer = document.querySelector("#game-container");
        if (gameContainer) {
          console.log("enable sullsce");
          fullscreen.enter(gameContainer);
          fullscreenCheckbox.checked = true;
        }
      }
    };

    fullscreen.change(() => {
      fullscreenCheckbox.checked = fullscreen.enabled() ? true : false;
    });
  }

  // Also update the level select buttons
  levelSelectElement.addEventListener("change", (e) => {
    onLevelChanged();
  });
}
addOnChangeListeners();

// Assign on click listeners, e.g. #level-0 sets it to 0.
[0, 5, 8, 9, 15, 18, 19, 29].forEach((num) => {
  document.getElementById("level-" + num).addEventListener("click", (e) => {
    levelSelectElement.value = num;
    onLevelChanged();

    // Update the starting level in cookies
    playerSettings["StartingLevel"] = getStartingLevel();
    saveUserPreferencesToCookie();
  });
});

function setSetting(settingName, value) {
  switch (settingName) {
    case "DASSpeed":
      dasSpeedDropdown.value = DAS_SPEED_LIST.findIndex((x) => x == value);
      break;
    case "DASBehavior":
      dasBehaviorDropdown.value = DAS_BEHAVIOR_LIST.findIndex(
        (x) => x == value
      );
      break;
    case "DroughtModeEnabled":
      droughtCheckbox.checked = value;
      break;
    // case "DiggingHintsEnabled":
    //   diggingHintsCheckbox.checked = value;
    //   break;
    case "GameSpeedMultiplier":
      gameSpeedDropdown.value = value;
      break;
    // case "ParityHintsEnabled":
    //   parityHintsCheckbox.checked = value;
    //   break;
    case "PieceSequence":
      pieceSequenceText.value = value;
      break;
    case "Transition10Lines":
      transition10Checkbox.checked = value;
      break;
    case "StartingBoardType":
      startingBoardDropdown.value = STARTING_BOARD_LIST.findIndex(
        (x) => x == value
      );
      break;
    case "StartingLevel":
      levelSelectElement.value = value;
      onLevelChanged();
      break;
    case "TheoryModeEnabled":
      if (theoryModeCheckbox) {
        theoryModeCheckbox.checked = Boolean(value);
      }
      break;
  }
}

export function getStartingLevel() {
  const tempLevel = parseInt(levelSelectElement.value);
  return Math.max(tempLevel, 0);
}

export function getTransition10Lines() {
  return transition10Checkbox.checked;
}

export function getDroughtModeEnabled() {
  return droughtCheckbox.checked;
}

export function getDiggingHintsEnabled() {
  return false;
  // return diggingHintsCheckbox.checked;
}

export function getParityHintsEnabled() {
  return false;
  // return parityHintsCheckbox.checked;
}

export function getGameSpeedMultiplier() {
  return gameSpeedDropdown.value;
}

export function getDASSpeed() {
  const speedIndex = parseInt(dasSpeedDropdown.value);
  return DAS_SPEED_LIST[speedIndex];
}

export function getDASBehavior() {
  const behaviorIndex = parseInt(dasBehaviorDropdown.value);
  return DAS_BEHAVIOR_LIST[behaviorIndex];
}

export function getPieceSequence() {
  const sequenceRaw = pieceSequenceText.value;
  const allCaps = sequenceRaw.toUpperCase();
  let cleansedStr = "";
  for (const char of allCaps) {
    if (["I", "O", "L", "J", "T", "S", "Z"].includes(char)) {
      cleansedStr += char;
    }
  }
  return cleansedStr;
}

export function getStartingBoardType() {
  return STARTING_BOARD_LIST[startingBoardDropdown.value];
}

export function getTheoryModeEnabled() {
  return theoryModeCheckbox ? theoryModeCheckbox.checked : false;
}

export function setGameplaySettingsLocked(locked) {
  const isLocked = Boolean(locked);
  const controlsToLock = [
    dasSpeedDropdown,
    dasBehaviorDropdown,
    gameSpeedDropdown,
    startingBoardDropdown,
    droughtCheckbox,
    transition10Checkbox,
    pieceSequenceText,
    levelSelectElement,
    theoryModeCheckbox,
  ];
  for (const el of controlsToLock) {
    if (el) {
      el.disabled = isLocked;
    }
  }
  const levelButtons = document.querySelectorAll(".level-button");
  for (const btn of levelButtons) {
    btn.disabled = isLocked;
  }
}

/* ---------- PRESETS ----------- */

export function loadPreset(presetObj) {
  const settingsList = [
    ["DASSpeed", dasSpeedDropdown],
    ["DASBehavior", dasBehaviorDropdown],
    ["DroughtModeEnabled", droughtCheckbox],
    // ["DiggingHintsEnabled", diggingHintsCheckbox],
    ["GameSpeedMultiplier", gameSpeedDropdown],
    // ["ParityHintsEnabled", parityHintsCheckbox],
    ["PieceSequence", pieceSequenceText],
    ["Transition10Lines", transition10Checkbox],
    ["StartingBoardType", startingBoardDropdown],
    ["StartingLevel", levelSelectElement],
  ];
  if (theoryModeCheckbox) {
    settingsList.push(["TheoryModeEnabled", theoryModeCheckbox]);
  }

  for (const entry of settingsList) {
    const key = entry[0];
    const inputElement = entry[1];
    const containerToHighlight =
      key == "StartingLevel"
        ? inputElement.parentElement
        : inputElement.parentElement.parentElement;
    const containerToDisable = inputElement.parentElement.parentElement;
    if (key in presetObj) {
      // Specified in the preset
      setSetting(key, presetObj[key].value);

      // Highlight that section to indicate it was changed by the preset
      containerToHighlight.classList.add("selected-row");
      if (presetObj[key].type == SettingType.REQUIRED) {
        containerToDisable.classList.add("disabled-row");
      }
    } else {
      // Not specified in the preset
      setSetting(key, playerSettings[key]);

      // Remove any highlights on that section
      containerToHighlight.classList.remove("selected-row");
      containerToDisable.classList.remove("disabled-row");
    }
  }
}
