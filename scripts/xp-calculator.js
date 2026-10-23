/**
 * XP calculation helpers.
 *
 * Works with both the PF2e and SF2e systems, which share a codebase and expose
 * the same `game.pf2e` namespace. Encounter awards come from the system's own
 * encounter analysis (`combat.metrics`) so they always match the award shown
 * in the encounter tracker; the fallback delegates to
 * `game.pf2e.gm.calculateXP(partyLevel, partySize, npcLevels, hazards, { pwol })`,
 * so we always match the system's budgets and honour the
 * Proficiency-Without-Level variant.
 */

export const MODULE_ID = "scorpious-pf2e-award-xp";

/**
 * Whether an actor is a "real" PC: a character that isn't an eidolon or minion.
 * Mirrors the system's `isReallyPC` helper, which isn't exported.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function isReallyPC(actor) {
  const traits = actor?.system.traits?.value ?? [];
  return actor?.type === "character" && !["eidolon", "minion"].some((t) => traits.includes(t));
}

/**
 * Unique actors of an encounter's combatants.
 * @param {Combat} combat
 * @returns {Actor[]}
 */
function getCombatantActors(combat) {
  const actors = (combat?.combatants ?? []).map((c) => c.actor).filter((a) => !!a);
  return [...new Set(actors)];
}

/**
 * Party PCs participating in a given encounter. Eidolons and minions are
 * excluded so they don't inflate the party size.
 * @param {Combat} combat
 * @returns {Actor[]}
 */
export function getEncounterPCs(combat) {
  return getCombatantActors(combat).filter((a) => a.alliance === "party" && isReallyPC(a));
}

/**
 * Opposition actors (NPCs + hazards) in an encounter. Minions are excluded, as
 * they don't count toward an encounter's XP budget.
 * @param {Combat} combat
 * @returns {Actor[]}
 */
export function getOpposition(combat) {
  return getCombatantActors(combat).filter(
    (a) => (a.alliance === "opposition" || a.type === "hazard") && !a.traits?.has("minion")
  );
}

/**
 * Compute the XP earned from an encounter from its combatants alone.
 * @param {Combat} combat
 * @returns {{pcs: Actor[], partyLevel: number, result: object}|null}
 *   `result` is the object returned by the system's calculateXP, or null when
 *   there is nothing to award (no PCs or no opposition).
 */
export function computeEncounterXP(combat) {
  const pcs = getEncounterPCs(combat);
  const opposition = getOpposition(combat);
  if (!pcs.length || !opposition.length) return null;

  const pcLevels = pcs.map((a) => a.level ?? a.system.details.level.value);
  const partyLevel = Math.round(pcLevels.reduce((a, b) => a + b, 0) / pcLevels.length);

  // NPC/creature opposition contributes levels; hazards are passed as actors
  // because the system reads `hazard.isComplex` and `hazard.level`.
  const npcLevels = opposition
    .filter((a) => a.type === "npc" || a.type === "character")
    .map((a) => a.level ?? a.system.details.level.value);
  const hazards = opposition.filter((a) => a.type === "hazard");

  const pwol = game.pf2e?.settings?.variants?.pwol?.enabled ?? false;
  const result = game.pf2e.gm.calculateXP(partyLevel, pcs.length, npcLevels, hazards, { pwol });

  return { pcs, partyLevel, result };
}

/**
 * The XP award for an encounter. Prefers the system's encounter metrics, which
 * award every member of the party actor (scaled by how many took part), and
 * falls back to the participating PCs when the system has no metrics (e.g. no
 * PCs belong to the party actor).
 * @param {Combat} combat
 * @returns {{xp: number, rating: string, recipients: Actor[]}|null}
 */
export function getEncounterAward(combat) {
  const metrics = combat?.metrics;
  if (metrics?.award?.recipients?.length) {
    return { xp: metrics.award.xp, rating: metrics.threat, recipients: metrics.award.recipients };
  }

  const data = computeEncounterXP(combat);
  if (!data) return null;
  return { xp: data.result.xpPerPlayer, rating: data.result.rating, recipients: data.pcs };
}

/**
 * Add XP to a set of actors. The system tracks XP as a running total in
 * `system.details.xp.value`; leveling up is left to the players.
 * @param {Actor[]} destinations
 * @param {number} amount
 * @returns {Promise<Actor[]>} the actors that were successfully updated
 */
export async function awardXP(destinations, amount) {
  const xp = Number(amount);
  if (!Number.isFinite(xp) || xp === 0 || !destinations?.length) return [];

  const updated = [];
  for (const actor of destinations) {
    try {
      const current = Number(actor.system.details.xp.value) || 0;
      await actor.update({ "system.details.xp.value": current + Math.trunc(xp) });
      updated.push(actor);
    } catch (err) {
      ui.notifications.warn(`${actor.name}: ${err.message}`);
      console.error(`${MODULE_ID} | Failed to award XP to ${actor.name}`, err);
    }
  }
  return updated;
}
