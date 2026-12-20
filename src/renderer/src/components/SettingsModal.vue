<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import {
  AppWindow,
  ArrowUpRight,
  ExternalLink,
  Info,
  MonitorCog,
  ScanLine,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from "@lucide/vue";
import { api } from "../api";
import BrandMark from "./BrandMark.vue";
import brandArt from "../assets/summit-about.webp";
import {
  acceptUpdate,
  encounterRevision,
  notify,
  openPlayer,
  save,
  settings,
  state,
  updateState,
  type SettingsSection,
} from "../store";
import ToggleSwitch from "./ToggleSwitch.vue";
import { vDialog } from "./dialog";
import { date, playerTagNames } from "../format";
import type {
  AramggStatus,
  CloseAction,
  PlayerNote,
} from "../../../shared/types";
import { version as appVersion } from "../../../../package.json";

const props = defineProps<{ initialSection: SettingsSection }>();
const emit = defineEmits<{ close: [] }>();
const appearances = [
  { id: "system", label: "跟随系统" },
  { id: "light", label: "浅色" },
  { id: "dark", label: "深色" },
] as const;
const sections = [
  { id: "general", name: "通用", icon: MonitorCog, color: "gray" },
  { id: "windows", name: "多窗口", icon: AppWindow, color: "blue" },
  { id: "recognition", name: "海克斯识别", icon: ScanLine, color: "purple" },
  { id: "players", name: "玩家标记", icon: Tag, color: "pink" },
  { id: "data", name: "数据与隐私", icon: ShieldCheck, color: "green" },
  { id: "about", name: "关于", icon: Info, color: "blue" },
] as const;
const section = ref<SettingsSection>(props.initialSection);
const body = ref<HTMLElement>();
watch(section, () => body.value?.scrollTo(0, 0));
const displays = ref([
  { id: 0, name: "自动跟随游戏窗口", width: 0, height: 0 },
]);
async function openCompanions() {
  const result = await api.companionWindow("show");
  if (!result.ok) notify(result.error || "无法打开客户端小窗");
}
const notes = ref<PlayerNote[]>([]);
async function loadNotes() {
  const result = await api.listPlayerNotes();
  if (result.ok) notes.value = result.data ?? [];
}
async function removeNote(puuid: string) {
  const result = await api.deletePlayerNote(puuid);
  if (result.ok)
    notes.value = notes.value.filter((item) => item.puuid !== puuid);
  else notify(result.error || "删除失败");
}
async function clearEncounters() {
  const owner = state.value.summoner?.puuid,
    platform = state.value.platform;
  const result = await api.clearEncounters();
  if (
    owner !== state.value.summoner?.puuid ||
    platform !== state.value.platform
  )
    return;
  if (result.ok) encounterRevision.value++;
  notify(result.ok ? "已清除本账号的遇到记录" : result.error || "清除失败");
}
function viewNote(note: PlayerNote) {
  openPlayer({ puuid: note.puuid, name: note.name, level: null });
  emit("close");
}
// aramgg API Key 只写不读：界面只发送新 Key，主进程加密保存，返回状态只含末 4 位。
const aramgg = ref<AramggStatus | null>(null),
  keyDraft = ref(""),
  keyBusy = ref(false),
  keyError = ref("");
async function loadAramgg() {
  const result = await api.getAramggStatus();
  if (result.ok) aramgg.value = result.data ?? null;
}
async function saveKey(clear = false) {
  keyBusy.value = true;
  keyError.value = "";
  const result = await api.saveAramggKey(clear ? null : keyDraft.value.trim());
  keyBusy.value = false;
  if (result.ok) {
    aramgg.value = result.data ?? null;
    keyDraft.value = "";
    notify(
      clear
        ? "已清除 aramgg API Key"
        : "已保存 aramgg API Key（加密保存在本机）",
    );
  } else keyError.value = result.error || "保存失败";
}
const updateBusy = ref(false);
async function runUpdate(action: "check" | "download" | "install" | "page") {
  updateBusy.value = true;
  const result = await api.updateAction(action);
  updateBusy.value = false;
  if (result.ok && result.data) acceptUpdate(result.data);
  else notify(result.error || "更新操作失败");
}
const updateDate = (value: string | null) =>
  value ? new Date(value).toLocaleDateString("zh-CN") : "";
onMounted(async () => {
  void loadNotes();
  void loadAramgg();
  const result = await api.getDisplays();
  if (result.ok && result.data) displays.value = result.data;
});
</script>

<template>
  <div class="modal-backdrop" @click.self="$emit('close')">
    <section
      v-dialog
      @keydown.esc.stop="$emit('close')"
      class="modal settings-modal"
      role="dialog"
      aria-modal="true"
      aria-label="设置"
    >
      <nav class="settings-nav" aria-label="设置分类">
        <h2>设置</h2>
        <button
          v-for="item in sections"
          :key="item.id"
          :class="{ active: section === item.id }"
          :aria-pressed="section === item.id"
          @click="section = item.id"
        >
          <span :class="['icon-tile', item.color]"
            ><component :is="item.icon" :size="16" /></span
          >{{ item.name }}
        </button>
      </nav>
      <button
        class="icon-button settings-close"
        aria-label="关闭设置"
        @click="$emit('close')"
      >
        <X :size="19" />
      </button>
      <div ref="body" class="settings-body">
        <template v-if="section === 'general'">
          <h3>外观</h3>
          <div class="appearance-settings" role="group" aria-label="外观模式">
            <button
              v-for="choice in appearances"
              :key="choice.id"
              :class="[
                'appearance-choice',
                { active: (settings.appearance ?? 'system') === choice.id },
              ]"
              :aria-pressed="(settings.appearance ?? 'system') === choice.id"
              @click="save({ appearance: choice.id })"
            >
              <span :class="['theme-example', choice.id]" aria-hidden="true"
                ><span></span
              ></span>
              {{ choice.label }}
            </button>
          </div>
          <div class="setting-row">
            <div>
              <strong>关闭主窗口时</strong>
              <p>最小化到托盘后，客户端小窗与自动接受仍会按设置工作。</p>
            </div>
            <select
              aria-label="关闭主窗口时"
              :value="settings.closeAction ?? 'ask'"
              @change="
                save({
                  closeAction: ($event.target as HTMLSelectElement)
                    .value as CloseAction,
                })
              "
            >
              <option value="ask">每次询问</option>
              <option value="tray">最小化到托盘</option>
              <option value="quit">退出助手</option>
            </select>
          </div>
          <div class="setting-row">
            <div>
              <strong>托盘菜单</strong>
              <p>右键托盘图标可切换自动接受、客户端小窗或退出。</p>
            </div>
          </div>
          <div class="setting-row">
            <div>
              <strong>键盘快捷键</strong>
              <p>
                Ctrl + K 搜索召唤师　·　Ctrl + B 切换侧栏　·　Ctrl + , 打开设置
              </p>
              <p>F6 手动识别海克斯三选一　·　Esc 关闭弹窗</p>
            </div>
          </div>
        </template>
        <template v-if="section === 'windows'">
          <h3>多窗口</h3>
          <div class="setting-row">
            <div>
              <strong>自动显示客户端小窗</strong>
              <p>
                客户端打开即显示 Mini 小窗。进入游戏后 Mini
                收起，英雄推荐窗保留到对局结束。
              </p>
            </div>
            <ToggleSwitch
              label="自动显示客户端小窗"
              :checked="settings.companionWindows !== false"
              @change="save({ companionWindows: $event })"
            />
          </div>
          <div class="setting-row">
            <div>
              <strong>重新打开小窗</strong>
              <p>
                默认贴在客户端旁边。点头像直接换用，右键只查看，峡谷不会自动锁定。
              </p>
            </div>
            <button class="button secondary" @click="openCompanions">
              打开小窗<ArrowUpRight :size="14" />
            </button>
          </div>
          <div class="setting-row">
            <div>
              <strong>小窗位置</strong>
              <p>
                {{
                  settings.companionPosition?.picker ||
                  settings.companionPosition?.info
                    ? "已记住上次拖动的位置，下次显示和重新启动后放回原处。"
                    : "拖动小窗后会记住位置；目前贴在客户端旁边。"
                }}
              </p>
            </div>
            <button
              class="button secondary"
              :disabled="
                !settings.companionPosition?.picker &&
                !settings.companionPosition?.info
              "
              @click="save({ companionPosition: null })"
            >
              恢复自动贴靠
            </button>
          </div>
          <div class="setting-row">
            <div>
              <strong>游戏内悬浮窗</strong>
              <p>控制三选一标注和投降面板。穿透点击，不抢走游戏焦点。</p>
            </div>
            <ToggleSwitch
              label="游戏内悬浮窗"
              :checked="settings.overlay"
              @change="save({ overlay: $event })"
            />
          </div>
          <div class="setting-row">
            <div>
              <strong>投降面板</strong>
              <p>
                悬浮窗开启时，在前台对局中本地识别五格投票框，显示本队名单、票数和本人选择。匿名投票无法逐人区分时显示未观察到。画面不保存、不上传。
              </p>
            </div>
            <ToggleSwitch
              label="投降面板"
              :checked="settings.surrenderOverlay === true"
              @change="save({ surrenderOverlay: $event })"
            />
          </div>
        </template>
        <template v-if="section === 'recognition'">
          <h3>海克斯识别</h3>
          <div class="setting-row">
            <div>
              <strong>自动检测三选一</strong>
              <p>
                海克斯对局中定位到三张卡后立即提示，英雄推荐窗同步显示识别状态和评级。也可按
                F6 手动识别。截图只在内存中处理，不保存、不上传。
              </p>
            </div>
            <ToggleSwitch
              label="自动检测三选一"
              :checked="settings.autoRecognize"
              @change="save({ autoRecognize: $event })"
            />
          </div>
          <div class="setting-row">
            <div>
              <strong>识别显示器</strong>
              <p>推荐自动跟随前台游戏窗口。游戏需使用无边框或窗口模式。</p>
            </div>
            <select
              aria-label="识别显示器"
              :value="settings.monitor"
              @change="
                save({
                  monitor: Number(($event.target as HTMLSelectElement).value),
                })
              "
            >
              <option
                v-for="display in displays"
                :key="display.id"
                :value="display.id"
              >
                {{ display.name }}
              </option>
            </select>
          </div>
        </template>
        <template v-if="section === 'players'">
          <h3>玩家标记</h3>
          <p class="settings-disclaimer">
            标记与备注只保存在本机。“与你同局”来自你自己的战绩，最多保留与每位玩家同局的
            30 场，包含当局胜负和 K/D/A。
          </p>
          <div v-for="note in notes" :key="note.puuid" class="setting-row">
            <div>
              <strong
                >{{ note.name
                }}<span v-if="note.tag" :class="['note-tag', note.tag]">{{
                  playerTagNames[note.tag]
                }}</span></strong
              >
              <p>
                {{ note.note || "无备注" }} · {{ note.platform || "国服" }} ·
                {{ date(note.updatedAt) }}
              </p>
            </div>
            <div class="note-actions">
              <button
                class="text-button"
                :aria-label="'查看标记玩家 ' + note.name"
                @click="viewNote(note)"
              >
                查看
              </button>
              <button
                class="icon-button"
                :aria-label="'删除标记 ' + note.name"
                @click="removeNote(note.puuid)"
              >
                <Trash2 :size="15" />
              </button>
            </div>
          </div>
          <p v-if="!notes.length" class="empty-inline">
            还没有标记的玩家。在战绩页的玩家资料里可以添加。
          </p>
          <div class="setting-row">
            <div>
              <strong>清除遇到记录</strong>
              <p>
                清除当前账号和大区的同局记录，保留玩家标记。再次加载自己的战绩会重新记录同局玩家。
              </p>
            </div>
            <button
              class="button secondary"
              :disabled="state.status !== 'connected'"
              @click="clearEncounters"
            >
              清除
            </button>
          </div>
        </template>
        <template v-if="section === 'data'">
          <h3>数据与隐私</h3>
          <div class="setting-row">
            <div>
              <strong>海克斯数据来源</strong>
              <p>
                默认 aramgg：腾讯国服推荐顺序与分级 + aramgg
                全球胜率；也可改用国服 AramHex 样本。
              </p>
            </div>
            <select
              aria-label="海克斯数据来源"
              :value="settings.hexSource ?? 'aramgg'"
              @change="
                save({
                  hexSource: ($event.target as HTMLSelectElement).value as
                    | 'aramgg'
                    | 'aramhex',
                })
              "
            >
              <option value="aramgg">aramgg（默认）</option>
              <option value="aramhex">国服 AramHex 样本</option>
            </select>
          </div>
          <div class="aramgg-key public-data">
            <div class="aramgg-key-head">
              <strong>PEARLJAM HEX 公共数据</strong>
            </div>
            <p>
              无需 Key：由 PEARLJAM HEX 定时从 aramgg 同步，先读国内镜像、再读
              GitHub，每个文件按 SHA-256 校验；启动时与每 30 分钟检查更新。
            </p>
            <p class="aramgg-key-status public-status">
              <template v-if="aramgg?.public?.available">
                数据版本 {{ aramgg.public.dataVersion }} · 最新
                {{ aramgg.public.current }} / {{ aramgg.public.total }} 个英雄
                <template v-if="aramgg.public.synced > aramgg.public.current">
                  （其余为旧版本，轮转更新中）</template
                >
                · 更新于 {{ date(aramgg.public.generatedAt) }} · 来自
                {{ aramgg.public.host
                }}<template v-if="aramgg.public.stale">
                  · 暂时无法联网，显示上次清单</template
                >
              </template>
              <template v-else>
                {{ aramgg?.public?.error || "公共数据暂不可用" }}；可填写个人
                Key 或改用国服 AramHex。
              </template>
            </p>
          </div>
          <div class="aramgg-key">
            <div class="aramgg-key-head">
              <strong>个人 aramgg API Key（可选）</strong>
              <button
                class="text-button"
                @click="api.openExternal('aramgg-developer')"
              >
                获取 Key<ArrowUpRight :size="13" />
              </button>
            </div>
            <p>
              公共数据不可用或缺少某个英雄时才使用。Key 用 Windows
              加密存储保存在本机，只在主进程使用，不会上传、写入日志或显示完整内容。免费计划每天
              200 额度，同一数据版本内已读取的英雄不再消耗。
            </p>
            <form class="aramgg-key-form" @submit.prevent="saveKey()">
              <input
                v-model="keyDraft"
                type="password"
                autocomplete="off"
                spellcheck="false"
                aria-label="aramgg API Key"
                :placeholder="
                  aramgg?.configured
                    ? '已配置 ' + aramgg.masked + '，输入新 Key 可替换'
                    : '粘贴 hx_live_ 开头的 Key'
                "
              />
              <button
                class="button primary"
                type="submit"
                :disabled="keyBusy || !keyDraft.trim()"
              >
                保存
              </button>
              <button
                v-if="aramgg?.configured"
                class="button secondary"
                type="button"
                :disabled="keyBusy"
                @click="saveKey(true)"
              >
                清除
              </button>
            </form>
            <p class="aramgg-key-status">
              {{ aramgg?.configured ? "已配置 " + aramgg.masked : "未配置" }}
              <template v-if="aramgg?.dataVersion">
                · 数据版本 {{ aramgg.dataVersion }}</template
              ><template
                v-if="
                  aramgg?.creditsRemaining !== null &&
                  aramgg?.creditsRemaining !== undefined
                "
              >
                · 今日剩余 {{ aramgg.creditsRemaining }} /
                {{ aramgg.creditsDaily ?? "—" }}</template
              >
            </p>
            <p v-if="keyError || aramgg?.error" class="warning-text small">
              {{ keyError || aramgg?.error }}
            </p>
          </div>
          <div class="setting-row">
            <div>
              <strong>客户端连接</strong>
              <p>{{ state.message }}</p>
            </div>
            <span class="tiny-tag">{{ state.region || "等待连接" }}</span>
          </div>
          <div class="setting-row">
            <div>
              <strong>海斗数值分</strong>
              <p>
                优先接入 Hexdata，当前等待正式接入资料与授权，不生成替代评分。
              </p>
            </div>
            <button
              class="button secondary"
              @click="api.openExternal('hexdata')"
            >
              官方查分页<ExternalLink :size="14" />
            </button>
          </div>
          <div class="setting-row">
            <div>
              <strong>海克斯分层数据</strong>
              <p>
                AramHex · CC BY-NC 4.0。娱乐、中分和前 5%
                为推算分组，非官方段位。
              </p>
            </div>
            <button
              class="text-button"
              @click="api.openExternal('data-license')"
            >
              数据与许可<ArrowUpRight :size="14" />
            </button>
          </div>
          <div class="privacy-note">
            <ShieldCheck :size="16" /><span
              >客户端认证只在主进程内存中使用。用户配置和成功查询的缓存保存在本机，截图不保存到磁盘。</span
            >
          </div>
        </template>
        <template v-if="section === 'about'">
          <h3>关于</h3>
          <div class="about-brand">
            <img class="about-art" :src="brandArt" alt="" />
            <BrandMark :size="64" shimmer />
            <div>
              <strong
                ><span class="about-pearl">PEARLJAM</span> HEX
                <small>v{{ appVersion }}</small></strong
              >
              <p>把每一次三选一，磨成珍珠。</p>
              <small>由 PEARLJAM（pearljamx）制作的英雄联盟国服助手</small>
            </div>
          </div>
          <div class="setting-row update-row">
            <div>
              <strong
                >在线更新
                <small v-if="updateState?.latest"
                  >最新 v{{ updateState.latest }}
                  {{ updateDate(updateState.publishedAt) }}</small
                ></strong
              >
              <p>
                {{ updateState?.message || "尚未检查更新" }}
              </p>
              <div
                v-if="updateState?.status === 'downloading'"
                class="update-progress"
              >
                <span
                  :style="{
                    width: Math.round((updateState.progress ?? 0) * 100) + '%',
                  }"
                ></span>
              </div>
              <p class="update-hint">
                从 GitHub 发布页下载安装包，按同一发布的 SHA256SUMS
                校验后静默安装并自动重启；设置与数据保留。便携版需手动下载。
              </p>
            </div>
            <div class="update-actions">
              <button
                v-if="updateState?.status === 'ready'"
                class="button primary"
                @click="runUpdate('install')"
              >
                重启并安装
              </button>
              <button
                v-else-if="
                  updateState?.status === 'available' && updateState.installable
                "
                class="button primary"
                :disabled="updateBusy"
                @click="runUpdate('download')"
              >
                下载更新
              </button>
              <button
                v-else
                class="button secondary"
                :disabled="
                  updateBusy ||
                  updateState?.status === 'checking' ||
                  updateState?.status === 'downloading'
                "
                @click="runUpdate('check')"
              >
                检查更新
              </button>
              <button
                v-if="updateState?.pageUrl"
                class="text-button"
                @click="runUpdate('page')"
              >
                发布页<ArrowUpRight :size="14" />
              </button>
            </div>
          </div>
          <div class="setting-row">
            <div>
              <strong>自动检查更新</strong>
              <p>
                启动后与每 6 小时读取一次 GitHub 发布信息，只提示，不自动安装。
              </p>
            </div>
            <ToggleSwitch
              label="自动检查更新"
              :checked="settings.autoCheckUpdate !== false"
              @change="save({ autoCheckUpdate: $event })"
            />
          </div>
          <div class="setting-row">
            <div>
              <strong>项目主页</strong>
              <p>面向国服的独立社区项目，代码以 MIT 许可公开。</p>
            </div>
            <button class="text-button" @click="api.openExternal('github')">
              GitHub<ArrowUpRight :size="14" />
            </button>
          </div>
          <div class="setting-row">
            <div>
              <strong>致谢与数据来源</strong>
              <p>
                界面参考 Apple 人机界面指南，功能参考
                LeagueAkari。国服统计来自腾讯 101 与 AramHex（CC BY-NC
                4.0）；海克斯全球样本来自 aramgg.com 官方数据 API（经 PEARLJAM
                HEX
                公共数据包分发）；游戏内卡片标注思路参考太农海克斯助手（经作者授权，本项目独立实现）；强化图标来自本机客户端；大乱斗平衡调整来自
                League of Legends Wiki（CC BY-SA 3.0）。
              </p>
            </div>
          </div>
          <p class="settings-disclaimer">
            本项目不隶属于腾讯或 Riot
            Games，不代表其观点。助手不读取游戏内存、不注入或修改游戏程序；自动匹配等自动操作只在你开启后执行。
          </p>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.update-row {
  align-items: flex-start;
}
.update-row strong small {
  margin-left: 6px;
  font-weight: 400;
  color: var(--muted);
}
.update-progress {
  height: 4px;
  margin: 6px 0;
  border-radius: 2px;
  background: var(--control);
  overflow: hidden;
}
.update-progress span {
  display: block;
  height: 100%;
  background: var(--accent);
  transition: width 0.2s;
}
.update-hint {
  font-size: 11px;
  color: var(--muted);
}
.update-actions {
  flex-shrink: 0;
  white-space: nowrap;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
</style>
