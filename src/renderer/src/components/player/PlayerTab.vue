<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import {
  ArrowLeft,
  ChevronDown,
  CircleAlert,
  Filter,
  History,
  RefreshCw,
  ShieldCheck,
  Tag,
  Users,
} from "@lucide/vue";
import { api, unwrap } from "../../api";
import ChampionIcon from "../ChampionIcon.vue";
import MatchCard from "./MatchCard.vue";
import {
  activeTab,
  encounterRevision,
  catalog,
  loadAugmentNames,
  notify,
  openPlayer,
  state,
  type PlayerTarget,
} from "../../store";
import {
  date,
  matchMode,
  playerTagList,
  playerTagNames,
  queueGroups,
  ratio as percent,
  tierName as tier,
} from "../../format";
import type {
  EncounterSummary,
  Match,
  MatchPage,
  MatchPlayer,
  PlayerNote,
  PlayerTag,
  RankedEntry,
  SkillRating,
} from "../../../../shared/types";

// 一个玩家标签：各自保存战绩、筛选、展开和资料；标签关闭或换账号时整体卸载。
const props = defineProps<{
  target: PlayerTarget | null;
  own: boolean;
  active: boolean;
}>();
const history = ref<MatchPage | null>(null);
const ranked = ref<RankedEntry[]>([]);
const rating = ref<SkillRating | null>(null);
const detail = ref<Match | null>(null);
const detailId = ref<string | null>(null);
const busy = ref({ history: false, detail: false, note: false });
const errors = ref({ history: "", ranked: "", detail: "", note: "" });
const note = ref<PlayerNote | null>(null);
const draft = ref<{ tag: PlayerTag | null; note: string }>({
  tag: null,
  note: "",
});
const encounters = ref<EncounterSummary | null>(null);
watch(encounterRevision, () => {
  encounters.value = null;
});
const filter = ref<{
  queue: (typeof queueGroups)[number]["id"];
  result: "all" | "win" | "loss";
  champion: number;
}>({ queue: "all", result: "all", champion: 0 });
let playerEpoch = 0,
  detailEpoch = 0;
const champions = computed(
  () => new Map(catalog.value.champions.map((hero) => [hero.id, hero])),
);
const playerFor = (match: Match) =>
  match.players.find((player) => player.puuid === props.target?.puuid);
const counted = (match: Match) =>
  !match.private &&
  !match.remake &&
  match.duration >= 240 &&
  !playerFor(match)?.scoreIncomplete;
