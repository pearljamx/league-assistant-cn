<script setup lang="ts">
import {
  computed,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  ref,
  watch,
} from "vue";
import {
  ChevronRight,
  ClipboardCopy,
  MessageSquareText,
  Radio,
  RefreshCw,
  Users,
} from "@lucide/vue";
import { api, unwrap } from "../api";
import {
  browseHero,
  encounterRevision,
  champions,
  catalog,
  notify,
  openPlayer,
  settings,
  state,
} from "../store";
import {
  date,
  duration,
  matchMode,
  modeName,
  percent,
  playerTagNames,
  tierName,
} from "../format";
import {
  premadeGroups,
  streakOf,
  type RecentGame,
} from "../../../shared/live-tags";
import {
  completeRiotId,
  publicPuuid,
  verifiedPuuid,
} from "../../../shared/public-identity";
import ChampionIcon from "../components/ChampionIcon.vue";
import LiveMatchDialog from "../components/player/LiveMatchDialog.vue";
import type {
  EncounterSummary,
  Overview,
  LiveGame,
  LivePlayer,
  Match,
  PlayerNote,
  RankedEntry,
  Selection,
} from "../../../shared/types";

/** 卡片战绩列表的一行，只保留展示所需字段。 */
interface RecentRow {
  id: string;
  championId: number;
  queue: string;
  date: string;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  sameMode: boolean;
}
interface RecentRecord {
  games: number;
  wins: number;
  /** 近期全部有效对局（从新到旧），用于连胜连败与预组队推断。 */
  history: RecentGame[];
  rows: RecentRow[];
  error: string | null;
  source: string;
  detail: string;
}
const live = ref<LiveGame | null>(null);
// 按完整公开 Riot ID 缓存单个阶段的查找结果。空值代表校验失败。
const resolvedIds = ref(new Map<string, string | null>());
const roster = computed(() =>
  (live.value?.players ?? []).map((player) => {
    if (player.identityHidden) return { ...player, puuid: null, riotId: null };
    const id = completeRiotId(player.riotId);
    const puuid =
      publicPuuid(player.puuid) ??
      (id ? resolvedIds.value.get(id) : null) ??
      null;
    return { ...player, riotId: id, puuid, identityHidden: !puuid && !id };
  }),
);
const selection = ref<Selection>({
  members: [],
  bench: [],
  localCellId: null,
  championId: null,
});
const overview = ref<Overview | null>(null);
const recent = ref<Record<string, RecentRecord>>({});
const loading = ref<Record<string, boolean>>({});
/** 段位：null 表示读取失败，与“未定级”（空数组）区分。 */
const ranked = ref<Record<string, RankedEntry[] | null>>({});
/** 本机标记与本人遇到记录，只按公开 PUUID 读取。 */
const notes = ref<Record<string, PlayerNote | null>>({});
const encounters = ref<Record<string, EncounterSummary | null>>({});
const selectedMatch = ref<{
  id: string;
  puuid: string;
  name: string;
  shared: boolean;
} | null>(null);
const error = ref("");
const busy = ref(false);
let liveEpoch = 0,
  teamEpoch = 0,
  statEpoch = 0,
  selectionEpoch = 0,
  encounterVersion = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let unsubscribe = () => {};
let active = true;
watch(encounterRevision, () => {
  encounterVersion++;
  encounters.value = {};
  if (selectedMatch.value?.shared) selectedMatch.value = null;
});

const context = () =>
  `${state.value.status}:${state.value.region}:${state.value.platform}:${state.value.summoner?.puuid}:${state.value.phase}:${state.value.mode}`;
