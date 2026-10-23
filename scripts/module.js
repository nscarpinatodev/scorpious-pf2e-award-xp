import { MODULE_ID, computeEncounterXP, getEncounterAward } from "./xp-calculator.js";
import { AwardXPApp } from "./award-app.js";

/* -------------------------------------------- */
/*  Settings                                    */
/* -------------------------------------------- */

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "autoPromptOnCombatEnd", {
    name: "SCORPXP.Settings.AutoPrompt",
    hint: "SCORPXP.Settings.AutoPromptHint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  // Public API for macros and other modules.
  game.modules.get(MODULE_ID).api = {
    openAwardDialog: (config) => AwardXPApp.open(config),
    computeEncounterXP,
    getEncounterAward
  };
});

/* -------------------------------------------- */
/*  Combat end -> confirmation dialog           */
/* -------------------------------------------- */

Hooks.on("preDeleteCombat", (combat) => {
  if (!game.user.isGM) return;
  if (!game.settings.get(MODULE_ID, "autoPromptOnCombatEnd")) return;
  if (!combat.started) return; // an encounter that was only staged, never run

  const award = getEncounterAward(combat);
  if (!award) return; // nothing to award (no PCs or no opposition)

  // Threat labels are shared by the PF2e and SF2e systems.
  const rating = game.i18n.localize(`PF2E.Encounter.Budget.Threats.${award.rating}`);

  AwardXPApp.open({
    xp: award.xp,
    reason: game.i18n.format("SCORPXP.Encounter.Reason", { rating }),
    rating,
    isEncounter: true,
    recipients: award.recipients
  });
});

/* -------------------------------------------- */
/*  Manual entry point in the token controls    */
/* -------------------------------------------- */

Hooks.on("getSceneControlButtons", (controls) => {
  if (!game.user.isGM) return;

  // Scene controls are a record keyed by control name (v13+); attach to the
  // token layer's toolset.
  const tools = controls.tokens?.tools;
  if (!tools) return;

  tools["scorpious-award-xp"] = {
    name: "scorpious-award-xp",
    title: "SCORPXP.Control.AwardXP",
    icon: "fa-solid fa-trophy",
    order: Object.keys(tools).length,
    button: true,
    visible: true,
    onChange: () => AwardXPApp.open()
  };
});
