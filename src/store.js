import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function ensureDir(path) {
  await mkdir(path, { recursive: true });
}

export async function loadState(channelDir) {
  const path = join(channelDir, ".tg-state.json");
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    if (parsed && typeof parsed === "object" && parsed.posts && typeof parsed.posts === "object") {
      return { version: 1, lastRunAt: parsed.lastRunAt ?? null, posts: parsed.posts };
    }
  } catch {
    // Нет состояния или оно повреждено: начнем с пустого, файлы на месте не перезапишем вслепую.
  }
  return { version: 1, lastRunAt: null, posts: {} };
}

export async function writeFileAtomic(path, content) {
  await ensureDir(join(path, ".."));
  const tmp = `${path}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, content);
  await rename(tmp, path);
}

export async function saveState(channelDir, state) {
  await ensureDir(channelDir);
  await writeFileAtomic(join(channelDir, ".tg-state.json"), `${JSON.stringify(state, null, 2)}\n`);
}

export function imageExtension(url, contentType) {
  const type = String(contentType ?? "").split(";")[0].trim().toLowerCase();
  const byType = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
  };
  if (byType[type]) return byType[type];
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const match = pathname.match(/\.([a-z0-9]{2,5})$/);
    if (match) {
      const ext = match[1] === "jpeg" ? "jpg" : match[1];
      if (["jpg", "png", "webp", "gif", "avif"].includes(ext)) return ext;
    }
  } catch {
    // Падаем в jpg ниже.
  }
  return "jpg";
}
