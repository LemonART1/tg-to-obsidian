import { access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { UsageError } from "./channel.js";
import { STR } from "./strings.js";

export const CONFIG_NAME = "tg-to-obsidian.config.json";

export function defaultConfig(lang = "en") {
  return {
    vault: "",
    folder: "Telegram",
    delayMs: 1500,
    layout: "post",
    links: "wiki",
    images: true,
    lang,
    channels: [{ name: "telegram", since: "2026-01-01", limit: 500 }],
  };
}

export function appDataConfigDir() {
  const appdata = process.env.APPDATA;
  if (appdata) return join(appdata, "tg-to-obsidian");
  return join(process.env.HOME ?? ".", ".config", "tg-to-obsidian");
}

export function configCandidates(cwd = process.cwd(), explicitPath = null) {
  if (explicitPath) return [explicitPath];
  return [
    join(cwd, CONFIG_NAME),
    join(cwd, "config.json"),
    join(appDataConfigDir(), CONFIG_NAME),
    join(appDataConfigDir(), "config.json"),
  ];
}

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function findConfig(explicitPath = null, cwd = process.cwd()) {
  for (const candidate of configCandidates(cwd, explicitPath)) {
    if (await fileExists(candidate)) return candidate;
  }
  return null;
}

export async function loadConfig(path) {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(STR.configRootInvalid);
    }
    return parsed;
  } catch (error) {
    throw new UsageError(STR.configReadFailed.replace("{path}", path).replace("{error}", error.message));
  }
}

export async function loadConfigIfPresent(explicitPath = null, cwd = process.cwd()) {
  const path = await findConfig(explicitPath, cwd);
  if (!path) return { config: {}, path: null };
  return { config: await loadConfig(path), path };
}

export async function createExampleConfig(path, lang = "en") {
  if (await fileExists(path)) {
    throw new UsageError(STR.configExists.replace("{path}", path));
  }
  await writeFile(path, `${JSON.stringify(defaultConfig(lang), null, 2)}\n`, "utf8");
  return path;
}

export function normalizeSince(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new UsageError(STR.invalidDate);
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new UsageError(STR.invalidDate);
  }
  return text;
}

export function pickDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}
