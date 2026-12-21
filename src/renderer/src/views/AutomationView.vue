<script setup lang="ts">
import { computed } from "vue";
import { Swords, Zap } from "@lucide/vue";
import { save, settings } from "../store";
import ToggleSwitch from "../components/ToggleSwitch.vue";
import FreeChestControl from "../components/FreeChestControl.vue";
import ChampionListEditor from "../components/ChampionListEditor.vue";
import type { AutoSelectSettings } from "../../../shared/types";

const auto = computed<AutoSelectSettings>(() => ({
  pick: false,
  pickChampions: [],
  ban: false,
  banChampions: [],
  lock: false,
  lockDelayMs: 3000,
  bench: false,
  benchChampions: [],
  ...settings.value.autoSelect,
}));
/** 合并后整体复制成普通数据再跨 preload 传递（响应式数组不能直接克隆）。 */
const patch = (value: Partial<AutoSelectSettings>) =>
  save({
    autoSelect: JSON.parse(JSON.stringify({ ...auto.value, ...value })),
  });
const toggles = [
  {
    key: "pick",
    name: "自动选择英雄",
    hint: "召唤师峡谷轮到你时按列表预选第一个可选英雄；不会覆盖你自己预选的英雄。",
  },
  {
    key: "ban",
    name: "自动禁用英雄",
    hint: "轮到你禁用时按列表预禁，跳过已被禁用、已被选走或队友想选的英雄。",
  },
  {
    key: "bench",
    name: "大乱斗自动抢备选席",
    hint: "备选席出现列表中比当前英雄更靠前的英雄时立即交换；队友留下的英雄要等卡片阶段结束。",
  },
] as const;
</script>

<template>
  <section class="automation-view">
    <FreeChestControl />
    <section class="panel settings-panel">
      <div class="panel-heading">
        <div>
          <h2>游戏流程</h2>
          <p>由你决定何时启用；阶段变化或断开连接时取消待执行操作</p>
        </div>
        <span class="icon-tile blue"><Zap :size="20" /></span>
      </div>
      <div class="setting-row">
        <div>
          <strong>自动接受对局</strong>
          <p>客户端出现接受提示后执行，仅处理当前确认。默认关闭。</p>
        </div>
        <ToggleSwitch
          label="自动接受对局"
          :checked="settings.autoAccept"
          @change="save({ autoAccept: $event })"
        />
      </div>
      <div class="setting-row">
        <div>
          <strong>接受延迟</strong>
          <p>确认阶段结束或连接断开时取消。</p>
        </div>
        <select
          aria-label="接受延迟"
          :value="settings.acceptDelayMs"
          @change="
            save({
              acceptDelayMs: Number(($event.target as HTMLSelectElement).value),
            })
          "
        >
          <option v-for="n in 10" :key="n" :value="n * 1000">{{ n }} 秒</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <strong>自动匹配</strong>
          <p>
            仅房主生效。满足下方条件后倒计时匹配，自动回房后同样生效。手动取消或拒绝对局后，本轮不再自动排队。
          </p>
        </div>
        <ToggleSwitch
          label="自动匹配"
          :checked="!!settings.autoMatch"
          @change="save({ autoMatch: $event })"
        />
      </div>
      <div class="setting-row">
        <div>
          <strong>匹配延迟</strong>
          <p>条件满足后开始倒计时，期间可在 Mini 窗跳过本次。</p>
        </div>
        <select
          aria-label="匹配延迟"
          :value="settings.autoMatchDelayMs ?? 3000"
          @change="
            save({
              autoMatchDelayMs: Number(
                ($event.target as HTMLSelectElement).value,
              ),
            })
          "
        >
          <option v-for="n in 30" :key="n" :value="n * 1000">{{ n }} 秒</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <strong>房间最少人数</strong>
          <p>房间人数达到后才自动匹配，例如等朋友进齐再排。</p>
        </div>
        <select
          aria-label="房间最少人数"
          :value="settings.autoMatchMinMembers ?? 1"
          @change="
            save({
              autoMatchMinMembers: Number(
                ($event.target as HTMLSelectElement).value,
              ),
            })
          "
        >
          <option v-for="n in 5" :key="n" :value="n">{{ n }} 人</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <strong>等待被邀请者回应</strong>
          <p>有未回应的邀请时暂不自动匹配。</p>
        </div>
        <ToggleSwitch
          label="等待被邀请者回应"
          :checked="settings.autoMatchWaitInvites !== false"
          @change="save({ autoMatchWaitInvites: $event })"
        />
      </div>
      <div class="setting-row">
        <div>
          <strong>结算后自动回到房间</strong>
          <p>
            对局结束后自动跳过赞誉，直接回房。开启自动匹配后，回房满足条件会继续排队。
          </p>
        </div>
        <ToggleSwitch
          label="结算后自动回到房间"
          :checked="!!settings.autoPlayAgain"
          @change="save({ autoPlayAgain: $event })"
        />
      </div>
      <div class="setting-row">
        <div>
          <strong>自动跳过赞誉</strong>
          <p>
            {{
              settings.autoPlayAgain
                ? "自动回房已包含跳过赞誉。关闭自动回房后会恢复你原来的设置。"
                : "跳过点赞，停留在结算页查看战绩。不会给任何玩家点赞。"
            }}
          </p>
        </div>
        <ToggleSwitch
          label="自动跳过赞誉"
          :checked="!!(settings.autoPlayAgain || settings.autoSkipHonor)"
          :disabled="!!settings.autoPlayAgain"
          @change="save({ autoSkipHonor: $event })"
        />
      </div>
    </section>
    <section class="panel settings-panel">
      <div class="panel-heading">
        <div>
          <h2>自动选人与禁用</h2>
          <p>默认全部关闭。未开启自动锁定时，只预选或预禁。</p>
        </div>
        <span class="icon-tile purple"><Swords :size="20" /></span>
      </div>
      <div v-for="item in toggles" :key="item.key" class="setting-row stacked">
        <div class="setting-row-head">
          <div>
            <strong>{{ item.name }}</strong>
            <p>{{ item.hint }}</p>
          </div>
          <ToggleSwitch
            :label="item.name"
            :checked="auto[item.key]"
            @change="patch({ [item.key]: $event })"
          />
        </div>
        <ChampionListEditor
          :model-value="auto[(item.key + 'Champions') as 'pickChampions']"
          :label="item.name + '列表'"
          @update:model-value="patch({ [item.key + 'Champions']: $event })"
        />
      </div>
      <div class="setting-row">
        <div>
          <strong>自动锁定</strong>
          <p>
            预选/预禁后等待设定时间再锁定；期间你改选其他英雄就不会锁定。大乱斗英雄卡片没有单独确认步骤，只有打开此项才会自动拿卡片。默认关闭。
          </p>
        </div>
        <div class="setting-inline">
          <select
            aria-label="锁定延迟"
            :value="auto.lockDelayMs"
            :disabled="!auto.lock"
            @change="
              patch({
                lockDelayMs: Number(($event.target as HTMLSelectElement).value),
              })
            "
          >
            <option :value="1000">1 秒</option>
            <option :value="3000">3 秒</option>
            <option :value="5000">5 秒</option>
            <option :value="10000">10 秒</option>
          </select>
          <ToggleSwitch
            label="自动锁定"
            :checked="auto.lock"
            @change="patch({ lock: $event })"
          />
        </div>
      </div>
      <p class="automation-note">
        只有开启自动匹配后，助手才会在条件满足时自动排队。购买装备与选择强化仍由你操作。
      </p>
    </section>
  </section>
</template>
