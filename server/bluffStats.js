'use strict';

/**
 * Lifetime Bluff stats for one player, from their recorded Bluff matches. Pure - the DB read is
 * in server/accounts.js (bluffStatsFor). Explained to players in account.html's "How it works" tab.
 *
 * - ranking: share of all the opponents you ever sat with that you outlasted. Summed across
 *   matches rather than averaged per match, so 2nd of 8 (beat 6 of 7) weighs more than 3rd of 3
 *   (beat 0 of 2): together 6 / 9 = 0.67.
 * - luck: average hand strength (server/games/bluffHandScore.js), every hand weighted equally.
 * - calls: bluff calls made and how many were right; how often others called bluff on them and how
 *   often that caught them. `called` only covers matches that saved calledButTrue: older ones only
 *   stored the times they were caught, which would make everyone look like they always bluff.
 * - luckVsSkill: results (ranking) minus cards (luck), over only the matches that have both, so
 *   the two numbers cover the same games. Both average about 0.5, so the difference shows whether
 *   a player finishes better or worse than their cards. Needs LUCK_VS_SKILL_MIN_MATCHES matches.
 */

const LUCK_VS_SKILL_MIN_MATCHES = 5;
const LUCK_VS_SKILL_MARGIN = 0.1;

const round3 = (x) => Math.round(x * 1000) / 1000;

/**
 * Where the player finished, 1 = winner. Bluff saves details.place; a match recorded without it
 * falls back to points, which Bluff hands out as fieldSize - place + 1 (winner = fieldSize).
 */
function placeOf(row) {
  const place = Number(row.details && row.details.place);
  if (Number.isInteger(place) && place >= 1) return place;
  const points = Number(row.points);
  return Number.isFinite(points) ? row.field - points + 1 : null;
}

function luckVsSkillLabel(diff) {
  if (diff >= LUCK_VS_SKILL_MARGIN) return 'above';
  if (diff <= -LUCK_VS_SKILL_MARGIN) return 'below';
  return 'even';
}

/**
 * rows: one per Bluff match the player was in: { details, points, field } where field is how
 * many players were at the table. Returns null when there's nothing to show, else
 * { ranking, luck, luckVsSkill, calls }, each null until it has data:
 *   ranking:     { matches, beaten, faced, share }
 *   luck:        { hands, avg, bestHand, bestHandScore }
 *   luckVsSkill: { matches, cards, results, diff, label: 'above' | 'even' | 'below' }
 *   calls:       { made, correct, accuracy, called, caught, caughtShare } (the shares are null at 0)
 *                (luckVsSkill with matches < LUCK_VS_SKILL_MIN_MATCHES -> { matches, needed } only)
 */
function summarizeBluffStats(rows) {
  let matches = 0;
  let beaten = 0;
  let faced = 0;
  let hands = 0;
  let scoreSum = 0;
  let best = null;
  let correct = 0;
  let wrong = 0;
  let caught = 0;
  let calledButTrue = 0;
  // The same two sums, but only over matches that also have hand scores.
  let pairedMatches = 0;
  let pairedBeaten = 0;
  let pairedFaced = 0;
  let pairedHands = 0;
  let pairedScoreSum = 0;

  for (const row of rows || []) {
    const field = Number(row.field);
    const place = placeOf(row);
    const ranked = field >= 2 && place != null && place >= 1 && place <= field;
    const opponents = ranked ? field - 1 : 0;
    const outlasted = ranked ? field - place : 0;
    if (ranked) {
      matches += 1;
      beaten += outlasted;
      faced += opponents;
    }

    const d = row.details || {};
    correct += Number(d.correctCalls) || 0;
    wrong += Number(d.wrongCalls) || 0;
    if (d.calledButTrue != null) {
      caught += Number(d.caughtBluffing) || 0;
      calledButTrue += Number(d.calledButTrue) || 0;
    }
    const dealt = Number(d.handsDealt) || 0;
    const sum = Number(d.handScoreSum) || 0;
    if (dealt > 0) {
      hands += dealt;
      scoreSum += sum;
      const bestScore = Number(d.bestHandScore);
      if (d.bestHand && Number.isFinite(bestScore) && (!best || bestScore > best.score)) {
        best = { score: bestScore, hand: d.bestHand };
      }
      if (ranked) {
        pairedMatches += 1;
        pairedBeaten += outlasted;
        pairedFaced += opponents;
        pairedHands += dealt;
        pairedScoreSum += sum;
      }
    }
  }

  const ranking = faced ? { matches, beaten, faced, share: round3(beaten / faced) } : null;
  const luck = hands
    ? { hands, avg: round3(scoreSum / hands), bestHand: best ? best.hand : null, bestHandScore: best ? best.score : null }
    : null;

  let luckVsSkill = null;
  if (pairedMatches >= LUCK_VS_SKILL_MIN_MATCHES) {
    const cards = round3(pairedScoreSum / pairedHands);
    const results = round3(pairedBeaten / pairedFaced);
    const diff = round3(results - cards);
    luckVsSkill = { matches: pairedMatches, cards, results, diff, label: luckVsSkillLabel(diff) };
  } else if (pairedMatches > 0) {
    luckVsSkill = { matches: pairedMatches, needed: LUCK_VS_SKILL_MIN_MATCHES };
  }

  const made = correct + wrong;
  const called = caught + calledButTrue;
  const calls =
    made || called
      ? {
          made,
          correct,
          accuracy: made ? round3(correct / made) : null,
          called,
          caught,
          caughtShare: called ? round3(caught / called) : null,
        }
      : null;

  if (!ranking && !luck && !calls) return null;
  return { ranking, luck, luckVsSkill, calls };
}

module.exports = { summarizeBluffStats, LUCK_VS_SKILL_MIN_MATCHES, LUCK_VS_SKILL_MARGIN };
