// npm run brand:build 从 resources/icon.svg 生成应用、托盘及界面图标。
import { app, BrowserWindow } from "electron";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = await readFile(resolve(root, "resources/icon.svg"), "utf8");
const icoSizes = [16, 24, 32, 48, 64, 128, 256];

/** ICO 容器：每个尺寸直接内嵌 PNG（Windows Vista 起支持）。 */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const entry = 6 + index * 16;
    header.writeUInt8(size >= 256 ? 0 : size, entry);
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    header.writeUInt8(0, entry + 2);
    header.writeUInt8(0, entry + 3);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map((item) => item.png)]);
}

/** 大小两档轮廓分别栅格化，小图省略内耳等细节，保证在任务栏和托盘清晰可见。 */
const draw = async (svg, sizes) => {
  const icons = {};
  for (const size of sizes) {
    const image = new Image();
    const xml = new DOMParser().parseFromString(svg, "image/svg+xml");
    if (xml.querySelector("parsererror")) throw new Error("图标 SVG 无法解析");
    if (size <= 24) {
      xml.getElementById("details").remove();
      xml.getElementById("stripes").remove();
      xml.getElementById("glints").remove();
      xml.getElementById("smile").setAttribute("stroke-width", "9");
    }
    const scale = size <= 128 ? 4 : 1;
    xml.documentElement.setAttribute("width", size * scale);
    xml.documentElement.setAttribute("height", size * scale);
    image.src =
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(new XMLSerializer().serializeToString(xml));
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, size, size);
    icons[size] = canvas.toDataURL("image/png");
  }
  return icons;
};

app.setPath("userData", resolve(root, "artifacts/brand-profile"));
app.disableHardwareAcceleration();
app
  .whenReady()
  .then(async () => {
    const window = new BrowserWindow({
      show: false,
      webPreferences: { offscreen: true },
    });
    await window.loadURL(
      "data:text/html;charset=utf-8,<!doctype html><body></body>",
    );
    const sizes = [...icoSizes, 512, 1024];
    const data = await window.webContents.executeJavaScript(
      "(" +
        draw.toString() +
        ")(" +
        JSON.stringify(source) +
        "," +
        JSON.stringify(sizes) +
        ")",
    );
    const png = (size) => Buffer.from(data[size].split(",")[1], "base64");
    const assets = resolve(root, "src/renderer/src/assets");
    await mkdir(assets, { recursive: true });
    await writeFile(resolve(root, "resources/icon.png"), png(512));
    await writeFile(resolve(root, "resources/tray.png"), png(16));
    await writeFile(
      resolve(root, "resources/brand/pearljam-hex-1024.png"),
      png(1024),
    );
    await writeFile(
      resolve(root, "resources/icon.ico"),
      ico(icoSizes.map((size) => ({ size, png: png(size) }))),
    );
    await writeFile(resolve(assets, "brand-mark.png"), png(256));
    await writeFile(resolve(assets, "brand-mark-small.png"), png(48));
    console.log("PEARLJAM HEX 图标已生成");
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
