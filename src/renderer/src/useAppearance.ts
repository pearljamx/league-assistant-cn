import { watch, type Ref } from "vue";
import type { Settings } from "../../shared/types";

/** 颜色由 CSS light-dark() 统一决策。system 模式直接响应 Windows 外观变化。 */
export function useAppearance(settings: Ref<Settings>) {
  watch(
    () => settings.value.appearance,
    (value) => {
      document.documentElement.dataset.appearance = value ?? "system";
    },
    { immediate: true },
  );
}
