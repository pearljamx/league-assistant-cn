import type { LiveGame, SurrenderVote } from "./types";

/** 来自屏幕的五格票数，票格先后无法对应队伍顺序。拒绝缺项、矛盾或越界结果。 */
export function parseSurrender(value: unknown): SurrenderVote | undefined {
  if (!value || typeof value !== "object") return;
  const { yes, no, own, left, bottom } = value as SurrenderVote;
  if (
    !Number.isInteger(yes) ||
    !Number.isInteger(no) ||
    yes < 1 ||
    no < 0 ||
    yes + no > 5 ||
    !["started", "yes", "no", "unknown"].includes(own) ||
    (own === "no" && !no) ||
    !Number.isFinite(left) ||
    left < 0.35 ||
    left > 1 ||
    !Number.isFinite(bottom) ||
    bottom < 0.2 ||
    bottom > 1
  )
    return;
  return { yes, no, own, left, bottom };
}

export function teamVotes(game: LiveGame | null, vote: SurrenderVote) {
  const players = game?.status === "live" ? game.players : [];
  const selves = players.filter((player) => player.isSelf);
  const self = selves.length === 1 ? selves[0] : null;
  const allies =
    self && [100, 200].includes(self.teamId)
      ? players.filter((row) => row.teamId === self.teamId)
      : [];
  if (!allies.length || allies.length > 5) return [];
  // 只有满五格且其余所有人的选择都相同时，汇总票数才足以确定每人的选择。
  const full = allies.length === 5 && vote.yes + vote.no === 5;
  const otherYes =
    vote.yes - Number(vote.own === "yes" || vote.own === "started");
  const otherNo = vote.no - Number(vote.own === "no");
  const common =
    full && otherNo === 0 ? "yes" : full && otherYes === 0 ? "no" : "unknown";
  return allies.map(
    (player) =>
      ({
        key: player.key,
        isSelf: player.isSelf,
        name: player.identityHidden ? null : player.riotId,
        choice: player.isSelf && vote.own !== "unknown" ? vote.own : common,
        fromCounts:
          common !== "unknown" && (!player.isSelf || vote.own === "unknown"),
      }) as const,
  );
}
