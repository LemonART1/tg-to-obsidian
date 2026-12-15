import * as cheerio from "cheerio";

function cleanText(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

function plainText(node, $) {
  const $node = $(node);
  if (node.type === "text") return node.data.replace(/\u00a0/g, " ");
  if (node.name === "br") return "\n";
  return $node
    .contents()
    .toArray()
    .map((child) => plainText(child, $))
    .join("");
}

function isHashtagHref(href, innerText) {
  if (!href) return false;
  try {
    const url = new URL(href, "https://t.me/");
    const q = url.searchParams.get("q") ?? "";
    if (q.startsWith("#")) return true;
  } catch {
    // href может быть не полным адресом, тогда смотрим только текст ссылки.
  }
  return innerText.trim().startsWith("#");
}

function renderNode(node, $) {
  if (node.type === "text") {
    return node.data.replace(/\u00a0/g, " ");
  }
  if (!node.name) return "";
  const tag = node.name.toLowerCase();
  const $node = $(node);
  const className = $node.attr("class") ?? "";

  if (tag === "br") return "\n";
  if (tag === "tg-emoji" || (tag === "i" && className.split(/\s+/).includes("emoji"))) {
    return $node.text().replace(/\u00a0/g, " ");
  }
  if (tag === "pre") {
    const code = plainText(node, $).replace(/[ \t]+\n/g, "\n").trim();
    return `\n\n\`\`\`\n${code}\n\`\`\`\n\n`;
  }

  const inner = $node
    .contents()
    .toArray()
    .map((child) => renderNode(child, $))
    .join("");

  if (tag === "b" || tag === "strong") return inner.trim() ? `**${inner}**` : inner;
  if (tag === "i" || tag === "em") return inner.trim() ? `*${inner}*` : inner;
  if (tag === "u") return inner.trim() ? `<u>${inner}</u>` : inner;
  if (tag === "s" || tag === "strike" || tag === "del") {
    return inner.trim() ? `~~${inner}~~` : inner;
  }
  if (tag === "code") return inner.trim() ? `\`${inner}\`` : inner;
  if (tag === "a") {
    const href = $node.attr("href") ?? "";
    const text = inner.trim();
    if (!href || isHashtagHref(href, text)) return inner;
    const url = href.includes(" ") ? href.replace(/\s+/g, "%20") : href;
    return `[${text || url}](${url})`;
  }
  return inner;
}

export function elementToMarkdown($, $el) {
  const raw = $el
    .contents()
    .toArray()
    .map((child) => renderNode(child, $))
    .join("");
  return raw
    .replace(/[\u00a0]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractHashtags($, $post, markdown = "") {
  const tags = [];
  $post.find("a[href]").each((_index, link) => {
    const href = $(link).attr("href") ?? "";
    try {
      const url = new URL(href, "https://t.me/");
      const q = url.searchParams.get("q") ?? "";
      if (q.startsWith("#")) tags.push(q.slice(1));
    } catch {
      // Не адрес, пропускаем.
    }
  });
  for (const match of markdown.matchAll(/#([\p{L}\p{N}_]+)/gu)) {
    tags.push(match[1]);
  }
  const seen = new Set();
  return tags.filter((tag) => {
    const clean = tag.replace(/\s+/g, "").replace(/^#+/, "");
    if (!clean || seen.has(clean)) return false;
    seen.add(clean);
    return true;
  });
}

export function parseViews(raw) {
  if (!raw) return null;
  const compact = String(raw).replace(/[\s\u00a0\u202f]/g, "");
  const match = compact.match(/^([\d]+(?:[.,][\d]+)?)([KMB]|тыс\.?|млн\.?)?$/i);
  if (!match) return null;
  let value = Number(match[1].replace(",", "."));
  const suffix = (match[2] ?? "").toLowerCase();
  if (suffix === "k" || suffix.startsWith("тыс")) value *= 1000;
  if (suffix === "m" || suffix.startsWith("млн")) value *= 1000000;
  if (suffix === "b") value *= 1000000000;
  return Math.round(value);
}

function backgroundImageUrl(style) {
  if (!style) return null;
  const match = style.match(/background-image\s*:\s*url\(['"]?([^'")]+)['"]?\)/i);
  return match ? match[1].replace(/&amp;/g, "&") : null;
}

function parseForwarded($post) {
  const $el = $post.find(".tgme_widget_message_forwarded_from").first();
  if (!$el.length) return null;
  const name = cleanText($el.text())
    .replace(/^(Forwarded from|Переслано из|Переслано от|Forwarded)\s*:?\s*/i, "")
    .trim();
  return name || null;
}

function parseReply($post) {
  const $el = $post.find(".tgme_widget_message_reply").first();
  if (!$el.length) return null;
  const author = cleanText($el.find(".tgme_widget_message_reply_author").first().text());
  const text = cleanText($el.find(".tgme_widget_message_reply_text").first().text());
  const href = $el.is("a") ? $el.attr("href") : $el.find("a").first().attr("href");
  if (!author && !text && !href) return null;
  return { author: author || null, text: text || null, href: href || null };
}

function parsePreview($post) {
  const $el = $post.find("a.tgme_widget_message_link_preview").first();
  if (!$el.length) return null;
  const title = cleanText(
    $el.find(".link_preview_title, .tgme_widget_message_link_preview_title").first().text(),
  );
  const description = cleanText(
    $el
      .find(".link_preview_description, .tgme_widget_message_link_preview_description")
      .first()
      .text(),
  );
  const site = cleanText($el.find(".link_preview_site_name").first().text());
  const href = $el.attr("href") ?? "";
  if (!title && !description && !href) return null;
  return { title: title || null, description: description || null, site: site || null, href };
}

function parsePoll($, $post) {
  const $el = $post.find(".tgme_widget_message_poll").first();
  if (!$el.length) return null;
  const question = cleanText(
    $el.find(".tgme_widget_message_poll_question, [class*='poll_question']").first().text(),
  );
  const options = $el
    .find(".tgme_widget_message_poll_option")
    .toArray()
    .map((option) => cleanText($(option).text()))
    .filter(Boolean);
  if (!question && !options.length) return null;
  return { question: question || null, options };
}

export function parsePage(html) {
  const $ = cheerio.load(html ?? "");
  const posts = [];

  $(".tgme_widget_message").each((_index, element) => {
    const $post = $(element);
    const dataPost = $post.attr("data-post") ?? "";
    const slash = dataPost.lastIndexOf("/");
    const id = Number(dataPost.slice(slash + 1));
    if (!Number.isFinite(id)) return;

    const $text = $post.find(".tgme_widget_message_text").first();
    const markdown = $text.length ? elementToMarkdown($, $text) : "";
    const $time = $post.find("time[datetime]").first();
    const dateText = $time.attr("datetime") ?? null;
    const date = dateText ? new Date(dateText) : null;
    const $dateLink = $post.find("a.tgme_widget_message_date").first();
    const fallbackChannel = slash > 0 ? dataPost.slice(0, slash) : "";
    const link =
      $dateLink.attr("href") ??
      (fallbackChannel ? `https://t.me/${fallbackChannel}/${id}` : null);

    const photos = $post
      .find("a.tgme_widget_message_photo_wrap")
      .toArray()
      .map((photo) => backgroundImageUrl($(photo).attr("style")))
      .filter(Boolean);

    const serviceText = cleanText($post.find(".tgme_widget_message_service_text").first().text());
    const service = Boolean(serviceText) || /канал создан|channel was created|группа создана/i.test(markdown);

    posts.push({
      id,
      channel: fallbackChannel || null,
      date: date && !Number.isNaN(date.getTime()) ? date.toISOString() : dateText,
      views: parseViews($post.find(".tgme_widget_message_views").first().text()),
      link,
      markdown,
      text: markdown,
      hashtags: extractHashtags($, $post, markdown),
      photos,
      hasVideo: $post.find(".tgme_widget_message_video_player, video").length > 0,
      hasRoundVideo: $post.find(".tgme_widget_message_roundvideo").length > 0,
      hasVoice: $post.find(".tgme_widget_message_voice, .tgme_widget_message_audio").length > 0,
      hasDocument: $post.find(".tgme_widget_message_document").length > 0,
      hasSticker: $post.find(".tgme_widget_message_sticker").length > 0,
      preview: parsePreview($post),
      forwardedFrom: parseForwarded($post),
      reply: parseReply($post),
      poll: parsePoll($, $post),
      service,
      serviceText: serviceText || null,
    });
  });

  return posts;
}

export const parsePosts = parsePage;
