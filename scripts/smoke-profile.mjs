import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

// 桌面和便携版检查会保存界面选项。只使用一次性的用户目录，避免沿用真实自动化设置。
export async function smokeProfile() {
  const root = resolve("artifacts/smoke-profiles");
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, "desktop-"));
  await mkdir(join(directory, "local"));
  await writeFile(
    join(directory, "local", "settings.json"),
    JSON.stringify({
      closeAction: "quit",
      autoCheckUpdate: false,
      autoRecognize: false,
      autoRecognizeV2: true,
      surrenderOverlay: false,
      companionWindows: false,
    }),
    "utf8",
  );
  return directory;
}
