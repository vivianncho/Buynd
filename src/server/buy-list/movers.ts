/** Movers: computed only from items the user already tracks. */
import type { ItemView } from "./views";

const usable = (v: ItemView) => v.item.active && v.stats && v.stats.observationCount >= 2;

export function computeMovers(views: ItemView[], limit = 5) {
  const list = views.filter(usable);
  return {
    biggestDrops: list
      .filter((v) => v.stats!.changeSinceStartPct <= -1)
      .sort((a, b) => a.stats!.changeSinceStartPct - b.stats!.changeSinceStartPct)
      .slice(0, limit),
    nearLows: list
      .filter((v) => v.stats!.pctAboveTrackedLow <= 5)
      .sort((a, b) => a.stats!.pctAboveTrackedLow - b.stats!.pctAboveTrackedLow)
      .slice(0, limit),
    bestScores: list
      .filter((v) => v.score && v.score.recommendation !== "INSUFFICIENT_DATA")
      .sort((a, b) => b.score!.score - a.score!.score)
      .slice(0, limit),
    recentlyImproved: list
      .filter((v) => v.score && v.previousScore && v.score.score > v.previousScore.score)
      .sort((a, b) => b.score!.score - b.previousScore!.score - (a.score!.score - a.previousScore!.score))
      .slice(0, limit),
  };
}
