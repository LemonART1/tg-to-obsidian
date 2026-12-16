#!/usr/bin/env node
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  UsageError,
  normalizeChannelName,
} from "../src/channel.js";
import {
  CONFIG_NAME,
  createExampleConfig,
  loadConfigIfPresent,
  normalizeSince,
  pickDefined,
} from "../src/config.js";
import { syncChannel } from "../src/sync.js";
import { STR, STRINGS, getHelp, getLanguage, setLanguage } from "../src/strings.js";

const VALUE_FLAGS = new Set([
  "--vault",
  "--folder",
  "--since",
  "--limit",
  "--layout",
  "--links",
  "--delay",
  "--tz",
  "--config",
  "--lang",
]);

function scanLang(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--lang" && argv[i + 1]) return argv[i + 1];
    if (argv[i].startsWith("--lang=")) return argv[i].split("=", 1)[1];
  }
  return "en";
}

function applyEffectiveLang(candidate) {
  const lang = candidate || "en";
  if (!STRINGS[lang]) throw new UsageError(STR.invalidLang);
  setLanguage(lang);
}
const BOOL_FLAGS = new Set(["--no-images", "--help", "-h", "--version", "-v"]);

export function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (VALUE_FLAGS.has(arg)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new UsageError(STR.flagValueNeeded.replace("{arg}", arg));
      }
      flags[arg.slice(2)] = value;
      i += 1;
    } else if (BOOL_FLAGS.has(arg)) {
      flags[arg.replace(/^-+/, "")] = true;
    } else if (arg.startsWith("-")) {
      throw new UsageError(STR.unknownArg.replace("{arg}", arg));
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function parsePositiveInt(value, message) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new UsageError(message);
  return parsed;
}

function parseDelay(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new UsageError(STR.invalidDelay);
  return parsed;
}

function validateLayout(value) {
  if (value !== "post" && value !== "day") throw new UsageError(STR.invalidLayout);
  return value;
}

function validateLinks(value) {
  if (value !== "wiki" && value !== "md") throw new UsageError(STR.invalidLinks);
  return value;
}

function format(template, values) {
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template,
  );
}

function matchingChannelConfig(config, channelInput) {
  if (!Array.isArray(config.channels)) return {};
  let wanted = null;
  try {
    wanted = normalizeChannelName(channelInput);
  } catch {
    return {};
  }
  for (const item of config.channels) {
    try {
      if (normalizeChannelName(item?.name) === wanted) return item;
    } catch {
      // Плохая запись в конфиге будет поймана при sync, здесь просто пропускаем.
    }
  }
  return {};
}

async function runFetch({ positional, flags }) {
  if (positional.length !== 1) throw new UsageError(STR.needChannel);
  const channelInput = positional[0];
  const { config } = await loadConfigIfPresent(flags.config ?? null);
  applyEffectiveLang(flags.lang || config.lang);
  const channelConfig = matchingChannelConfig(config, channelInput);

  const vault = pickDefined(flags.vault, config.vault);
  const sinceRaw = pickDefined(flags.since, channelConfig.since, config.since);
  const limitRaw = pickDefined(flags.limit, channelConfig.limit, config.limit);
  const result = await syncChannel(channelInput, {
    vault,
    folder: pickDefined(flags.folder, config.folder, "Telegram"),
    since: normalizeSince(sinceRaw),
    limit: limitRaw === undefined ? undefined : parsePositiveInt(limitRaw, STR.invalidLimit),
    layout: validateLayout(pickDefined(flags.layout, config.layout, "post")),
    links: validateLinks(pickDefined(flags.links, config.links, "wiki")),
    images: flags["no-images"] ? false : pickDefined(config.images, true),
    delayMs: parseDelay(pickDefined(flags.delay, config.delayMs, 1500)),
    timeZone: pickDefined(flags.tz, config.tz, config.timeZone),
    isCancelled: () => cancelled,
    onPage: ({ count }) => {
      if (count) console.log(format(STR.fetchingPage, { channel: normalizeChannelName(channelInput), count }));
    },
    onOlder: ({ before }) => console.log(format(STR.olderPage, { before })),
    onPost: (post) => console.log(format(STR.savingPost, { id: post.id })),
    onImage: ({ fileName }) => console.log(format(STR.downloadingImage, { file: fileName })),
    onImageError: ({ url, error }) =>
      console.error(format(STR.imageFailed, { url, error: error.message })),
    onRetry: ({ status, attempt, maxAttempts, waitMs }) =>
      console.error(format(STR.retrying, { status: status || STR.networkWord, attempt, max: maxAttempts, ms: waitMs })),
  });

  if (result.cancelled) {
    console.log(STR.cancelled);
    return 130;
  }
  console.log(
    format(STR.summary, {
      saved: result.saved,
      images: result.images,
      skipped: result.skipped,
      errors: result.errors,
    }),
  );
  return result.errors ? 1 : 0;
}

