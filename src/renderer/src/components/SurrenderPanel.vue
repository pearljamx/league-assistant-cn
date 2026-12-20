<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from "vue";
import { api } from "../api";
import type { LiveGame, SurrenderVote } from "../../../shared/types";
import { teamVotes } from "../../../shared/surrender";

const props = defineProps<{ vote: SurrenderVote }>();
const game = shallowRef<LiveGame | null>(null);
let active = true;
let retry: ReturnType<typeof setTimeout> | undefined;
async function loadRoster(attempt = 0) {
  const result = await api.getLiveGame().catch(() => null);
  if (!active) return;
  if (result?.ok && result.data?.status === "live") game.value = result.data;
  if (!rows.value.length && attempt < 2)
    retry = setTimeout(() => void loadRoster(attempt + 1), 2300);
}
const rows = computed(() => teamVotes(game.value, props.vote));
const inferred = computed(() => rows.value.some((row) => row.fromCounts));
const choices = {
  started: "本人发起 · 赞成",
  yes: "赞成",
  no: "反对",
  unknown: "未观察到",
};
onMounted(() => void loadRoster());
onUnmounted(() => {
  active = false;
  clearTimeout(retry);
});
</script>

<template>
  <section
    class="surrender-panel"
    aria-label="我方投降投票"
    :style="{
      right: (1 - vote.left) * 100 + 'vw',
      bottom: `clamp(6px, ${(1 - vote.bottom) * 100}vh, 100vh - 18em)`,
    }"
  >
    <header>
      <strong>我方投降投票</strong
      ><small>{{ vote.own === "started" ? "本人发起" : "发起人未公开" }}</small>
    </header>
    <div class="vote-tally">
      <span class="yes">赞成 {{ vote.yes }}</span
      ><span class="no">反对 {{ vote.no }}</span
      ><span>未显示 {{ 5 - vote.yes - vote.no }}</span>
    </div>
    <ul v-if="rows.length">
      <li v-for="row of rows" :key="row.key">
        <span
          >{{ row.name || (row.isSelf ? "本人" : "未公开姓名")
          }}<small v-if="row.isSelf && row.name"> · 我</small></span
        >
        <b :class="row.choice">{{ choices[row.choice] }}</b>
      </li>
    </ul>
    <ul v-else>
      <li>
        <span>本人</span><b :class="vote.own">{{ choices[vote.own] }}</b>
      </li>
    </ul>
    <footer>
      {{
        inferred ? "全员已投，依据票数可确定选择" : "未观察到不代表没投或反对"
      }}
    </footer>
  </section>
</template>

<style scoped>
.surrender-panel {
  position: fixed;
  transform: translateX(-0.7vw);
  width: clamp(210px, 19vw, 320px);
  padding: 0.76em 0.95em;
  border: 1px solid #b2c6f440;
  border-radius: 12px;
  color: #eef5ff;
  background: rgba(12, 22, 39, 0.95);
  box-shadow: 0 4px 18px #0007;
  font:
    clamp(11px, 1.25vh, 17px) / 1.35 "Microsoft YaHei UI",
    sans-serif;
  pointer-events: none;
  user-select: none;
  box-sizing: border-box;
}
header,
li,
.vote-tally {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5em;
}
strong {
  font-size: 1.06em;
}
small,
footer {
  color: #b9c9df;
  font-size: 0.87em;
}
.vote-tally {
  background: #ffffff0f;
  border-radius: 6px;
  margin: 0.5em 0;
  padding: 0.32em 0.53em;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  padding: 0.18em 0;
}
li span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
li b {
  flex: none;
  font-weight: 550;
  color: #b9c9df;
}
.yes,
.started {
  color: #65e8ac;
}
.no {
  color: #ffa098;
}
footer {
  border-top: 1px solid #ffffff1c;
  margin-top: 0.4em;
  padding-top: 0.45em;
}
</style>
