import { access, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { UsageError, normalizeChannelName } from "./channel.js";
import { defaultSleep, fetchChannelPosts, fetchWithRetry } from "./fetch.js";
import { dayFileName, formatDateKey, postFileName } from "./naming.js";
import { buildDayNote, buildDaySection, buildPostNote } from "./render.js";
import { STR } from "./strings.js";
import { ensureDir, imageExtension, loadState, saveState, writeFileAtomic } from "./store.js";

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function existingPostId(filePath) {
  try {
    const content = await readFile(filePath, "utf8");
    const match = content.match(/^post:\s*(\d+)\s*$/m);
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

async function uniquePostPath(channelDir, fileName, postId) {
  const candidate = join(channelDir, fileName);
  if (!(await exists(candidate))) return candidate;
  const withoutExt = fileName.replace(/\.md$/i, "");
  return join(channelDir, `${withoutExt} ${postId}.md`);
}

function sectionMarker(post, options) {
  const section = buildDaySection(post, options);
  return section.split("\n")[0];
}

export async function syncChannel(channelInput, options = {}) {
  const channel = normalizeChannelName(channelInput);
  const vault = options.vault;
  if (!vault) throw new UsageError(STR.needVault);

  const folder = options.folder ?? "Telegram";
  const channelDir = join(vault, folder, channel);
  const attachmentsDir = join(channelDir, "attachments");
  const delayMs = options.delayMs ?? 1500;
  const sleep = options.sleep ?? defaultSleep;
  const layout = options.layout ?? "post";
  const linksMode = options.links ?? "wiki";
  const stats = { channel, fetched: 0, saved: 0, images: 0, skipped: 0, errors: 0, cancelled: false };

  await ensureDir(channelDir);
  const posts = await fetchChannelPosts(channel, {
    fetchImpl: options.fetchImpl,
    sleep,
    delayMs,
    retryDelayMs: options.retryDelayMs,
    maxAttempts: options.maxAttempts,
    since: options.since,
    limit: options.limit,
    isCancelled: options.isCancelled,
    onRetry: options.onRetry,
    onPage: options.onPage,
    onOlder: options.onOlder,
  });
  stats.fetched = posts.length;
  if (options.isCancelled?.()) stats.cancelled = true;

  const state = await loadState(channelDir);
  const newPosts = [];
  for (const post of posts) {
    if (post.service || state.posts[String(post.id)]) {
      stats.skipped += 1;
    } else {
      newPosts.push(post);
    }
  }

  const imageFilesByPost = new Map();

  async function downloadPostImages(post) {
    const files = [];
    if (!options.images || !(post.photos ?? []).length) {
      post.photos?.forEach(() => files.push(null));
      return files;
    }
    await ensureDir(attachmentsDir);
    for (let index = 0; index < post.photos.length; index += 1) {
      if (options.isCancelled?.()) {
        stats.cancelled = true;
        files.push(null);
        continue;
      }
      if (index > 0) await sleep(delayMs + Math.floor(Math.random() * 501));
      const url = post.photos[index];
      try {
        const response = await fetchWithRetry(url, {
          fetchImpl: options.fetchImpl,
          sleep,
          delayMs: Math.min(delayMs, 500),
          maxAttempts: options.maxAttempts ?? 4,
          onRetry: options.onRetry,
        });
        if (!response || response.status < 200 || response.status >= 300) {
          throw new Error(STR.httpCode.replace("{code}", String(response?.status ?? STR.networkWord)));
        }
        const bytes = Buffer.from(await response.arrayBuffer());
        const ext = imageExtension(url, response.headers?.get?.("Content-Type"));
        const fileName = `${channel}_${post.id}_${index + 1}.${ext}`;
        await writeFile(join(attachmentsDir, fileName), bytes);
        files.push(fileName);
        stats.images += 1;
        options.onImage?.({ post, fileName, url });
      } catch (error) {
        stats.errors += 1;
        files.push(null);
        options.onImageError?.({ post, url, error });
      }
    }
    return files;
  }

  if (layout === "day") {
    const byDay = new Map();
    for (const post of newPosts) {
      if (options.isCancelled?.()) break;
      const imageFiles = await downloadPostImages(post);
      imageFilesByPost.set(post.id, imageFiles);
      const key = formatDateKey(post.date, options.timeZone);
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(post);
    }

    for (const dayKey of [...byDay.keys()].sort()) {
      if (options.isCancelled?.()) break;
      const dayPosts = byDay.get(dayKey).sort((a, b) => a.id - b.id);
      const filePath = join(channelDir, dayFileName(dayPosts[0].date, options.timeZone));
      const renderOptions = {
        channel,
        linksMode,
        timeZone: options.timeZone,
      };
      if (await exists(filePath)) {
        const existing = await readFile(filePath, "utf8");
        let updated = existing.endsWith("\n") ? existing : `${existing}\n`;
        let appended = 0;
        for (const post of dayPosts) {
          const opts = { ...renderOptions, imageFiles: imageFilesByPost.get(post.id) ?? [] };
          const marker = sectionMarker(post, opts);
          if (!updated.includes(marker)) {
            updated += `\n${buildDaySection(post, opts)}\n`;
            appended += 1;
          }
        }
        if (appended > 0) {
          await writeFileAtomic(filePath, updated);
          stats.saved += appended;
        }
      } else {
        const finalContent = buildDayNote(dayKey, dayPosts, {
          ...renderOptions,
          imageFilesByPost: Object.fromEntries(imageFilesByPost),
        });
        await writeFileAtomic(filePath, finalContent);
        stats.saved += dayPosts.length;
      }
      for (const post of dayPosts) {
        state.posts[String(post.id)] = {
          file: basename(filePath),
          savedAt: new Date().toISOString(),
        };
      }
      state.lastRunAt = new Date().toISOString();
      await saveState(channelDir, state);
    }
  } else {
    for (const post of newPosts) {
      if (options.isCancelled?.()) break;
      try {
        const fileName = postFileName(post, options.timeZone);
        const candidatePath = join(channelDir, fileName);
        if ((await existingPostId(candidatePath)) === post.id) {
          state.posts[String(post.id)] = {
            file: fileName,
            savedAt: new Date().toISOString(),
          };
          await saveState(channelDir, state);
          stats.skipped += 1;
          continue;
        }
        options.onPost?.(post);
        const imageFiles = await downloadPostImages(post);
        const note = buildPostNote(post, { channel, linksMode, imageFiles });
        const filePath = await uniquePostPath(channelDir, fileName, post.id);
        await writeFileAtomic(filePath, note);
        state.posts[String(post.id)] = {
          file: basename(filePath),
          savedAt: new Date().toISOString(),
        };
        state.lastRunAt = new Date().toISOString();
        await saveState(channelDir, state);
        stats.saved += 1;
      } catch (error) {
        stats.errors += 1;
        options.onPostError?.({ post, error });
      }
    }
  }

  if (stats.saved > 0) {
    state.lastRunAt = new Date().toISOString();
    await saveState(channelDir, state);
  }
  if (options.isCancelled?.()) stats.cancelled = true;
  return stats;
}