async function runSync({ flags }) {
  const loaded = await loadConfigIfPresent(flags.config ?? null);
  const config = loaded.config;
  applyEffectiveLang(flags.lang || config.lang);
  if (!loaded.path) throw new UsageError(STR.needConfigForSync);
  if (!Array.isArray(config.channels) || !config.channels.length) {
    throw new UsageError(STR.noChannels);
  }

  let totalSaved = 0;
  let totalImages = 0;
  let totalSkipped = 0;
  let totalErrors = 0;
  let failed = false;

  for (const channelConfig of config.channels) {
    if (cancelled) break;
    const channelInput = channelConfig?.name;
    if (!channelInput) {
      totalErrors += 1;
      failed = true;
      console.error(STR.channelNoName);
      continue;
    }
    try {
      const result = await syncChannel(channelInput, {
        vault: pickDefined(flags.vault, config.vault),
        folder: pickDefined(flags.folder, config.folder, "Telegram"),
        since: normalizeSince(pickDefined(flags.since, channelConfig.since, config.since)),
        limit: (() => {
          const raw = pickDefined(flags.limit, channelConfig.limit, config.limit);
          return raw === undefined ? undefined : parsePositiveInt(raw, STR.invalidLimit);
        })(),
        layout: validateLayout(pickDefined(flags.layout, config.layout, "post")),
        links: validateLinks(pickDefined(flags.links, config.links, "wiki")),
        images: flags["no-images"] ? false : pickDefined(config.images, true),
        delayMs: parseDelay(pickDefined(flags.delay, config.delayMs, 1500)),
        timeZone: pickDefined(flags.tz, config.tz, config.timeZone),
        isCancelled: () => cancelled,
        onPage: ({ count }) => {
          if (count) console.log(format(STR.fetchingPage, { channel: normalizeChannelName(channelInput), count }));
        },
        onOlder: ({ before }) => console.log(format(STR.olderPage, { before })),
        onPost: (post) => console.log(format(STR.savingPost, { id: post.id })),
        onImage: ({ fileName }) => console.log(format(STR.downloadingImage, { file: fileName })),
        onImageError: ({ url, error }) =>
          console.error(format(STR.imageFailed, { url, error: error.message })),
        onRetry: ({ status, attempt, maxAttempts, waitMs }) =>
          console.error(format(STR.retrying, { status: status || STR.networkWord, attempt, max: maxAttempts, ms: waitMs })),
      });
      totalSaved += result.saved;
      totalImages += result.images;
      totalSkipped += result.skipped;
      totalErrors += result.errors;
      if (result.errors) failed = true;
    } catch (error) {
      failed = true;
      totalErrors += 1;
      if (error?.code === "CHANNEL_UNAVAILABLE") {
        console.error(STR.channelUnavailable);
      } else if (error instanceof UsageError) {
        console.error(error.message);
      } else {
        console.error(format(STR.channelError, { channel: channelInput, error: error.message }));
      }
    }
  }

  console.log(
    format(STR.summary, {
      saved: totalSaved,
      images: totalImages,
      skipped: totalSkipped,
      errors: totalErrors,
    }),
  );
  if (cancelled) return 130;
  return failed ? 1 : 0;
}

let cancelled = false;
process.on("SIGINT", () => {
  cancelled = true;
});

export async function main(argv = process.argv.slice(2)) {
  try {
    try {
      setLanguage(scanLang(argv));
    } catch {
      setLanguage("en");
    }
    if (!argv.length || argv.includes("--help") || argv.includes("-h")) {
      console.log(getHelp());
      return 0;
    }
    if (argv.includes("--version") || argv.includes("-v")) {
      console.log("tg-to-obsidian 1.0.0");
      return 0;
    }
    const [command, ...rest] = argv;
    if (!["fetch", "sync", "init"].includes(command)) {
      throw new UsageError(STR.unknownCommand.replace("{cmd}", command));
    }
    const parsed = parseArgs(rest);
    if (command === "init") {
      if (parsed.flags.lang !== undefined && !STRINGS[parsed.flags.lang]) throw new UsageError(STR.invalidLang);
      const path = parsed.flags.config ?? join(process.cwd(), CONFIG_NAME);
      await createExampleConfig(path, getLanguage());
      console.log(format(STR.configCreated, { path }));
      return 0;
    }
    if (command === "fetch") return await runFetch(parsed);
    return await runSync(parsed);
  } catch (error) {
    if (error?.code === "CHANNEL_UNAVAILABLE") {
      console.error(STR.channelUnavailable);
      return 1;
    }
    if (error instanceof UsageError) {
      console.error(error.message);
      return 2;
    }
    console.error(format(STR.errorGeneric, { error: error?.message ?? String(error) }));
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
