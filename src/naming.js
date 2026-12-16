import { STR } from "./strings.js";

const FORMATTER_CACHE = new Map();

function formatter(timeZone) {
  const key = timeZone || "UTC";
  if (!FORMATTER_CACHE.has(key)) {
    FORMATTER_CACHE.set(
      key,
      new Intl.DateTimeFormat("en-CA", {
        timeZone: key,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    );
  }
  return FORMATTER_CACHE.get(key);
}

export function dateParts(dateInput, timeZone) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = formatter(timeZone).formatToParts(date);
  const byType = {};
  for (const part of parts) byType[part.type] = part.value;
  return {
    year: byType.year,
    month: byType.month,
    day: byType.day,
    hour: byType.hour === "24" ? "00" : byType.hour,
    minute: byType.minute,
  };
}

export function formatDateKey(dateInput, timeZone) {
  const p = dateParts(dateInput, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

function stripMarkdown(markdown) {
  return String(markdown ?? "")
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```/g, " "))
    .replace(/<u>|<\/u>/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~>#]/g, " ");
}

export function sanitizeTitle(text, maxLength = 60) {
  let value = stripMarkdown(text);
  value = value
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, " ")
    .replace(/[<>:"/\\|?*]/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(value).slice(0, maxLength);
  return chars.join("").trim().replace(/[\s.]+$/g, "");
}

export function postTitle(post) {
  const title = sanitizeTitle(post?.markdown ?? post?.text ?? "");
  if (title) return title;
  if (post?.photos?.length) return STR.photoFallback;
  return STR.postFallback;
}

export function postFileName(post, timeZone) {
  const p = dateParts(post.date, timeZone);
  const date = `${p.year}-${p.month}-${p.day}`;
  const time = `${p.hour}${p.minute}`;
  return `${date} ${time} ${postTitle(post)}.md`;
}

export function dayFileName(dateInput, timeZone) {
  return `${formatDateKey(dateInput, timeZone)}.md`;
}
