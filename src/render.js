import { postUrl } from "./channel.js";
import { formatDateKey, postTitle } from "./naming.js";
import { STR } from "./strings.js";

function yamlScalar(value) {
  const text = String(value ?? "");
  if (/^[A-Za-z0-9_./:@%+\-]+$/.test(text) && !/^(true|false|null)$/i.test(text)) {
    return text;
  }
  return JSON.stringify(text);
}

function cleanTags(post, channel) {
  const raw = ["telegram", `telegram/${channel}`, ...(post.hashtags ?? [])];
  const seen = new Set();
  const tags = [];
  for (const item of raw) {
    const tag = String(item ?? "").replace(/\s+/g, "").replace(/^#+/, "").trim();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
  }
  return tags;
}

function quoteLines(title, lines) {
  const out = [`> [!${title}]`];
  for (const line of lines) {
    if (line === null || line === undefined || line === "") continue;
    for (const part of String(line).split("\n")) out.push(`> ${part}`);
  }
  return out.join("\n");
}

function mediaMarkers(post, channel) {
  const url = post.link ?? postUrl(channel, post.id);
  const lines = [];
  if (post.hasVideo) lines.push(`${STR.videoInTelegram}: ${url}`);
  if (post.hasRoundVideo) lines.push(`${STR.roundVideoInTelegram}: ${url}`);
  if (post.hasVoice) lines.push(`${STR.voiceInTelegram}: ${url}`);
  if (post.hasDocument) lines.push(`${STR.fileInTelegram}: ${url}`);
  if (post.hasSticker) lines.push(`${STR.stickerInTelegram}: ${url}`);
  return lines;
}

function imageLines(post, imageFiles, linksMode) {
  const lines = [];
  (post.photos ?? []).forEach((url, index) => {
    const file = imageFiles?.[index];
    if (file) {
      lines.push(linksMode === "md" ? `![](attachments/${file})` : `![[${file}]]`);
    } else {
      lines.push(`[${STR.photoLink}](${url})`);
    }
  });
  return lines;
}

function pollLines(post) {
  if (!post.poll) return [];
  const lines = [];
  if (post.poll.question) lines.push(`${STR.poll}: ${post.poll.question}`);
  for (const option of post.poll.options ?? []) lines.push(`- ${option}`);
  return lines;
}

function previewLines(post) {
  if (!post.preview) return [];
  const title = post.preview.title || post.preview.href || STR.linkFallback;
  const lines = [`> [!link] ${title}`];
  if (post.preview.description) lines.push(`> ${post.preview.description}`);
  if (post.preview.href) lines.push(`> ${post.preview.href}`);
  return [lines.join("\n")];
}

export function postBody(post, { channel, imageFiles = [], linksMode = "wiki" } = {}) {
  const blocks = [];

  if (post.forwardedFrom) {
    blocks.push(quoteLines("quote", [STR.forwardedFrom.replace("{name}", post.forwardedFrom)]));
  }

  if (post.reply) {
    const lines = [];
    if (post.reply.author) lines.push(post.reply.author);
    if (post.reply.text) lines.push(post.reply.text);
    if (post.reply.href) lines.push(post.reply.href);
    blocks.push(quoteLines("reply", [STR.replyToPost, ...lines]));
  }

  const text = String(post.markdown ?? post.text ?? "").trim();
  if (text) blocks.push(text);

  const media = mediaMarkers(post, channel);
  if (media.length) blocks.push(media.join("\n"));

  const images = imageLines(post, imageFiles, linksMode);
  if (images.length) blocks.push(images.join("\n\n"));

  const poll = pollLines(post);
  if (poll.length) blocks.push(poll.join("\n"));

  blocks.push(...previewLines(post));
  return blocks.filter(Boolean).join("\n\n");
}

export function buildPostNote(post, options = {}) {
  const channel = options.channel ?? post.channel ?? "channel";
  const source = post.link ?? postUrl(channel, post.id);
  const tags = cleanTags(post, channel);
  const frontmatter = [
    "---",
    "type: telegram-post",
    `channel: ${yamlScalar(channel)}`,
    `post: ${Number(post.id)}`,
    `source: ${yamlScalar(source)}`,
    `date: ${yamlScalar(post.date)}`,
  ];
  if (post.views !== null && post.views !== undefined) frontmatter.push(`views: ${Number(post.views)}`);
  frontmatter.push("tags:");
  for (const tag of tags) frontmatter.push(`  - ${yamlScalar(tag)}`);
  frontmatter.push("---");

  const body = postBody(post, options);
  return `${[...frontmatter, "", body, ""].join("\n")}`;
}

export function buildDaySection(post, options = {}) {
  const channel = options.channel ?? post.channel ?? "channel";
  const date = new Date(post.date);
  const timeZone = options.timeZone;
  let time = date.toISOString().slice(11, 16);
  if (timeZone) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
    time = parts;
  }
  const title = postTitle(post);
  const heading = `## ${time} · ${post.id} · ${title}`;
  const body = postBody(post, options);
  return `${heading}\n\n${body}`.trim();
}

export function buildDayNote(dayKey, posts, options = {}) {
  const channel = options.channel ?? "channel";
  const tags = [channel, `${channel}/${channel}`];
  const frontmatter = [
    "---",
    "type: telegram-day",
    `channel: ${yamlScalar(channel)}`,
    `date: ${yamlScalar(dayKey)}`,
    "tags:",
    ...tags.map((tag) => `  - ${yamlScalar(tag)}`),
    "---",
    "",
    `# ${dayKey}`,
    "",
  ];
  const sections = posts.map((post) =>
    buildDaySection(post, {
      ...options,
      imageFiles: options.imageFilesByPost?.[post.id] ?? options.imageFiles ?? [],
    }),
  );
  return `${frontmatter.join("\n")}${sections.join("\n\n")}\n`;
}

export { formatDateKey };
