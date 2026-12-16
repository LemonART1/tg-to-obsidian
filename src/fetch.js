import { channelUrl } from "./channel.js";
import { parsePage } from "./parse.js";
import { STR } from "./strings.js";

export const USER_AGENT = "tg-to-obsidian/1.0.0";

export function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelayMs(response, attempt, baseDelayMs) {
  const retryAfter = response?.headers?.get?.("Retry-After") ?? response?.headers?.get?.("retry-after");
  if (retryAfter !== null && retryAfter !== undefined && String(retryAfter).trim() !== "") {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds * 1000));
    const dateMs = Date.parse(retryAfter);
    if (!Number.isNaN(dateMs)) return Math.max(0, dateMs - Date.now());
  }
  return baseDelayMs * 2 ** Math.max(0, attempt - 1);
}

export async function fetchWithRetry(url, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const sleep = options.sleep ?? defaultSleep;
  const maxAttempts = options.maxAttempts ?? 4;
  const baseDelayMs = options.delayMs ?? 1500;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        headers: { "User-Agent": options.userAgent ?? USER_AGENT },
      });
      const status = response?.status ?? (response?.ok ? 200 : 500);
      const retryable = status === 429 || (status >= 500 && status <= 599);
      if (!retryable || attempt === maxAttempts) return response;
      const waitMs = retryDelayMs(response, attempt, baseDelayMs);
      options.onRetry?.({ status, attempt, maxAttempts, waitMs, url });
      if (waitMs > 0) await sleep(waitMs);
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts) throw error;
      const waitMs = baseDelayMs * 2 ** Math.max(0, attempt - 1);
      options.onRetry?.({ status: 0, attempt, maxAttempts, waitMs, url });
      if (waitMs > 0) await sleep(waitMs);
    }
  }
  if (lastError) throw lastError;
  return undefined;
}

export async function fetchChannelPosts(channel, options = {}) {
  const sleep = options.sleep ?? defaultSleep;
  const delayMs = options.delayMs ?? 1500;
  const limit = options.limit ?? Number.POSITIVE_INFINITY;
  const since = options.since ? new Date(options.since) : null;
  const collected = new Map();
  let before = null;
  let firstPage = true;
  let pages = 0;

  while (collected.size < limit) {
    if (options.isCancelled?.()) break;
    const url = before === null ? channelUrl(channel) : `${channelUrl(channel)}?before=${before}`;
    const response = await fetchWithRetry(url, {
      fetchImpl: options.fetchImpl,
      sleep,
      delayMs: options.retryDelayMs ?? Math.min(delayMs, 500),
      maxAttempts: options.maxAttempts ?? 4,
      onRetry: options.onRetry,
    });
    if (!response || response.status === 404) {
      if (firstPage) {
        const error = new Error(STR.channelUnavailable);
        error.code = "CHANNEL_UNAVAILABLE";
        throw error;
      }
      break;
    }
    if (response.status < 200 || response.status >= 300) {
      if (firstPage && response.status === 403) {
        const error = new Error(STR.channelUnavailable);
        error.code = "CHANNEL_UNAVAILABLE";
        throw error;
      }
      throw new Error(STR.telegramCode.replace("{status}", String(response.status)).replace("{channel}", channel));
    }

    const html = await response.text();
    const posts = parsePage(html);
    pages += 1;
    options.onPage?.({ page: pages, count: posts.length, before });
    if (!posts.length) {
      if (firstPage) {
        const error = new Error(STR.channelUnavailable);
        error.code = "CHANNEL_UNAVAILABLE";
        throw error;
      }
      break;
    }
    firstPage = false;

    let smallestId = Number.POSITIVE_INFINITY;
    let reachedSince = false;
    const newestFirst = [...posts].sort((a, b) => b.id - a.id);
    const remaining = Number.isFinite(limit)
      ? Math.max(0, limit - collected.size)
      : Number.POSITIVE_INFINITY;
    let taken = 0;
    for (const post of newestFirst) {
      smallestId = Math.min(smallestId, post.id);
      const postTime = post.date ? new Date(post.date) : null;
      if (since && postTime && postTime < since) {
        reachedSince = true;
        continue;
      }
      if (taken >= remaining) continue;
      if (!collected.has(post.id)) {
        collected.set(post.id, post);
        taken += 1;
      }
    }

    if (reachedSince || collected.size >= limit) break;
    if (!Number.isFinite(smallestId) || smallestId === before) break;
    before = smallestId;
    options.onOlder?.({ before });
    if (options.isCancelled?.()) break;
    await sleep(delayMs + Math.floor(Math.random() * 501));
  }

  const sorted = [...collected.values()].sort((a, b) => a.id - b.id);
  return Number.isFinite(limit) ? sorted.slice(-limit) : sorted;
}

export async function fetchText(url, options = {}) {
  const response = await fetchWithRetry(url, options);
  return response;
}
