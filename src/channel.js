import { STR } from "./strings.js";

const CHANNEL_RE = /^[A-Za-z0-9_]{5,32}$/;

export class UsageError extends Error {}
export class ChannelUnavailableError extends Error {}

export function normalizeChannelName(input) {
  if (typeof input !== "string" || !input.trim()) {
    throw new UsageError(STR.invalidChannel);
  }
  let value = input.trim();
  value = value.replace(/^https?:\/\//i, "");
  value = value.replace(/^www\./i, "");
  if (/^t\.me\//i.test(value)) {
    value = value.replace(/^t\.me\//i, "");
    if (/^s\//i.test(value)) value = value.replace(/^s\//i, "");
  }
  value = value.replace(/^@/, "");
  value = value.split(/[/?#]/)[0];
  if (!CHANNEL_RE.test(value)) {
    throw new UsageError(STR.invalidChannel);
  }
  return value;
}

export function channelUrl(channel) {
  return `https://t.me/s/${channel}`;
}

export function postUrl(channel, id) {
  return `https://t.me/${channel}/${id}`;
}
