import { expect, it } from "vitest";
import { parseSurrender, teamVotes } from "../src/shared/surrender";
import type { LiveGame, SurrenderVote } from "../src/shared/types";

const vote: SurrenderVote = {
  yes: 4,
  no: 0,
  own: "yes",
  left: 0.8,
  bottom: 0.66,
};
const game = (): LiveGame => ({
  status: "live",
  phase: "InProgress",
  gameTime: 480,
  mode: "hex",
  updatedAt: "",
  message: "",
  players: Array.from({ length: 10 }, (_, n) => ({
    key: String(n),
    puuid: null,
    riotId: "玩家" + n + "#TEST",
    championId: 1,
    teamId: n < 5 ? 100 : 200,
    kills: 1,
    deaths: 1,
    assists: 1,
    level: 10,
    items: [],
    isSelf: n === 8,
    identityHidden: n === 6,
  })),
});

it("只展示本队可公开的名字，四比零不推断其他四人的投票", () => {
  const rows = teamVotes(game(), vote);
  expect(rows.map((row) => row.key)).toEqual(["5", "6", "7", "8", "9"]);
  expect(rows[1].name).toBeNull();
  expect(rows.map((row) => row.choice)).toEqual([
    "unknown",
    "unknown",
    "unknown",
    "yes",
    "unknown",
  ]);
  expect(rows.filter((row) => row.fromCounts)).toHaveLength(0);
});

it("可确定的全员投票与混合票分开，不将发起投降标题当作本人发起", () => {
  const live = game();
  expect(
    teamVotes(live, { ...vote, no: 1, own: "no" }).map((r) => r.choice),
  ).toEqual(["yes", "yes", "yes", "no", "yes"]);
  expect(
    teamVotes(live, { ...vote, no: 1, own: "yes" }).filter(
      (r) => r.choice === "unknown",
    ),
  ).toHaveLength(4);
  expect(
    teamVotes(live, { ...vote, yes: 5, own: "unknown" }).every(
      (r) => r.choice === "yes" && r.fromCounts,
    ),
  ).toBe(true);
  expect(teamVotes(live, { ...vote, own: "started" })[3].choice).toBe(
    "started",
  );
  live.players.pop();
  expect(
    teamVotes(live, { ...vote, no: 1, own: "no" }).filter(
      (r) => r.choice === "unknown",
    ),
  ).toHaveLength(3);
});

it("身份和队伍无法确认时没有名单，不靠行序英雄猜测", () => {
  const live = game();
  expect(teamVotes(null, vote)).toEqual([]);
  expect(teamVotes({ ...live, status: "selection" }, vote)).toEqual([]);
  live.players[8].teamId = 0;
  expect(teamVotes(live, vote)).toEqual([]);
  live.players[4].isSelf = true;
  expect(teamVotes(live, vote)).toEqual([]);
  live.players[4].isSelf = live.players[8].isSelf = false;
  expect(teamVotes(live, vote)).toEqual([]);
});

it("五格票数、对话框位置和本人选择均校验，拒绝矛盾数据和额外字段", () => {
  expect(parseSurrender({ ...vote, arbitraryNames: ["x"] })).toEqual(vote);
  for (const value of [
    null,
    {},
    { ...vote, no: 2 },
    { ...vote, no: -1 },
    { ...vote, yes: 1.4 },
    { ...vote, yes: 0 },
    { ...vote, own: "no" },
    { ...vote, own: "maybe" },
    { ...vote, left: NaN },
    { ...vote, bottom: 11 },
  ])
    expect(parseSurrender(value)).toBeUndefined();
});