const teams = computed(() => {
  const players = roster.value;
  const self = players.find((player) => player.isSelf);
  const ids = [...new Set(players.map((player) => player.teamId))].sort(
    (a, b) =>
      (a === self?.teamId ? -1 : 0) - (b === self?.teamId ? -1 : 0) || a - b,
  );
  return ids.map((id) => ({
    id,
    ally: id === self?.teamId,
    players: players.filter((player) => player.teamId === id),
  }));
});
/** 每支队伍内的预组队编号：近期至少两局同队的公开玩家归为一组。 */
const premade = computed(() =>
  premadeGroups(
    roster.value,
    Object.fromEntries(
      Object.entries(recent.value).map(([id, record]) => [id, record.history]),
    ),
  ),
);
interface LiveTag {
  text: string;
  kind:
    | "premade"
    | "met"
    | "win"
    | "lose"
    | "good"
    | "watch"
    | "avoid"
    | "friend";
  title: string;
}
function tagsOf(player: LivePlayer): LiveTag[] {
  const puuid = player.puuid;
  if (!puuid) return [];
  const tags: LiveTag[] = [];
  const group = premade.value[puuid];
  if (group)
    tags.push({
      text: "预组队 " + String.fromCharCode(64 + group),
      kind: "premade",
      title: "近期战绩中与同队的另一位公开玩家至少两局同队",
    });
  const met = encounters.value[puuid];
  if (!player.isSelf && met?.total)
    tags.push({
      text: "遇到过 " + met.total + " 次",
      kind: "met",
      title: `在你的战绩中同局 ${met.total} 次（队友 ${met.games.filter((game) => game.sameTeam).length} 次）`,
    });
  const streak = streakOf(recent.value[puuid]?.history ?? []);
  if (streak)
    tags.push({
      text: streak.count + (streak.win ? " 连胜" : " 连败"),
      kind: streak.win ? "win" : "lose",
      title: "最近同模式对局",
    });
  const note = notes.value[puuid];
  if (note?.tag)
    tags.push({
      text: playerTagNames[note.tag],
      kind: note.tag,
      title: note.note || "本机玩家标记",
    });
  else if (note?.note)
    tags.push({ text: "已备注", kind: "watch", title: note.note });
  return tags;
}
/** 队伍近期同模式胜率：只合计已读到战绩的公开玩家，没有样本时留空。 */
function teamRecord(players: LivePlayer[]) {
  let games = 0,
    wins = 0;
  for (const player of players) {
    const record = player.puuid ? recent.value[player.puuid] : undefined;
    games += record?.games ?? 0;
    wins += record?.wins ?? 0;
  }
  return { games, wins };
}
const recordOf = (player: LivePlayer) =>
  player.puuid ? recent.value[player.puuid] : undefined;
/** 同模式场均 KDA，没有同模式对局时为空。 */
function kdaOf(player: LivePlayer) {
  const rows = recordOf(player)?.rows.filter((row) => row.sameMode) ?? [];
  if (!rows.length) return null;
  const sum = rows.reduce(
    (total, row) => ({
      kills: total.kills + row.kills,
      deaths: total.deaths + row.deaths,
      assists: total.assists + row.assists,
    }),
    { kills: 0, deaths: 0, assists: 0 },
  );
  return ((sum.kills + sum.assists) / Math.max(sum.deaths, 1)).toFixed(1);
}
/** 近期最常用的英雄（最多 6 个），按场次排序。 */
function usageOf(player: LivePlayer) {
  const usage = new Map<number, { id: number; games: number; wins: number }>();
  for (const row of recordOf(player)?.rows ?? []) {
    const item = usage.get(row.championId) ?? {
      id: row.championId,
      games: 0,
      wins: 0,
    };
    item.games++;
    if (row.win) item.wins++;
    usage.set(row.championId, item);
  }
  return [...usage.values()].sort((a, b) => b.games - a.games).slice(0, 6);
}
const apexTiers = ["MASTER", "GRANDMASTER", "CHALLENGER"];
function rankOf(player: LivePlayer) {
  if (!player.puuid) return "";
  const rows = ranked.value[player.puuid];
  if (rows === undefined) return "";
  if (rows === null) return "段位暂不可用";
  const row =
    rows.find((item) => item.queue === "RANKED_SOLO_5x5" && item.tier) ??
    rows.find((item) => item.tier);
  if (!row) return "未定级";
  return [
    row.queue === "RANKED_SOLO_5x5" ? "单双" : "灵活",
    tierName(row.tier),
    apexTiers.includes(row.tier) ? "" : row.division,
    row.lp + " 点",
  ]
    .filter(Boolean)
    .join(" ");
}
const nameOf = (player: LivePlayer) => {
  const [name, tag] = (player.riotId || "公开玩家").split("#");
  return { name, tag };
};
const isPublic = (player: LivePlayer) =>
  !player.identityHidden && Boolean(player.puuid);
