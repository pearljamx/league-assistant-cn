<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Gift, PackageCheck, RotateCw } from "@lucide/vue";
import ToggleSwitch from "./ToggleSwitch.vue";
import { notify, state } from "../store";
import { api, unwrap } from "../api";
import {
  chestAreas,
  suggestedChestArea,
  type ChestCommand,
  type ChestState,
} from "../../../shared/free-chest";

const chest = computed(() => state.value.freeChest);
const selected = ref<number | null>(null);
const area = computed(() => chest.value?.area ?? selected.value);
const busy = ref(false);
const removing = ref(false);
const openingShop = ref(false);
watch(
  [
    () => state.value.platform,
    () => state.value.summoner?.puuid,
    () => chest.value?.area,
  ],
  () => {
    selected.value =
      chest.value?.area ?? suggestedChestArea(state.value.platform);
    removing.value = false;
  },
  { immediate: true },
);

const message = computed(() => {
  const info = chest.value;
  if (!info) return "登录国服后，在大厅空闲时设置。排队和对局期间暂停。";
  const detail: Record<ChestState["status"], string> = {
    idle: "核对大区后打开官网，点页面右上角的「登录」。",
    opening: openingShop.value
      ? "点道聚城左侧的「立即登录」，确认账号后关闭窗口。无需购买商品。"
      : "点官网右上角「欢迎」后的「登录」。登录成功后关闭官网窗口，助手会检查资格。",
    login: info.enabled
      ? "商城未确认登录。请先关闭自动领取，再检查资格。"
      : "商城未确认登录，可重查资格或登录道聚城。",
    linked: "已保存大区。检查今日资格，不会自动领取。",
    checking: "正在核对剩余次数和商城价格…",
    ready: "今日可领取 1 次。开启后立即领取，之后每天自动检查。",
    submitting: "已提交免费领取，正在等待腾讯商城回执…",
    claimed: "今日已领取 " + info.essence + " 蓝色精萃",
    sold: "今日剩余 0 次，明天再来。",
    pending: "领取结果待确认。今天不会重复提交，可核对剩余次数。",
    catalog: "无法确认商品仍为免费，已停止领取。请稍后检查。",
    error: "无法核实领取资格。请检查网络和所选大区后再试。",
    interrupted: "登录或对局状态已变化，本次未提交。",
  };
  return detail[info.status];
});
const frozen = computed(
  () =>
    !chest.value ||
    ["opening", "checking", "submitting"].includes(chest.value.status),
);
const canEnable = computed(
  () =>
    chest.value && ["ready", "claimed", "sold"].includes(chest.value.status),
);
const showSignIn = computed(
  () =>
    !chest.value?.enabled &&
    (!chest.value?.area ||
      ["login", "linked", "error"].includes(chest.value.status)),
);
const complete = computed(() => chest.value?.status === "claimed");
const warning = computed(() =>
  ["error", "catalog", "pending", "login", "interrupted"].includes(
    chest.value?.status ?? "",
  ),
);
async function send(command: ChestCommand) {
  if (busy.value && !(command.action === "enable" && !command.enabled)) return;
  busy.value = true;
  if (command.action === "login") openingShop.value = command.site === "shop";
  removing.value = false;
  try {
    if (chest.value) await unwrap(api.freeChest(command, chest.value.view));
  } catch (error) {
    notify((error as Error).message);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="panel chest-panel" aria-label="免费宝箱">
    <div class="chest-info">
      <span class="icon-tile" :class="complete ? 'green' : 'chest-gift'">
        <PackageCheck v-if="complete" :size="22" />
        <Gift v-else :size="22" />
      </span>
      <div>
        <div class="chest-heading">
          <h2>自动领取免费宝箱</h2>
          <span class="chest-price">0 点券</span>
        </div>
        <p role="status" :class="{ warning, complete }">{{ message }}</p>
      </div>
    </div>
    <div class="chest-actions" v-if="chest">
      <select
        v-if="!chest.area"
        aria-label="宝箱领取大区"
        v-model="selected"
        :disabled="busy || frozen"
      >
        <option :value="null" disabled>选择大区</option>
        <option v-for="[id, name] in chestAreas" :key="id" :value="id">
          {{ name }}
        </option>
      </select>
      <strong v-else>{{
        chestAreas.find(([id]) => id === chest?.area)?.[1]
      }}</strong>
      <button
        v-if="showSignIn"
        :class="['button', chest.area ? 'secondary' : 'soft-accent']"
        :disabled="busy || frozen || !area"
        @click="area && send({ action: 'login', area })"
      >
        {{ chest.area ? "重登官网" : "登录官网" }}
      </button>
      <button
        v-if="chest.status === 'pending'"
        class="button secondary"
        :disabled="busy"
        @click="send({ action: 'refresh' })"
      >
        <RotateCw :size="14" />核对剩余次数
      </button>
      <button
        v-else-if="
          chest.area &&
          !(chest.enabled && chest.status === 'login') &&
          !['claimed', 'sold', 'submitting', 'opening'].includes(chest.status)
        "
        :class="['button', showSignIn ? 'soft-accent' : 'secondary']"
        :disabled="busy || frozen"
        @click="
          send(chest.enabled ? { action: 'refresh' } : { action: 'check' })
        "
      >
        <RotateCw :size="14" />{{
          chest.enabled ? "重新检查并领取" : "只检查资格"
        }}
      </button>
      <ToggleSwitch
        label="自动领取免费宝箱"
        :checked="chest.enabled"
        :disabled="
          chest.enabled
            ? chest.status === 'submitting'
            : busy || frozen || !canEnable
        "
        @change="send({ action: 'enable', enabled: $event })"
      />
    </div>
    <ToggleSwitch v-else label="自动领取免费宝箱" disabled :checked="false" />
    <div v-if="chest" class="chest-notice">
      <template v-if="removing">
        <span
          >将清除此助手保存的官网登录状态和大区设置，保留今日领取记录。</span
        >
        <button class="text-button" @click="removing = false">取消</button>
        <button class="text-button remove" @click="send({ action: 'unlink' })">
          确认退出
        </button>
      </template>
      <template v-else>
        <span
          >仅领取登录账号在所选大区的每日蓝色精萃。登录状态独立保存在本机，不占用鼠标。</span
        >
        <button
          v-if="showSignIn && chest.area"
          class="text-button"
          :disabled="busy || frozen"
          @click="area && send({ action: 'login', area, site: 'shop' })"
        >
          登录道聚城
        </button>
        <button
          v-if="chest.area && !chest.enabled && !frozen"
          class="text-button"
          :disabled="busy"
          @click="removing = true"
        >
          退出登录
        </button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.chest-panel {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 14px 18px;
  align-items: center;
  padding: 19px 22px;
}
.chest-info,
.chest-actions,
.chest-heading,
.chest-notice {
  display: flex;
  align-items: center;
  gap: 12px;
}
.chest-gift {
  --from: #769bff;
  --to: #8054ee;
}
.chest-info p {
  margin-top: 4px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.55;
}
.chest-heading {
  flex-wrap: wrap;
  gap: 5px 9px;
}
.chest-heading h2 {
  font-size: 16px;
}
.chest-price {
  padding: 3px 8px;
  border-radius: 8px;
  color: var(--green);
  background: var(--green-soft);
  font-size: 11px;
  font-weight: 600;
}
.chest-notice {
  grid-column: 1/-1;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
.chest-notice span {
  flex: 1;
}
.chest-notice button {
  font-size: 12px;
  padding: 0;
  white-space: nowrap;
}
.chest-actions {
  flex-wrap: wrap;
}
.chest-actions strong {
  font-size: 13px;
  color: var(--secondary);
}
.chest-actions select {
  min-width: 122px;
}
.chest-info .complete {
  color: var(--green);
}
.chest-info .warning {
  color: var(--orange);
}
.chest-notice .remove {
  color: var(--red);
}
@container workspace (max-width: 780px) {
  .chest-actions {
    grid-column: 1/-1;
  }
  .chest-actions .switch {
    margin-left: auto;
  }
}
</style>