const filtering = computed(
  () =>
    filter.value.queue !== "all" ||
    filter.value.result !== "all" ||
    filter.value.champion !== 0,
);
/** 只在已加载的对局里筛选；要看更早的对局请继续“加载更多”。 */
const shown = computed(() =>
  (history.value?.matches ?? []).filter((match) => {
    const group = queueGroups.find((item) => item.id === filter.value.queue);
    if (group && !group.test(match)) return false;
    const player = playerFor(match);
    if (filter.value.result !== "all") {
      if (!player || player.scoreIncomplete || match.remake || match.private)
        return false;
      if (player.win !== (filter.value.result === "win")) return false;
    }
    if (filter.value.champion && player?.championId !== filter.value.champion)
      return false;
    return true;
  }),
);
const summary = computed(() => {
  const players = shown.value
    .filter(counted)
    .map(playerFor)
    .filter((player): player is MatchPlayer => Boolean(player));
  const kills = players.reduce((sum, player) => sum + player.kills, 0),
    deaths = players.reduce((sum, player) => sum + player.deaths, 0),
    assists = players.reduce((sum, player) => sum + player.assists, 0);
  return {
    games: players.length,
    wins: players.filter((player) => player.win).length,
    kda: players.length
      ? deaths
        ? ((kills + assists) / deaths).toFixed(2)
        : "完美"
      : "—",
  };
});
const championOptions = computed(() => {
  const ids = new Set<number>();
  for (const match of history.value?.matches ?? []) {
    const id = playerFor(match)?.championId;
    if (id) ids.add(id);
  }
  return [...ids].sort((a, b) =>
    (champions.value.get(a)?.name ?? "").localeCompare(
      champions.value.get(b)?.name ?? "",
      "zh-CN",
    ),
  );
});
const heroSummary = computed(() => {
  const rows = new Map<number, { id: number; games: number; wins: number }>();
  for (const match of history.value?.matches ?? []) {
    if (!counted(match)) continue;
    const player = playerFor(match);
    if (!player) continue;
    const value = rows.get(player.championId) ?? {
      id: player.championId,
      games: 0,
      wins: 0,
    };
    value.games++;
    if (player.win) value.wins++;
    rows.set(value.id, value);
  }
  return [...rows.values()].sort((a, b) => b.games - a.games).slice(0, 4);
});
/** 已加载对局里与该玩家同队至少两次的公开玩家（可能是常一起玩的朋友）。 */
const teammates = computed(() => {
  const rows = new Map<
    string,
    { puuid: string; name: string; games: number; wins: number }
  >();
  for (const match of history.value?.matches ?? []) {
    if (!counted(match)) continue;
    const self = playerFor(match);
    if (!self) continue;
    for (const player of match.players) {
      if (
        player.puuid === self.puuid ||
        !player.puuid ||
        player.teamId !== self.teamId
      )
        continue;
      const row = rows.get(player.puuid) ?? {
        puuid: player.puuid,
        name: player.name,
        games: 0,
        wins: 0,
      };
      row.games++;
      if (self.win) row.wins++;
      rows.set(player.puuid, row);
    }
  }
  return [...rows.values()]
    .filter((row) => row.games >= 2)
    .sort((a, b) => b.games - a.games)
    .slice(0, 5);
});
const encounterStats = computed(() => {
  const games = encounters.value?.games ?? [];
  const together = games.filter((game) => game.sameTeam),
    against = games.filter((game) => !game.sameTeam);
  return {
    together: together.length,
    togetherWins: together.filter((game) => game.win).length,
    against: against.length,
    againstWins: against.filter((game) => game.win).length,
  };
});
const resultOptions = [
  { id: "all", name: "全部" },
  { id: "win", name: "胜" },
  { id: "loss", name: "负" },
] as const;
function resetFilter() {
  filter.value = { queue: "all", result: "all", champion: 0 };
}
function showOwnTab() {
  activeTab.value = "self";
}
const currentContext = () =>
  `${state.value.status}:${state.value.platform}:${state.value.summoner?.puuid}`;