const lookupPending = (player: LivePlayer) =>
  !!player.riotId && !resolvedIds.value.has(player.riotId);
const sharedGames = (player: LivePlayer) => {
  const record = recordOf(player);
  if (!record || record.rows.length || !player.puuid || player.isSelf)
    return [];
  return encounters.value[player.puuid]?.games ?? [];
};
function viewMatch(player: LivePlayer, id: string, shared = false) {
  if (!isPublic(player) || !player.puuid || !id) return;
  selectedMatch.value = {
    id,
    puuid: player.puuid,
    name: player.riotId || "公开玩家",
    shared,
  };
}
// 实时轮询不打断查看。换人、身份不再公开或已移除同局记录时关闭旧详情。
watch(
  () => {
    const target = selectedMatch.value;
    if (!target) return true;
    const player = roster.value.find(
      (p) => p.puuid === target.puuid && isPublic(p),
    );
    if (!player) return false;
    return target.shared
      ? sharedGames(player).some((row) => row.matchId === target.id)
      : (recordOf(player)?.rows.some((row) => row.id === target.id) ?? false);
  },
  (present) => {
    if (!present) selectedMatch.value = null;
  },
);
function historyLabel(player: LivePlayer, short = false) {
  if (player.identityHidden) return short ? "身份隐藏" : "身份隐藏，不查询战绩";
  if (!player.puuid)
    return lookupPending(player) ? "正在核对资料" : "资料暂不可用";
  const record = recordOf(player);
  if (!record) return short ? "正在读取" : "正在读取战绩…";
  if (record.error) return record.error;
  if (!record.rows.length) return "暂无公开对局";
  return record.games ? record.games + " 场同模式" : "暂无同模式";
}
const heroStat = (id: number) =>
  overview.value?.heroes.find((stat) => stat.championId === id);
