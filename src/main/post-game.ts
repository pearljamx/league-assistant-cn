import type { Phase } from "../shared/types";
import { AppError } from "./errors";

export const HONOR_BALLOT = "/lol-honor-v2/v1/ballot";
export const CURRENT_SEQUENCE = "/lol-pre-end-of-game/v1/currentSequenceEvent";
const POST_GAME = new Set(["WaitingForStats", "PreEndOfGame", "EndOfGame"]);
const RETRY_MS = [180, 320, 600, 1000, 1500, 2500];
const MAX_CHECKS = 16;
const MAX_WRITES = 5;

interface Context {
  owner: string;
  phase: Phase;
  playAgain: boolean;
  skipHonor: boolean;
}
interface Round {
  owner: string;
  phase: Phase;
  playAgain: boolean;
  since: number;
  checks: number;
  honorAttempts: number;
  skipped: boolean;
  checkCelebration: boolean;
  celebrationClosed: boolean;
  returnAttempts: number;
  requestedIn: Phase | null;
  blocked: boolean;
  busy: boolean;
  revision: number;
}
interface Ballot {
  gameId?: number | string;
  eligiblePlayers?: unknown[];
  honoredPlayers?: unknown[];
}

/** 赞誉、结算和回房属于同一局。阶段变化优先于旧的读取，已提交的操作不随轮询重复。 */
export class PostGame {
  private round: Round | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private context: () => Context | null,
    private request: (
      path: string,
      method?: string,
      body?: unknown,
    ) => Promise<any>,
    private report: (message: string) => void,
  ) {}

  cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.round = null;
  }

  update(event?: "ballot" | "celebration") {
    const ctx = this.context();
    if (
      !ctx ||
      !POST_GAME.has(ctx.phase) ||
      !(ctx.playAgain || ctx.skipHonor)
    ) {
      const returned =
        ctx?.phase === "Lobby" &&
        ctx.owner === this.round?.owner &&
        this.round?.requestedIn;
      this.cancel();
      if (returned) this.report("已回到房间");
      return;
    }
    if (this.round?.owner !== ctx.owner) {
      this.cancel();
      this.round = {
        owner: ctx.owner,
        phase: ctx.phase,
        playAgain: ctx.playAgain,
        since: Date.now(),
        checks: 0,
        honorAttempts: 0,
        skipped: false,
        checkCelebration: false,
        celebrationClosed: false,
        returnAttempts: 0,
        requestedIn: null,
        blocked: false,
        busy: false,
        revision: 0,
      };
    } else {
      const round = this.round;
      if (round.phase !== ctx.phase || round.playAgain !== ctx.playAgain) {
        round.phase = ctx.phase;
        round.playAgain = ctx.playAgain;
        round.since = Date.now();
        round.checks = 0;
        round.returnAttempts = 0;
      } else if (
        !event ||
        (event === "ballot" ? round.skipped : round.celebrationClosed)
      )
        return;
    }
    this.round.checkCelebration =
      ctx.playAgain &&
      ctx.phase === "PreEndOfGame" &&
      !this.round.celebrationClosed &&
      (event === "celebration" ||
        !this.round.checks ||
        this.round.checkCelebration);
    this.round.revision++;
    if (!this.round.busy) this.schedule(this.round, 0);
  }

  // 某些客户端提前接受回房请求，却只推进到了结算页。给正常转场留出时间，
  // 若此后仍在 EndOfGame，按实时阶段补发一次，已在结算页接受的请求不重复。
  private needsFinalReturn(round: Round) {
    return (
      round.playAgain &&
      round.phase === "EndOfGame" &&
      !!round.requestedIn &&
      round.requestedIn !== "EndOfGame"
    );
  }

  private schedule(round: Round, delay: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (round.blocked) return;
    const finalReturn = this.needsFinalReturn(round);
    const done = (round.requestedIn && !finalReturn) || !round.playAgain;
    if (finalReturn) delay = Math.max(delay, 1600 - (Date.now() - round.since));
    if (
      done &&
      !round.checkCelebration &&
      (round.skipped ||
        round.phase === "EndOfGame" ||
        round.honorAttempts >= MAX_WRITES)
    )
      return;
    if (round.checks >= MAX_CHECKS || round.returnAttempts >= MAX_WRITES) {
      if (!done) this.report("客户端尚未允许回房，请手动返回。");
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.step(round);
    }, delay);
  }

  private async step(round: Round) {
    const { revision, phase } = round;
    const current = () => {
      const ctx = this.context();
      return (
        this.round === round &&
        round.revision === revision &&
        ctx?.owner === round.owner &&
        ctx.phase === phase &&
        ctx.playAgain === round.playAgain &&
        (ctx.playAgain || ctx.skipHonor)
      );
    };
    if (!current()) return;
    round.busy = true;
    round.checks++;
    try {
      // 新版先读实际选票。客户端可能先进入 PreEndOfGame，稍后才创建选票。
      if (
        !round.skipped &&
        phase !== "EndOfGame" &&
        round.honorAttempts < MAX_WRITES
      ) {
        const ballot: Ballot | null = await this.request(HONOR_BALLOT).catch(
          (error) => {
            if (error instanceof AppError && error.status === 404) return null;
            throw error;
          },
        );
        if (!current()) return;
        if (ballot && /^[1-9]\d*$/.test(String(ballot.gameId))) {
          // 玩家已经亲自选择时，留给玩家确认，绝不代交其选票。
          if (ballot.honoredPlayers?.length) return;
          const modern = Array.isArray(ballot.honoredPlayers);
          const legacy = !modern && Array.isArray(ballot.eligiblePlayers);
          if (modern || legacy) {
            round.honorAttempts++;
            const result = modern
              ? await this.request("/lol-honor/v1/ballot", "POST")
              : await this.request("/lol-honor-v2/v1/honor-player", "POST", {
                  gameId: ballot.gameId,
                  honorCategory: "OPT_OUT",
                  summonerId: 0,
                });
            if (result === false) return;
            round.skipped = true;
            if (!current()) return;
            if (!round.playAgain) this.report("已跳过赞誉");
          }
        }
      }
      // 部分模式在赞誉后显示任务庆祝页。仅在自动回房时关闭这一种展示页。
      if (round.checkCelebration) {
        const sequence = await this.request(CURRENT_SEQUENCE).catch((error) => {
          if (
            error instanceof AppError &&
            [401, 403].includes(error.status ?? 0)
          )
            throw error;
          return null;
        });
        if (!current()) return;
        round.checkCelebration = false;
        if (sequence?.name === "missions-celebration") {
          round.celebrationClosed = true;
          await this.request(
            "/lol-pre-end-of-game/v1/complete/missions-celebration",
            "POST",
          );
          if (!current()) return;
        }
      }
      // 有些模式没有赞誉或不会再推送阶段。正常结算和空票完成后均立即尝试回房。
      const grace = phase === "WaitingForStats" ? 6000 : 1000;
      if (
        round.playAgain &&
        (!round.requestedIn || this.needsFinalReturn(round)) &&
        current() &&
        (phase === "EndOfGame" ||
          round.skipped ||
          Date.now() - round.since >= grace)
      ) {
        // 空票提交时可能已经手动回到了房间；写入前复核客户端的即时阶段。
        const actual = await this.request("/lol-gameflow/v1/gameflow-phase");
        if (!current() || (actual !== phase && actual !== "EndOfGame")) return;
        round.returnAttempts++;
        const result = await this.request("/lol-lobby/v2/play-again", "POST");
        if (result !== false) {
          round.requestedIn = actual;
          if (current()) this.report("正在返回房间");
        }
      }
    } catch (error) {
      if (!current()) return;
      // 只重试客户端明确拒绝的临时状态。断线、权限错误或写入结果未知时不重放。
      if (
        !(
          error instanceof AppError &&
          [400, 404, 409, 422, 500, 502, 503, 504].includes(error.status ?? 0)
        )
      ) {
        round.blocked = true;
        this.report("结算操作未完成，请在客户端手动操作。");
      }
    } finally {
      round.busy = false;
      if (this.round === round) {
        const wait = RETRY_MS[Math.min(round.checks - 1, RETRY_MS.length - 1)];
        this.schedule(round, revision === round.revision ? wait : 0);
      }
    }
  }
}