async function loadPlayer(more = false) {
  const value = props.target;
  if (!value) {
    errors.value.history = "请先连接并登录国服客户端。";
    return;
  }
  const epoch = ++playerEpoch,
    context = currentContext();
  busy.value.history = true;
  errors.value.history = "";
  if (!more) {
    history.value = null;
    ranked.value = [];
    rating.value = null;
    detail.value = null;
    detailId.value = null;
    detailEpoch++;
  }
  const start = more ? (history.value?.nextIndex ?? 0) : 0;
  const valid = () => epoch === playerEpoch && context === currentContext();
  const ranking = more
    ? Promise.resolve(null)
    : api
        .getRanked(value.puuid)
        .then((result) => {
          if (!valid()) return;
          if (result.ok) ranked.value = result.data ?? [];
          else errors.value.ranked = result.error ?? "段位读取失败";
        })
        .catch(() => {
          if (valid()) errors.value.ranked = "段位读取失败";
        });
  const position =
    more || !value.name.includes("#")
      ? Promise.resolve(null)
      : api
          .getRating(value.name)
          .then((result) => {
            if (valid() && result.ok) rating.value = result.data ?? null;
          })
          .catch(() => {});
  try {
    const result = await unwrap(api.getHistory(value.puuid, start));
    if (!valid()) return;
    const old = more ? (history.value?.matches ?? []) : [];
    history.value = {
      ...result,
      matches: [
        ...new Map(
          [...old, ...result.matches].map((match) => [match.id, match]),
        ).values(),
      ],
    };
  } catch (error) {
    if (valid()) errors.value.history = (error as Error).message;
  } finally {
    if (valid()) busy.value.history = false;
  }
  await Promise.all([ranking, position]);
}
async function loadExtras() {
  const value = props.target;
  if (!value || props.own) return;
  const epoch = playerEpoch,
    revision = encounterRevision.value,
    context = currentContext();
  const [noteResult, encounterResult] = await Promise.all([
    api.getPlayerNote(value.puuid),
    api.getEncounters(value.puuid),
  ]);
  if (epoch !== playerEpoch || context !== currentContext()) return;
  if (noteResult.ok) {
    note.value = noteResult.data ?? null;
    draft.value = {
      tag: note.value?.tag ?? null,
      note: note.value?.note ?? "",
    };
  }
  if (revision === encounterRevision.value && encounterResult.ok)
    encounters.value = encounterResult.data ?? null;
}
async function saveNote(clear = false) {
  const value = props.target;
  if (!value) return;
  busy.value.note = true;
  errors.value.note = "";
  try {
    note.value = await unwrap(
      api.savePlayerNote({
        puuid: value.puuid,
        name: value.name.slice(0, 64),
        tag: clear ? null : draft.value.tag,
        note: clear ? "" : draft.value.note.slice(0, 200),
      }),
    );
    if (clear) draft.value = { tag: null, note: "" };
    notify(clear ? "已清除玩家标记" : "已保存玩家标记（仅本机）");
  } catch (error) {
    errors.value.note = (error as Error).message;
  } finally {
    busy.value.note = false;
  }
}
function viewPlayer(player: MatchPlayer) {
  if (!player.puuid) return;
  openPlayer({
    puuid: player.puuid,
    name: player.name || "公开玩家",
    level: null,
  });
}
async function openMatch(match: Match) {
  if (detailId.value === match.id) {
    detailId.value = null;
    detail.value = null;
    detailEpoch++;
    return;
  }
  const epoch = ++detailEpoch,
    context = currentContext();
  detailId.value = match.id;
  detail.value = null;
  busy.value.detail = true;
  errors.value.detail = "";
  try {
    const result = await unwrap(api.getMatch(match.id));
    if (epoch === detailEpoch && context === currentContext())
      detail.value = result;
  } catch (error) {
    if (epoch === detailEpoch && context === currentContext())
      errors.value.detail = (error as Error).message;
  } finally {
    if (epoch === detailEpoch) busy.value.detail = false;
  }
}
function refresh() {
  void loadPlayer();
  void loadExtras();
}
watch(
  () => filter.value.champion,
  (id) => {
    if (id && !championOptions.value.includes(id)) filter.value.champion = 0;
  },
);
/** 在官方查分窗口查到当前玩家后，直接显示新记录。 */
const sameId = (a: string, b: string) =>
  a
    .replace(/\s*#\s*/g, "#")
    .trim()
    .toLowerCase() ===
  b
    .replace(/\s*#\s*/g, "#")
    .trim()
    .toLowerCase();
let stopHexdata = () => {};
onMounted(() => {
  void loadPlayer();
  void loadExtras();
  void loadAugmentNames();
  stopHexdata = api.onHexdataScore(({ riotId, score }) => {
    if (props.target?.name && sameId(props.target.name, riotId) && rating.value)
      rating.value = { ...rating.value, manual: score };
  });
});
onUnmounted(() => {
  playerEpoch++;
  detailEpoch++;
  stopHexdata();
});
</script>

<template>
  <section :class="['history-workspace', 'player-tab', { active }]">
    <div v-if="!target && own" class="empty-state tall">
      <History :size="38" :stroke-width="1.5" />
      <h3>等待客户端连接</h3>
      <p>登录国服客户端后，这里会显示你的近期对局和段位。</p>
    </div>
    <div v-else class="hw-layout">
      <main class="hw-content">
        <div class="hw-list-heading">
          <div>
            <h2>
              {{ own ? "我的近期对局" : target?.name || "近期对局" }}
            </h2>
          </div>
          <span class="hw-list-count"
            >{{ history ? history.matches.length + " 场记录" : ""
            }}<button
              class="hw-icon-button"
              aria-label="刷新战绩视图"
              @click="refresh"
            >
              <RefreshCw
                :size="16"
                :class="{ spinning: busy.history }"
              /></button
          ></span>
        </div>
        <div
          v-if="history?.matches.length"
          class="hw-filters"
          aria-label="战绩筛选"
        >
          <Filter :size="14" />
          <div class="hw-chip-group" role="group" aria-label="模式筛选">
            <button
              v-for="group in queueGroups"
              :key="group.id"
              :class="{ active: filter.queue === group.id }"
              :aria-pressed="filter.queue === group.id"
              @click="filter.queue = group.id"
            >
              {{ group.name }}
            </button>
          </div>
          <div class="hw-chip-group" role="group" aria-label="胜负筛选">
            <button
              v-for="item in resultOptions"
              :key="item.id"
              :class="{ active: filter.result === item.id }"
              :aria-pressed="filter.result === item.id"
              @click="filter.result = item.id"
            >
              {{ item.name }}
            </button>
          </div>
          <select v-model.number="filter.champion" aria-label="英雄筛选">
            <option :value="0">全部英雄</option>
            <option v-for="id in championOptions" :key="id" :value="id">
              {{ champions.get(id)?.name || id }}
            </option>
          </select>
          <span class="hw-filter-summary"
            >{{ filtering ? "筛选后" : "已加载" }} {{ summary.games }} 场有效 ·
            胜率 {{ percent(summary.wins, summary.games) }} · 场均 KDA
            {{ summary.kda }}</span
          >
          <button v-if="filtering" class="hw-filter-reset" @click="resetFilter">
            清除筛选
          </button>
        </div>
        <div v-if="history?.warning" class="hw-notice">
          <CircleAlert :size="16" /><span
            >{{ history.warning }} · {{ date(history.fetchedAt) }}</span
          >
        </div>
        <div v-if="errors.history" class="hw-empty">
          <CircleAlert :size="26" />
          <h3>战绩暂未读取成功</h3>
          <p>{{ errors.history }}</p>
          <button @click="refresh">重新读取</button>
        </div>
        <div v-else-if="busy.history && !history" class="hw-empty">
          <RefreshCw class="spinning" :size="26" />
          <p>正在读取国服战绩…</p>
        </div>
        <div v-else-if="!history?.matches.length" class="hw-empty">
          <History :size="28" />
          <h3>暂无对局记录</h3>
          <p>登录客户端，或在顶部搜索同区公开玩家。</p>
        </div>
        <div v-else-if="!shown.length" class="hw-empty">
          <Filter :size="26" />
          <h3>已加载的对局里没有符合筛选的记录</h3>
          <p>可以清除筛选，或继续加载更早的对局。</p>
        </div>
        <MatchCard
          v-for="match in shown"
          :key="match.id"
          :match="match"
          :puuid="target?.puuid ?? ''"
          :expanded="detailId === match.id"
          :detail="detailId === match.id ? detail : null"
          :loading="busy.detail"
          :error="errors.detail"
          @toggle="openMatch(match)"
          @view="viewPlayer"
        />
        <button
          v-if="history?.hasMore"
          class="hw-load-more"
          :disabled="busy.history"
          @click="loadPlayer(true)"
        >
          {{ busy.history ? "读取中…" : "加载更多对局"
          }}<ChevronDown :size="15" />
        </button>
      </main>
      <aside class="hw-profile" aria-label="玩家详情">
        <div class="hw-profile-heading">
          <span>玩家详情</span
          ><button v-if="!own" aria-label="返回我的战绩" @click="showOwnTab">
            <ArrowLeft :size="14" />我的战绩
          </button>
        </div>
        <div class="hw-profile-avatar">
          {{ target?.name.slice(0, 1) || "?" }}
        </div>
        <h2>{{ target?.name.split("#")[0] || "等待查询" }}</h2>
        <p class="hw-profile-tag">
          {{
            target?.name.includes("#")
              ? "#" + target.name.split("#").slice(1).join("#")
              : "公开玩家信息"
          }}<span v-if="target?.level">Lv.{{ target.level }}</span>
        </p>
        <span class="hw-region"
          >{{ state.platform || "未连接大区" }} · 国服</span
        >
        <span v-if="note?.tag" :class="['hw-player-tag', note.tag]">{{
          playerTagNames[note.tag]
        }}</span>
        <div class="hw-profile-ranks">
          <div v-for="row in ranked" :key="row.queue">
            <ShieldCheck :size="21" /><span
              ><strong>{{ tier(row.tier) }} {{ row.division }}</strong
              ><small
                >{{ row.queue === "RANKED_SOLO_5x5" ? "单双排" : "灵活排位" }} ·
                {{ row.lp }} 胜点</small
              ></span
            ><b>{{ percent(row.wins, row.wins + row.losses) }}</b>
          </div>
          <p v-if="!ranked.length">{{ errors.ranked || "暂无可显示的段位" }}</p>
        </div>
        <div class="hw-profile-position">
          <span
            >海斗分 <small>Hexdata</small
            ><button
              v-if="target"
              class="text-button hw-hexdata-open"
              title="复制该玩家游戏 ID 并打开 Hexdata 官方查分页；在该窗口查询后自动记录结果"
              @click="api.openExternal('hexdata-copy', target.name)"
            >
              官网查分
            </button></span
          ><strong>{{
            rating?.status === "ready" && rating.score !== null
              ? rating.score.toLocaleString("zh-CN")
              : rating?.manual
                ? rating.manual.score.toLocaleString("zh-CN")
                : "未查询"
          }}</strong>
          <small
            v-if="rating?.manual && rating.status !== 'ready'"
            class="hw-hexdata-note"
            >{{
              rating.manual.source === "official" ? "官网查询" : "手动记录"
            }}
            {{ rating.manual.recordedAt.slice(0, 10)
            }}{{
              rating.manual.interval ? ` · ±${rating.manual.interval}` : ""
            }}</small
          >
          <p
            v-if="
              rating?.aramhex?.status === 'ready' &&
              rating.aramhex.percentile !== null
            "
          >
            AramHex 区内位次
            <b>前 {{ (rating.aramhex.percentile * 100).toFixed(1) }}%</b
            ><small
              >{{ rating.aramhex.games ?? "未提供" }} 场样本 ·
              {{ rating.aramhex.date?.slice(0, 10) || "日期未提供" }}</small
            >
          </p>
          <small v-else>{{
            rating?.aramhex?.message || "不同来源分别展示，不生成替代分数。"
          }}</small>
        </div>
        <template v-if="!own && target">
          <div class="hw-recent-heading">
            <h3><Tag :size="13" />玩家标记</h3>
            <span>仅保存在本机</span>
          </div>
          <div class="hw-note">
            <div class="hw-chip-group" role="group" aria-label="玩家标签">
              <button
                v-for="item in playerTagList"
                :key="item.id"
                :class="[item.id, { active: draft.tag === item.id }]"
                :aria-pressed="draft.tag === item.id"
                @click="draft.tag = draft.tag === item.id ? null : item.id"
              >
                {{ item.name }}
              </button>
            </div>
            <textarea
              v-model="draft.note"
              maxlength="200"
              rows="2"
              aria-label="玩家备注"
              placeholder="备注，例如：喜欢玩辅助、沟通友好"
            ></textarea>
            <div class="hw-note-actions">
              <button
                class="hw-note-save"
                :disabled="busy.note"
                @click="saveNote()"
              >
                保存标记
              </button>
              <button v-if="note" :disabled="busy.note" @click="saveNote(true)">
                清除
              </button>
            </div>
            <p v-if="errors.note" class="error">{{ errors.note }}</p>
          </div>
          <div class="hw-recent-heading">
            <h3>遇到过</h3>
            <span>来自你的战绩记录</span>
          </div>
          <div v-if="encounters?.total" class="hw-encounters">
            <p>
              同局 <b>{{ encounters.total }}</b> 场 · 队友
              {{ encounterStats.together }} 场（你胜
              {{ encounterStats.togetherWins }}）· 对手
              {{ encounterStats.against }} 场（你胜
              {{ encounterStats.againstWins }}）
            </p>
            <div
              v-for="game in encounters.games.slice(0, 5)"
              :key="game.matchId"
              :class="['hw-encounter', game.win ? 'win' : 'loss']"
            >
              <ChampionIcon
                :champion="champions.get(game.theirChampionId)"
                :size="24"
              /><span class="hw-encounter-text"
                ><b>{{ game.sameTeam ? "队友" : "对手" }}</b
                >{{ matchMode(game) }} · {{ date(game.date)
                }}<span v-if="game.theirScore" class="hw-score"
                  >该玩家{{ game.theirScore.win ? "胜" : "负" }} ·
                  {{ game.theirScore.kills }}/{{ game.theirScore.deaths }}/{{
                    game.theirScore.assists
                  }}</span
                ></span
              ><small>{{ game.win ? "你胜" : "你负" }}</small>
            </div>
          </div>
          <p v-else class="hw-muted">
            你已加载的战绩里没有与该玩家同局的记录。
          </p>
        </template>
        <div class="hw-recent-heading">
          <h3>近期表现</h3>
          <span>当前已加载有效对局</span>
        </div>
        <div class="hw-profile-stats">
          <div>
            <b>{{ percent(summary.wins, summary.games) }}</b
            ><span>{{ filtering ? "筛选胜率" : "近期胜率" }}</span>
          </div>
          <div>
            <b>{{ summary.games }}</b
            ><span>有效场次</span>
          </div>
        </div>
        <div class="hw-result-track">
          <span
            v-for="match in shown
              .filter((match) => counted(match) && playerFor(match))
              .slice(0, 20)"
            :key="match.id"
            :class="playerFor(match)?.win ? 'win' : 'loss'"
            :title="playerFor(match)?.win ? '胜利' : '失败'"
          ></span>
        </div>
        <div class="hw-recent-heading">
          <h3>常用英雄</h3>
          <span>当前加载记录</span>
        </div>
        <div v-for="hero in heroSummary" :key="hero.id" class="hw-favorite">
          <ChampionIcon :champion="champions.get(hero.id)" :size="33" /><span
            ><b>{{ champions.get(hero.id)?.name || hero.id }}</b
            ><small>{{ hero.games }} 场</small></span
          ><strong>{{ percent(hero.wins, hero.games) }}</strong>
        </div>
        <p v-if="!heroSummary.length" class="hw-muted">读取战绩后展示。</p>
        <template v-if="teammates.length">
          <div class="hw-recent-heading">
            <h3><Users :size="13" />常一起玩</h3>
            <span>已加载对局里同队 ≥2 场</span>
          </div>
          <button
            v-for="mate in teammates"
            :key="mate.puuid"
            class="hw-teammate"
            :aria-label="'查看常一起玩的玩家 ' + mate.name"
            @click="
              openPlayer({ puuid: mate.puuid, name: mate.name, level: null })
            "
          >
            <span>{{ mate.name || "公开玩家" }}</span
            ><small
              >{{ mate.games }} 场 · 胜率
              {{ percent(mate.wins, mate.games) }}</small
            >
          </button>
        </template>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.history-workspace {
  color: var(--text);
  font-size: 13px;
}
.hw-icon-button {
  border: 1px solid var(--line-strong);
  border-radius: 7px;
  padding: 6px;
  display: flex;
  color: var(--secondary);
}
.hw-icon-button:hover {
  color: var(--text);
  background: var(--hover);
}
.hw-list-count {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.hw-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 254px;
  gap: 20px;
  align-items: start;
}
.hw-content {
  container: matches / inline-size;
  min-width: 0;
}
.hw-list-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 0 16px;
}
.hw-list-heading h2 {
  font-size: 20px;
  margin-top: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hw-list-heading > span {
  font-size: 11px;
  color: var(--muted);
}
.hw-list-heading i {
  font-style: normal;
  margin: 0 8px;
}
.hw-load-more {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
  width: 100%;
  border: 1px solid var(--line-strong);
  border-radius: 7px;
  padding: 11px;
  color: var(--secondary);
  margin-top: 15px;
}
.hw-profile {
  background: var(--panel);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
  border-radius: 17px;
  padding: 17px;
  position: sticky;
  top: 18px;
  text-align: center;
}
.hw-profile-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  color: var(--muted);
  margin-bottom: 20px;
}
.hw-profile-heading button {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--accent);
  font-size: 11px;
}
.hw-profile-avatar {
  width: 63px;
  height: 63px;
  display: grid;
  place-content: center;
  background: radial-gradient(at 30% 20%, #73b9ff, #496bea 60%, #9b63f5);
  border: 1px solid var(--accent-border);
  box-shadow: 0 0 0 4px var(--accent-soft);
  border-radius: 50%;
  font-size: 26px;
  color: white;
  margin: 0 auto 13px;
}
.hw-profile h2 {
  font-size: 19px;
  overflow-wrap: anywhere;
}
.hw-profile-tag {
  font-size: 11px;
  color: var(--muted);
  margin-top: 3px;
}
.hw-profile-tag span {
  margin-left: 9px;
}
.hw-region {
  display: inline-block;
  margin-top: 10px;
  font-size: 11px;
  letter-spacing: 0.3px;
  color: var(--secondary);
  border: 1px solid var(--line-strong);
  padding: 1px 7px;
  border-radius: 3px;
}
.hw-profile-ranks {
  margin: 22px -4px;
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line-strong);
  padding: 10px 0;
}
.hw-profile-ranks > div {
  display: flex;
  gap: 9px;
  align-items: center;
  text-align: left;
  padding: 7px 3px;
}
.hw-profile-ranks svg {
  color: var(--accent);
}
.hw-profile-ranks strong {
  font-size: 12px;
  font-weight: 500;
}
.hw-profile-ranks small {
  display: block;
  font-size: 11px;
  color: var(--muted);
  margin-top: 1px;
}
.hw-profile-ranks b {
  margin-left: auto;
  font-size: 11px;
  font-weight: 500;
  color: var(--secondary);
}
.hw-profile-ranks > p {
  font-size: 11px;
  color: var(--muted);
  padding: 6px;
}
.hw-recent-heading {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin: 17px 0 11px;
}
.hw-recent-heading h3 {
  font-size: 12px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 5px;
}
.hw-recent-heading > span {
  font-size: 10px;
  color: var(--muted);
}
.hw-profile-stats {
  display: flex;
  justify-content: space-around;
  gap: 10px;
}
.hw-profile-stats > div {
  display: flex;
  flex-direction: column;
}
.hw-profile-stats b {
  font-size: 25px;
  font-weight: 500;
  color: var(--accent);
  line-height: 1.4;
}
.hw-profile-stats span {
  font-size: 11px;
  color: var(--muted);
}
.hw-result-track {
  display: flex;
  gap: 3px;
  margin: 12px 0 22px;
}
.hw-result-track > span {
  height: 5px;
  flex: 1;
  border-radius: 4px;
  max-width: 15px;
}
.hw-result-track .win {
  background: var(--action);
}
.hw-result-track .loss {
  background: var(--red);
}
.hw-favorite {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 0;
  text-align: left;
}
.hw-favorite > span {
  display: flex;
  flex-direction: column;
}
.hw-favorite b {
  font-size: 11px;
  font-weight: 500;
}
.hw-favorite small {
  font-size: 11px;
  color: var(--muted);
}
.hw-favorite > strong {
  margin-left: auto;
  font-size: 12px;
  color: var(--secondary);
  font-weight: 500;
}
.hw-profile-note {
  font-size: 11px;
  color: var(--muted);
  text-align: left;
  line-height: 1.8;
  margin-top: 18px;
  border-top: 1px solid var(--line-strong);
  padding-top: 13px;
}
.hw-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--secondary);
  border: 1px solid var(--line-strong);
  background: var(--accent-soft);
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 12px;
  margin-bottom: 12px;
}
.error {
  color: var(--red);
}
.hw-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 275px;
  text-align: center;
  color: var(--muted);
  background: var(--panel);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
  border-radius: 13px;
  padding: 25px;
}
.hw-empty h3 {
  font-weight: 500;
  font-size: 15px;
  color: var(--secondary);
}
.hw-empty p {
  font-size: 12px;
  max-width: 460px;
}
.hw-empty button {
  color: var(--accent);
  border: 1px solid var(--accent-border);
  border-radius: 5px;
  padding: 6px 12px;
}
.hw-muted {
  font-size: 11px;
  color: var(--muted);
}
.hw-profile-position {
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  padding: 10px;
  text-align: left;
  margin: 16px 0;
}
.hw-profile-position > span {
  font-size: 11px;
  color: var(--secondary);
}
.hw-profile-position > span small {
  font-size: 10px;
  color: var(--muted);
  margin-left: 4px;
  display: inline;
}
.hw-hexdata-open {
  margin-left: 8px;
  font-size: 11px;
}
.hw-hexdata-note {
  display: block;
  clear: both;
  margin-top: 6px;
  font-size: 11px;
  color: var(--muted);
}
.hw-profile-position > strong {
  float: right;
  font-size: 12px;
  color: var(--accent);
  font-weight: 500;
}
.hw-profile-position p {
  font-size: 11px;
  color: var(--secondary);
  margin-top: 10px;
}
.hw-profile-position p b {
  float: right;
  font-size: 12px;
  color: var(--green);
  font-weight: 500;
}
.hw-profile-position small {
  display: block;
  font-size: 10px;
  color: var(--muted);
  margin-top: 4px;
}
@container workspace (max-width: 1060px) {
  .hw-layout {
    grid-template-columns: minmax(0, 1fr) 225px;
    gap: 14px;
  }
}
@container workspace (max-width: 747px) {
  .hw-layout {
    grid-template-columns: 1fr;
  }
  .hw-profile {
    position: static;
  }
}
.hw-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: -4px 0 14px;
  padding: 9px 11px;
  border-radius: 13px;
  background: var(--panel);
  border: 1px solid var(--line);
  color: var(--muted);
}
.hw-chip-group {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 6px;
  background: var(--well);
}
.hw-chip-group button {
  padding: 3px 9px;
  border-radius: 4px;
  font-size: 11px;
  color: var(--muted);
}
.hw-chip-group button:hover {
  color: var(--text);
}
.hw-chip-group button.active {
  color: var(--accent);
  background: var(--selected);
  box-shadow: var(--shadow);
}
.hw-filters select {
  min-height: 28px;
  padding: 3px 26px 3px 9px;
  font-size: 11px;
}
.hw-filter-summary {
  margin-left: auto;
  font-size: 11px;
  color: var(--secondary);
}
.hw-filter-reset {
  font-size: 11px;
  color: var(--accent);
}
.hw-player-tag {
  display: inline-block;
  margin-top: 8px;
  padding: 1px 8px;
  border-radius: 4px;
  font-size: 11px;
}
.hw-player-tag.good,
.hw-note .hw-chip-group button.good.active {
  color: var(--green);
  background: var(--green-soft);
}
.hw-player-tag.friend,
.hw-note .hw-chip-group button.friend.active {
  color: var(--accent);
  background: var(--accent-soft);
}
.hw-player-tag.watch,
.hw-note .hw-chip-group button.watch.active {
  color: var(--orange);
  background: var(--orange-soft);
}
.hw-player-tag.avoid,
.hw-note .hw-chip-group button.avoid.active {
  color: var(--red);
  background: var(--red-soft);
}
.hw-note {
  display: flex;
  flex-direction: column;
  gap: 7px;
  text-align: left;
}
.hw-note .hw-chip-group {
  flex-wrap: wrap;
}
.hw-note textarea {
  resize: vertical;
  min-height: 46px;
  padding: 6px 8px;
  font: inherit;
  font-size: 11px;
  color: var(--text);
  background: var(--well);
  border: 1px solid var(--line-strong);
  border-radius: 6px;
}
.hw-note-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
.hw-note-actions button {
  padding: 3px 10px;
  border-radius: 5px;
  font-size: 11px;
  color: var(--secondary);
}
.hw-note-actions .hw-note-save {
  color: white;
  background: var(--action);
}
.hw-note .error {
  font-size: 11px;
  color: var(--red);
}
.hw-encounters {
  text-align: left;
}
.hw-encounters > p {
  font-size: 11px;
  color: var(--secondary);
  margin-bottom: 6px;
}
.hw-encounter {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 0 4px 6px;
  border-left: 2px solid var(--line-strong);
  margin-bottom: 4px;
  font-size: 11px;
}
.hw-encounter.win {
  border-left-color: var(--green);
}
.hw-encounter.loss {
  border-left-color: var(--red);
}
.hw-encounter-text {
  flex: 1;
  min-width: 0;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hw-encounter b {
  font-weight: 500;
  color: var(--text);
  margin-right: 5px;
}
.hw-teammate {
  width: 100%;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 4px;
  border-radius: 5px;
  font-size: 11px;
  text-align: left;
}
.hw-teammate:hover {
  background: var(--hover);
}
.hw-teammate span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hw-teammate small {
  color: var(--muted);
  white-space: nowrap;
}
.hw-score {
  display: block;
  color: var(--secondary);
}
.hw-list-heading > div {
  min-width: 0;
}
</style>