function heroSource(id: number) {
  const data = overview.value,
    row = heroStat(id);
  if (!data || !row) return "暂无该英雄的统计数据";
  const src = data.source;
  const tiers: Record<number, string> = {
    255: "全部段位",
    26: "翡翠及以上",
    27: "钻石及以上",
    28: "大师及以上",
  };
  const group = src.band
    ? data.bands.find((item) => item.id === src.band)?.name || src.band
    : src.mode === "rift"
      ? tiers[settings.value.tier]
      : "全部样本";
  return [
    src.name,
    modeName(src.mode),
    group,
    src.patch,
    src.date?.slice(0, 10) || "日期未提供",
    row.games == null
      ? "场次未提供"
      : row.games.toLocaleString("zh-CN") + " 场",
    src.stale ? "缓存数据" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
const positionOf = (player: LivePlayer) => {
  const cell = Number(player.key.split(":")[2]);
  if (!player.key.startsWith("selection:100:")) return "";
  const raw = selection.value.members.find(
    (member) => member.cellId === cell,
  )?.position;
  return (
    (
      {
        top: "上路",
        jungle: "打野",
        middle: "中路",
        bottom: "下路",
        utility: "辅助",
      } as Record<string, string>
    )[raw?.toLowerCase() ?? ""] ?? ""
  );
};
const sameMode = (match: Match) =>
  state.value.mode === "hex"
    ? match.mode === "KIWI"
    : state.value.mode === "aram"
      ? match.mode === "ARAM"
      : ["CLASSIC", "SWIFTPLAY"].includes(match.mode);

function loadPlayer(player: LivePlayer) {
  void loadRecent(player);
  void loadRank(player);
  void loadMarks(player);
}

/** 公开了完整 ID 但没有 PUUID 时，用现有查询并校验返回的名字和标签。 */
const lookups = new Set<string>();
async function resolvePlayer(id: string) {
  if (resolvedIds.value.has(id) || lookups.has(id)) return;
  const epoch = teamEpoch,
    current = context();
  lookups.add(id);
  const found = await api.findSummoner(id).catch(() => null);
  if (epoch !== teamEpoch || current !== context()) return;
  lookups.delete(id);
  const player = roster.value.find(
    (row) => row.riotId === id && !row.puuid && !row.identityHidden,
  );
  if (!player) return;
  const puuid = verifiedPuuid(id, found?.ok ? found.data : null);
  resolvedIds.value.set(id, puuid);
  if (puuid) loadPlayer({ ...player, puuid });
}

async function loadLive() {
  if (busy.value) return;
  const epoch = ++liveEpoch,
    current = context();
  busy.value = true;
  error.value = "";
  try {
    const result = await unwrap(api.getLiveGame());
    if (epoch !== liveEpoch || current !== context()) return;
    live.value = result;
    for (const player of roster.value) {
      if (player.puuid) loadPlayer(player);
      else if (player.riotId) void resolvePlayer(player.riotId);
    }
  } catch (reason) {
    if (epoch === liveEpoch && current === context()) {
      live.value = null;
      error.value = (reason as Error).message;
    }
  } finally {
    if (epoch === liveEpoch) busy.value = false;
  }
}
async function loadSelection() {
  if (state.value.phase !== "ChampSelect") {
    selection.value = {
      members: [],
      bench: [],
      localCellId: null,
      championId: null,
    };
    return;
  }
  const epoch = ++selectionEpoch,
    current = context();
  const result = await api.getSelection().catch(() => null);
  if (
    epoch === selectionEpoch &&
    current === context() &&
    result?.ok &&
    result.data &&
    state.value.phase === "ChampSelect"
  )
    selection.value = result.data;
}
async function loadHeroStats() {
  const epoch = ++statEpoch;
  overview.value = null;
  if (state.value.status !== "connected") return;
  const result = await api
    .getOverview({
      mode: state.value.mode,
      band: settings.value.band,
      tier: settings.value.tier,
      position: "ALL",
    })
    .catch(() => null);
  if (epoch === statEpoch && result?.ok && result.data)
    overview.value = result.data;
}
/** 只按公开 PUUID 读取近期同模式战绩；隐藏身份不查询、不推断。 */
async function loadRecent(player: LivePlayer) {
  const puuid = player.puuid;
  if (
    !puuid ||
    player.identityHidden ||
    recent.value[puuid] ||
    loading.value[puuid]
  )
    return;
  const epoch = teamEpoch,
    current = context();
  loading.value[puuid] = true;
  try {
    const response = await api.getHistory(puuid, 0);
    if (epoch !== teamEpoch || current !== context()) return;
    if (!response.ok || !response.data) {
      recent.value[puuid] = {
        games: 0,
        wins: 0,
        history: [],
        rows: [],
        source: "",
        error:
          response.code === "HISTORY_FORBIDDEN"
            ? "无权查看战绩"
            : response.code === "HISTORY_AUTH_REQUIRED"
              ? "战绩认证失效"
              : "战绩暂不可用",
        detail: response.error ?? "战绩读取失败",
      };
      return;
    }
    const page = response.data;
    if (player.isSelf && puuid === state.value.summoner?.puuid) {
      // 本人首页刚写入的同局记录也要能在本次实时列表中看到。
      encounterVersion++;
      for (const other of roster.value)
        if (!other.isSelf && other.puuid) void loadEncounters(other.puuid);
    }
    const history: RecentGame[] = [];
    const rows: RecentRow[] = [];
    for (const match of page.matches) {
      if (match.private || match.remake || match.duration < 240) continue;
      const self = match.players.find((item) => item.puuid === puuid);
      if (!self || self.scoreIncomplete) continue;
      history.push({
        matchId: match.id,
        teamId: self.teamId,
        win: self.win,
        sameMode: sameMode(match),
      });
      rows.push({
        id: match.id,
        championId: self.championId,
        queue: matchMode(match),
        date: date(match.date),
        win: self.win,
        kills: self.kills,
        deaths: self.deaths,
        assists: self.assists,
        sameMode: sameMode(match),
      });
    }
    const records = history.filter((game) => game.sameMode);
    recent.value[puuid] = {
      games: records.length,
      wins: records.filter((game) => game.win).length,
      history,
      rows,
      error: null,
      source: { sgp: "大区服务", lcu: "客户端", cache: "本机缓存" }[
        page.source
      ],
      detail: [date(page.fetchedAt), page.warning].filter(Boolean).join(" · "),
    };
  } catch (reason) {
    if (epoch === teamEpoch && current === context())
      recent.value[puuid] = {
        games: 0,
        wins: 0,
        history: [],
        rows: [],
        error: "战绩暂不可用",
        source: "",
        detail: (reason as Error).message,
      };
  } finally {
    if (epoch === teamEpoch && current === context())
      loading.value[puuid] = false;
  }
}
/** 读取段位；失败记为 null，不当作未定级。 */
async function loadRank(player: LivePlayer) {
  const puuid = player.puuid;
  if (!puuid || player.identityHidden || puuid in ranked.value) return;
  const epoch = teamEpoch,
    current = context();
  ranked.value[puuid] = null;
  const result = await api.getRanked(puuid).catch(() => null);
  if (epoch !== teamEpoch || current !== context()) return;
  ranked.value[puuid] = result?.ok ? (result.data ?? []) : null;
}
/** 读取本机标记和遇到记录；失败时不显示标签，不影响其他信息。 */
async function loadMarks(player: LivePlayer) {
  const puuid = player.puuid;
  if (!puuid || player.identityHidden || puuid in notes.value) return;
  const epoch = teamEpoch,
    current = context();
  notes.value[puuid] = null;
  if (!player.isSelf) void loadEncounters(puuid);
  const note = await api.getPlayerNote(puuid).catch(() => null);
  if (epoch !== teamEpoch || current !== context()) return;
  if (note?.ok) notes.value[puuid] = note.data ?? null;
}
async function loadEncounters(puuid: string) {
  const version = encounterVersion,
    epoch = teamEpoch,
    current = context();
  const met = await api.getEncounters(puuid).catch(() => null);
  if (
    epoch !== teamEpoch ||
    current !== context() ||
    version !== encounterVersion
  )
    return;
  if (met?.ok && met.data?.puuid === puuid) encounters.value[puuid] = met.data;
}
function resetTeam() {
  selectedMatch.value = null;
  teamEpoch++;
  resolvedIds.value.clear();
  lookups.clear();
  recent.value = {};
  loading.value = {};
  ranked.value = {};
  notes.value = {};
  encounters.value = {};
}
/** 近期战绩：选人阶段可发到选人聊天（只有本队可见），对局中只能复制双方。 */
const statsBusy = ref(false);
async function teamStats(action: "send" | "copy") {
  if (statsBusy.value) return;
  statsBusy.value = true;
  try {
    const result = await unwrap(api.teamStats(action));
    notify(
      action === "send"
        ? `已发送 ${result.lines.length} 名队友的近期战绩到选人聊天`
        : `已复制 ${result.lines.length} 名玩家的近期战绩`,
    );
  } catch (reason) {
    notify((reason as Error).message);
  } finally {
    statsBusy.value = false;
  }
}
function refresh() {
  liveEpoch++;
  busy.value = false;
  resetTeam();
  void loadLive();
  void loadSelection();
}
function viewPlayer(player: LivePlayer) {
  if (!isPublic(player)) return;
  if (player.puuid)
    openPlayer({
      puuid: player.puuid,
      name: player.riotId || "公开玩家",
      level: null,
    });
}
watch([() => settings.value.band, () => settings.value.tier], () => {
  if (active) void loadHeroStats();
});
watch(context, () => {
  live.value = null;
  selectionEpoch++;
  selection.value = {
    members: [],
    bench: [],
    localCellId: null,
    championId: null,
  };
  if (active) {
    void loadHeroStats();
    refresh();
  } else {
    liveEpoch++;
    statEpoch++;
    busy.value = false;
    resetTeam();
  }
});
watch(
  () => state.value.championId,
  () => {
    if (!active) return;
    liveEpoch++;
    busy.value = false;
    void loadLive();
  },
);
onMounted(() => {
  unsubscribe = api.onSelection((value) => {
    if (state.value.phase !== "ChampSelect") return;
    selectionEpoch++;
    selection.value = value;
    liveEpoch++;
    busy.value = false;
    if (active) void loadLive();
  });
  void loadHeroStats();
  void loadLive();
  void loadSelection();
  timer = setInterval(() => {
    if (!active) return;
    void loadLive();
    if (state.value.phase === "ChampSelect") void loadSelection();
  }, 5000);
});
onActivated(() => {
  if (active) return;
  active = true;
  void loadHeroStats();
  void loadLive();
  void loadSelection();
});
onDeactivated(() => {
  active = false;
  selectedMatch.value = null;
});
onUnmounted(() => {
  clearInterval(timer);
  selectionEpoch++;
  statEpoch++;
  unsubscribe();
  liveEpoch++;
  teamEpoch++;
});
defineExpose({ refresh });
</script>

<template>
  <section class="live-view">
    <div class="live-heading">
      <h2>
        {{ live?.status === "selection" ? "英雄选择" : "实时对局" }}
        <small v-if="live && live.status !== 'idle'"
          >{{ modeName(live.mode) }}<i>·</i>{{ duration(live.gameTime) }}</small
        >
      </h2>
      <div class="live-message">
        <Radio :size="14" /><span>{{
          error || live?.message || "正在读取当前对局…"
        }}</span
        ><small>每 5 秒更新</small>
      </div>
      <button
        v-if="live?.status === 'selection'"
        class="button secondary"
        :disabled="statsBusy"
        title="把队友近期同模式战绩发到选人聊天（只有本队可见）"
        @click="teamStats('send')"
      >
        <MessageSquareText :size="15" />发到聊天
      </button>
      <button
        v-if="live?.status === 'selection' || live?.status === 'live'"
        class="button secondary"
        :disabled="statsBusy"
        title="复制近期同模式战绩，可粘贴到游戏内聊天"
        @click="teamStats('copy')"
      >
        <ClipboardCopy :size="15" />复制战绩
      </button>
      <button
        class="button secondary"
        aria-label="刷新实时对局"
        @click="refresh"
      >
        <RefreshCw :size="15" :class="{ spinning: busy }" />刷新
      </button>
    </div>
    <div v-if="!live?.players.length" class="empty-state tall">
      <Users :size="34" :stroke-width="1.2" />
      <h3>
        {{
          state.phase === "ChampSelect" ? "正在同步选人信息" : "等待当前对局"
        }}
      </h3>
      <p>进入选人或游戏后，自动展示公开玩家信息。</p>
      <p>身份隐藏的玩家无法查询，不推断真实身份。</p>
    </div>
    <div v-else class="live-teams">
      <section
        v-for="team in teams"
        :key="team.id"
        :class="['live-team', team.ally ? 'ally' : 'enemy']"
      >
        <div class="live-team-heading">
          <i class="live-team-dot" />
          <h3>{{ team.ally ? "我方" : "敌方" }}</h3>
          <small>{{
            team.id === 100
              ? "蓝色方"
              : team.id === 200
                ? "红色方"
                : "队伍 " + team.id
          }}</small>
          <template v-if="teamRecord(team.players).games">
            <b
              :class="
                teamRecord(team.players).wins * 2 >=
                teamRecord(team.players).games
                  ? 'good'
                  : 'bad'
              "
              :title="`公开玩家近期同模式合计 ${teamRecord(team.players).games} 场`"
              >{{
                percent(
                  teamRecord(team.players).wins /
                    teamRecord(team.players).games,
                )
              }}</b
            ><small>近期同模式胜率</small>
          </template>
          <span>{{ team.players.length }} 位玩家</span>
        </div>
        <div class="live-cards">
          <article
            v-for="player in team.players"
            :key="player.key"
            :class="[
              'live-card',
              player.puuid && premade[player.puuid]
                ? 'premade-' + (((premade[player.puuid] - 1) % 4) + 1)
                : '',
              { self: player.isSelf },
            ]"
          >
            <button
              class="live-card-head"
              :disabled="!isPublic(player)"
              :aria-label="
                isPublic(player)
                  ? '查看实时玩家 ' + (player.riotId || '公开玩家')
                  : player.identityHidden
                    ? '身份隐藏，无法查询'
                    : historyLabel(player)
              "
              @click="viewPlayer(player)"
            >
              <span class="live-avatar">
                <ChampionIcon
                  :champion="champions.get(player.championId)"
                  :size="40"
                />
                <em v-if="player.level !== null" title="当前对局等级">{{
                  player.level
                }}</em>
              </span>
              <span class="live-card-identity">
                <b>
                  <template v-if="player.identityHidden">身份未公开</template>
                  <template v-else>
                    <span class="live-name">{{ nameOf(player).name }}</span>
                    <small v-if="nameOf(player).tag"
                      >#{{ nameOf(player).tag }}</small
                    >
                  </template>
                  <small v-if="player.isSelf" class="self-tag">我</small>
                </b>
                <span class="live-rank">{{
                  player.identityHidden
                    ? "不查询"
                    : !player.puuid
                      ? historyLabel(player)
                      : rankOf(player) || "正在读取段位"
                }}</span>
              </span>
            </button>
            <div class="live-card-sub">
              <span>{{
                champions.get(player.championId)?.name || "尚未选择英雄"
              }}</span>
              <i v-if="positionOf(player)">{{ positionOf(player) }}</i>
              <span
                class="live-hero-rate"
                :title="heroSource(player.championId)"
                >英雄胜率
                {{ percent(heroStat(player.championId)?.winRate) }}</span
              >
            </div>
            <div class="live-stats">
              <span>
                <b
                  v-if="recordOf(player)?.games"
                  :class="
                    recordOf(player)!.wins * 2 >= recordOf(player)!.games
                      ? 'good'
                      : 'bad'
                  "
                  >{{
                    percent(recordOf(player)!.wins / recordOf(player)!.games)
                  }}</b
                ><b v-else>—</b>
                <small :title="recordOf(player)?.detail">{{
                  historyLabel(player, true)
                }}</small>
              </span>
              <span>
                <b>{{ kdaOf(player) ?? "—" }}</b
                ><small>同模式 KDA</small>
              </span>
              <span v-if="live?.status === 'live'">
                <b>{{
                  [player.kills, player.deaths, player.assists]
                    .map((value) => (value === null ? "—" : value))
                    .join("/")
                }}</b
                ><small>本局 K/D/A</small>
              </span>
            </div>
            <div
              v-if="live?.status === 'live' && player.items.length"
              class="live-card-items"
            >
              <img
                v-for="(id, index) in player.items.filter(
                  (id) => id && catalog.items[id]?.icon,
                )"
                :key="index"
                :src="catalog.items[id].icon"
                :title="catalog.items[id].name"
                alt=""
              />
            </div>
            <div v-if="tagsOf(player).length" class="live-tags">
              <em
                v-for="tag in tagsOf(player)"
                :key="tag.text"
                :class="['live-tag', tag.kind]"
                :title="tag.title"
                >{{ tag.text }}</em
              >
            </div>
            <div v-if="usageOf(player).length" class="live-usage">
              <span
                v-for="item in usageOf(player)"
                :key="item.id"
                :class="item.wins * 2 >= item.games ? 'good' : 'bad'"
                :title="`${champions.get(item.id)?.name || item.id}：近期 ${item.games} 场 ${item.wins} 胜`"
              >
                <ChampionIcon :champion="champions.get(item.id)" :size="20" />
              </span>
            </div>
            <div
              v-if="recordOf(player)?.rows.length"
              class="live-source"
              :title="recordOf(player)?.detail"
            >
              <span>近期 {{ recordOf(player)?.rows.length }} 场</span>
              <span>{{ recordOf(player)?.source }}</span>
            </div>
            <div
              v-else-if="sharedGames(player).length"
              class="live-source local"
              title="只列出你的战绩中已记录的共同对局，不参与近期战绩统计"
            >
              <span>与你同局</span
              ><span>本机 {{ sharedGames(player).length }} 场</span>
            </div>
            <div
              class="live-matches"
              role="group"
              :aria-label="sharedGames(player).length ? '与你同局' : '近期战绩'"
            >
              <button
                v-for="row in sharedGames(player)"
                :key="row.matchId"
                type="button"
                aria-haspopup="dialog"
                :aria-label="`查看与你同局详情 · ${nameOf(player).name} · ${date(row.date)} · ${matchMode(row)}`"
                @click="viewMatch(player, row.matchId, true)"
                :class="[
                  'live-match',
                  'shared-match',
                  row.theirScore ? (row.theirScore.win ? 'win' : 'loss') : '',
                ]"
                :title="
                  [
                    '查看单局详情',
                    date(row.date),
                    matchMode(row),
                    row.sameTeam ? '队友' : '对手',
                    row.theirScore
                      ? row.theirScore.win
                        ? '该玩家获胜'
                        : '该玩家落败'
                      : '旧记录未包含该玩家的比分',
                  ].join(' · ')
                "
              >
                <ChampionIcon
                  :champion="champions.get(row.theirChampionId)"
                  :size="24"
                />
                <span class="live-match-info">
                  <b
                    >{{ row.sameTeam ? "队友" : "对手" }} ·
                    {{ matchMode(row) }}</b
                  >
                  <small
                    >{{ date(row.date) }}
                    <i v-if="row.theirScore">{{
                      row.theirScore.win ? "胜" : "负"
                    }}</i></small
                  >
                </span>
                <span class="live-match-kda">{{
                  row.theirScore
                    ? [
                        row.theirScore.kills,
                        row.theirScore.deaths,
                        row.theirScore.assists,
                      ].join("/")
                    : "—"
                }}</span>
                <ChevronRight
                  class="live-match-arrow"
                  :size="13"
                  aria-hidden="true"
                />
              </button>
              <button
                v-for="row in recordOf(player)?.rows ?? []"
                :key="row.id"
                type="button"
                aria-haspopup="dialog"
                :aria-label="`查看单局详情 · ${nameOf(player).name} · ${row.date} · ${row.queue} · ${row.kills}/${row.deaths}/${row.assists}`"
                :title="`查看单局详情 · ${row.queue} · ${row.date}`"
                :class="['live-match', row.win ? 'win' : 'loss']"
                @click="viewMatch(player, row.id)"
              >
                <ChampionIcon
                  :champion="champions.get(row.championId)"
                  :size="24"
                />
                <span class="live-match-info">
                  <b>{{ row.queue }}</b>
                  <small
                    >{{ row.date }} <i>{{ row.win ? "胜" : "负" }}</i></small
                  >
                </span>
                <span class="live-match-kda"
                  >{{ row.kills }}/{{ row.deaths }}/{{ row.assists }}</span
                >
                <ChevronRight
                  class="live-match-arrow"
                  :size="13"
                  aria-hidden="true"
                />
              </button>
              <p
                v-if="
                  !recordOf(player)?.rows.length && !sharedGames(player).length
                "
                class="live-matches-empty"
                :title="recordOf(player)?.detail"
              >
                {{ historyLabel(player) }}
              </p>
            </div>
          </article>
        </div>
      </section>
    </div>
    <div v-if="state.phase === 'ChampSelect'" class="live-bench">
      <h3>备选英雄</h3>
      <button
        v-for="id in selection.bench"
        :key="id"
        class="live-bench-item"
        :aria-label="'查看备选英雄 ' + (champions.get(id)?.name || id)"
        :title="
          (champions.get(id)?.name || String(id)) + ' · ' + heroSource(id)
        "
        @click="browseHero(id, true)"
      >
        <ChampionIcon :champion="champions.get(id)" :size="28" />
        <span>{{ percent(heroStat(id)?.winRate) }}</span>
      </button>
      <span v-if="!selection.bench.length" class="muted small"
        >当前没有备选英雄</span
      >
      <span class="muted small live-bench-hint"
        >点击查看配装 · 换用请在快速选择窗操作</span
      >
    </div>
    <LiveMatchDialog
      v-if="selectedMatch"
      :key="selectedMatch.puuid + ':' + selectedMatch.id"
      v-bind="selectedMatch"
      @close="selectedMatch = null"
    />
  </section>
</template>
