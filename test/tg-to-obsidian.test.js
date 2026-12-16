import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { main as cliMain } from "../bin/tg-to-obsidian.js";
import { normalizeChannelName } from "../src/channel.js";
import { fetchChannelPosts, fetchWithRetry } from "../src/fetch.js";
import { parsePage } from "../src/parse.js";
import { postFileName, sanitizeTitle } from "../src/naming.js";
import { buildDayNote, buildPostNote } from "../src/render.js";
import { STR, STRINGS, getLanguage, setLanguage } from "../src/strings.js";
import { syncChannel } from "../src/sync.js";

const fixtures = new URL("./fixtures/", import.meta.url);
const readFixture = (name) => readFile(new URL(name, fixtures), "utf8");

class HeaderStub {
  constructor(values = {}) {
    this.values = new Map(Object.entries(values).map(([k, v]) => [k.toLowerCase(), String(v)]));
  }
  get(name) {
    return this.values.get(String(name).toLowerCase()) ?? null;
  }
}

function response({ status = 200, body = "", headers = {}, bytes } = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new HeaderStub(headers),
    async text() {
      return body;
    },
    async arrayBuffer() {
      const data = bytes ?? Buffer.from(body);
      return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    },
  };
}

function pageFetch(pages) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), userAgent: init.headers?.["User-Agent"] });
    const text = String(url);
    if (text.includes("example.invalid/photos/")) {
      return response({
        bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        headers: { "Content-Type": "image/png" },
      });
    }
    if (text.includes("before=104")) return response({ body: pages.page2 });
    if (text.includes("before=101")) return response({ body: pages.empty });
    if (text.includes("before=201")) return response({ body: pages.empty });
    return response({ body: pages.page1 ?? pages.day });
  };
  return { fetchImpl, calls };
}

const noSleep = async () => {};

async function withTempDir(fn) {
  const dir = await mkdtemp(join(tmpdir(), "tg-to-obsidian-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("1: rich post converts to expected Markdown", async () => {
  const posts = parsePage(await readFixture("page2.html"));
  const post = posts.find((item) => item.id === 102);
  assert.ok(post);
  assert.match(post.markdown, /\*\*Жирный\*\*/);
  assert.match(post.markdown, /\*курсив\*/);
  assert.match(post.markdown, /~~зачёркнутый~~/);
  assert.match(post.markdown, /`код`/);
  assert.match(post.markdown, /```\nпервая строка кода\nвторая строка кода\n```/);
  assert.match(post.markdown, /\[гид\]\(https:\/\/example\.invalid\/guide\)/);
  assert.match(post.markdown, /Новая строка с тегом #release/);
  assert.match(post.markdown, /⭐/);
  assert.deepEqual(post.hashtags, ["release"]);
  assert.equal(post.views, 1200);
});

test("2: photo post keeps both background image addresses", async () => {
  const posts = parsePage(await readFixture("page1.html"));
  const post = posts.find((item) => item.id === 104);
  assert.deepEqual(post.photos, [
    "https://example.invalid/photos/walk-one.jpg",
    "https://example.invalid/photos/walk-two.png",
  ]);
});

test("3: preview, forwarded and reply become expected blocks", async () => {
  const posts = parsePage(await readFixture("page2.html"));
  const post = posts.find((item) => item.id === 102);
  const note = buildPostNote(post, { channel: "testchannel", linksMode: "wiki", imageFiles: [] });
  assert.match(note, /> Forwarded from Invented Channel/);
  assert.match(note, /> \[!reply\]/);
  assert.match(note, /> Ответ автору/);
  assert.match(note, /> \[!link\] Заголовок статьи/);
  assert.match(note, /> Короткое описание статьи/);
  assert.match(note, /> https:\/\/example\.invalid\/article/);
});

test("4: video and file give post link and nothing else is downloaded", async () => {
  const posts = parsePage(await readFixture("page2.html"));
  const post = posts.find((item) => item.id === 103);
  assert.equal(post.hasVideo, true);
  assert.equal(post.hasDocument, true);
  const note = buildPostNote(post, { channel: "testchannel", linksMode: "wiki", imageFiles: [] });
  assert.match(note, new RegExp(`${STR.videoInTelegram}: https://t.me/testchannel/103`));
  assert.match(note, new RegExp(`${STR.fileInTelegram}: https://t.me/testchannel/103`));
  assert.equal(post.photos.length, 0);
});

test("5: pagination follows before until empty page, since and limit", async () => {
  const pages = {
    page1: await readFixture("page1.html"),
    page2: await readFixture("page2.html"),
    empty: await readFixture("empty.html"),
  };
  {
    const { fetchImpl, calls } = pageFetch(pages);
    const posts = await fetchChannelPosts("testchannel", { fetchImpl, sleep: noSleep, delayMs: 0 });
    assert.deepEqual(posts.map((post) => post.id), [101, 102, 103, 104, 105, 106]);
    assert.ok(calls.some((call) => call.url.includes("before=104")));
    assert.ok(calls.some((call) => call.url.includes("before=101")));
    assert.equal(calls[0].userAgent, "tg-to-obsidian/1.0.0");
  }
  {
    const { fetchImpl, calls } = pageFetch(pages);
    const posts = await fetchChannelPosts("testchannel", {
      fetchImpl,
      sleep: noSleep,
      delayMs: 0,
      since: "2026-01-03",
    });
    assert.deepEqual(posts.map((post) => post.id), [103, 104, 105, 106]);
    assert.ok(!calls.some((call) => call.url.includes("before=101")));
  }
  {
    const { fetchImpl, calls } = pageFetch(pages);
    const posts = await fetchChannelPosts("testchannel", {
      fetchImpl,
      sleep: noSleep,
      delayMs: 0,
      limit: 4,
    });
    assert.deepEqual(posts.map((post) => post.id), [103, 104, 105, 106]);
    assert.ok(calls.some((call) => call.url.includes("before=104")));
  }
});

test("6: file names sanitize forbidden characters, emoji, long and empty text", () => {
  const date = "2026-01-02T03:04:05Z";
  assert.equal(
    sanitizeTitle('A<B>C:D"E/F\\G|H?I*J'),
    "A B C D E F G H I J",
  );
  assert.equal(sanitizeTitle("⭐ ⭐ Стартуем в новом году"), "Стартуем в новом году");
  const longTitle = sanitizeTitle("Слово ".repeat(50));
  assert.ok(Array.from(longTitle).length <= 60);
  assert.equal(
    postFileName({ id: 1, date, markdown: "", photos: ["https://example.invalid/x.jpg"] }),
    "2026-01-02 0304 Photo.md",
  );
  assert.equal(
    postFileName({ id: 2, date, markdown: "   ", photos: [] }),
    "2026-01-02 0304 Post.md",
  );
  const longName = postFileName({ id: 3, date, markdown: "Длинное слово ".repeat(40), photos: [] });
  assert.ok(longName.length <= "2026-01-02 0304 ".length + 60 + ".md".length);
});

test("7: second sync creates and changes nothing", async () => {
  await withTempDir(async (dir) => {
    const pages = {
      page1: await readFixture("page1.html"),
      page2: await readFixture("page2.html"),
      empty: await readFixture("empty.html"),
    };
    const { fetchImpl } = pageFetch(pages);
    const options = {
      vault: dir,
      folder: "Telegram",
      fetchImpl,
      sleep: noSleep,
      delayMs: 0,
      limit: 2,
      images: false,
    };
    const first = await syncChannel("testchannel", options);
    assert.equal(first.saved, 2);

    const channelDir = join(dir, "Telegram", "testchannel");
    const snapshot = async () => {
      const result = {};
      for (const name of (await readdir(channelDir)).sort()) {
        const path = join(channelDir, name);
        const info = await stat(path);
        if (!info.isFile()) continue;
        result[name] = { content: await readFile(path, "utf8"), mtimeMs: (await stat(path)).mtimeMs };
      }
      return result;
    };
    const before = await snapshot();
    const second = await syncChannel("testchannel", options);
    assert.equal(second.saved, 0);
    assert.equal(second.skipped, 2);
    assert.deepEqual(await snapshot(), before);
  });
});

test("8: user edited note is not overwritten even after state loss", async () => {
  await withTempDir(async (dir) => {
    const pages = {
      page1: await readFixture("page1.html"),
      page2: await readFixture("page2.html"),
      empty: await readFixture("empty.html"),
    };
    const { fetchImpl } = pageFetch(pages);
    const options = {
      vault: dir,
      folder: "Telegram",
      fetchImpl,
      sleep: noSleep,
      delayMs: 0,
      limit: 1,
      images: false,
    };
    await syncChannel("testchannel", options);
    const channelDir = join(dir, "Telegram", "testchannel");
    const names = (await readdir(channelDir)).filter((name) => name.endsWith(".md"));
    assert.equal(names.length, 1);
    const notePath = join(channelDir, names[0]);
    await writeFile(notePath, `${await readFile(notePath, "utf8")}\nМоя правка.\n`, "utf8");
    await rm(join(channelDir, ".tg-state.json"));
    const edited = await readFile(notePath, "utf8");
    const second = await syncChannel("testchannel", options);
    assert.equal(second.saved, 0);
    assert.equal(await readFile(notePath, "utf8"), edited);
  });
});

test("9: day layout and md links give expected files", async () => {
  await withTempDir(async (dir) => {
    const pages = {
      page1: await readFixture("day.html"),
      page2: "",
      empty: await readFixture("empty.html"),
    };
    const { fetchImpl } = pageFetch(pages);
    const result = await syncChannel("testchannel", {
      vault: dir,
      folder: "Telegram",
      fetchImpl,
      sleep: noSleep,
      delayMs: 0,
      layout: "day",
      links: "md",
      images: true,
    });
    assert.equal(result.saved, 2);
    assert.equal(result.images, 1);
    const channelDir = join(dir, "Telegram", "testchannel");
    const dayNote = await readFile(join(channelDir, "2026-02-01.md"), "utf8");
    assert.match(dayNote, /## 07:05 · 201/);
    assert.match(dayNote, /## 21:40 · 202/);
    assert.ok(dayNote.includes("![](attachments/testchannel_201_1.png)"));
    const attachments = await readdir(join(channelDir, "attachments"));
    assert.deepEqual(attachments.sort(), ["testchannel_201_1.png"]);
  });
});

test("10: channel input forms normalize to one name", () => {
  for (const input of [
    "testchannel",
    "@testchannel",
    "t.me/testchannel",
    "https://t.me/testchannel",
    "https://t.me/s/testchannel",
  ]) {
    assert.equal(normalizeChannelName(input), "testchannel");
  }
});

test("11: retries on 429 and 5xx and respects Retry-After", async () => {
  const waits = [];
  const sleep = async (ms) => waits.push(ms);
  const sequence = [
    response({ status: 429, headers: { "Retry-After": "2" } }),
    response({ status: 503 }),
    response({ status: 200, body: "ok" }),
  ];
  let calls = 0;
  const fetchImpl = async () => sequence[(calls += 1) - 1];
  const result = await fetchWithRetry("https://t.me/s/testchannel", {
    fetchImpl,
    sleep,
    delayMs: 25,
  });
  assert.equal(result.status, 200);
  assert.equal(calls, 3);
  assert.equal(waits[0], 2000);
  assert.equal(waits[1], 50);
});

test("12: channel without web view gives message and code 1", async () => {
  const empty = await readFixture("empty.html");
  await assert.rejects(
    () =>
      fetchChannelPosts("testchannel", {
        fetchImpl: async () => response({ body: empty }),
        sleep: noSleep,
        delayMs: 0,
      }),
    (error) => error.code === "CHANNEL_UNAVAILABLE" && error.message === STR.channelUnavailable,
  );

  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  let printed = "";
  globalThis.fetch = async () => response({ body: empty });
  console.error = (...args) => {
    printed += `${args.join(" ")}\n`;
  };
  try {
    const code = await cliMain(["fetch", "testchannel", "--vault", "C:\\vault"]);
    assert.equal(code, 1);
    assert.match(printed, /Could not find a channel with web view/);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
});

test("13: frontmatter is simple valid YAML and tags have no spaces or hashes", async () => {
  const posts = parsePage(await readFixture("page2.html"));
  const post = posts.find((item) => item.id === 102);
  const note = buildPostNote(post, { channel: "testchannel", linksMode: "wiki", imageFiles: [] });
  const match = note.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(match, "frontmatter должен существовать");
  const frontmatter = match[1];
  assert.match(frontmatter, /^type: telegram-post$/m);
  assert.match(frontmatter, /^channel: testchannel$/m);
  assert.match(frontmatter, /^post: 102$/m);
  assert.match(frontmatter, /^source: https:\/\/t\.me\/testchannel\/102$/m);
  assert.match(frontmatter, /^date: 2026-01-02T10:15:00\.000Z$/m);
  assert.match(frontmatter, /^views: 1200$/m);
  const tagsBlock = frontmatter.split("tags:\n")[1];
  const tags = tagsBlock
    .split("\n")
    .map((line) => line.trim().replace(/^-\s*/, ""))
    .filter(Boolean);
  assert.deepEqual(tags, ["telegram", "telegram/testchannel", "release"]);
  for (const tag of tags) {
    assert.ok(!/\s/.test(tag));
    assert.ok(!tag.startsWith("#"));
  }
});

test("14: en and ru string sets have identical keys and no empty values", () => {
  assert.deepEqual(Object.keys(STRINGS.en).sort(), Object.keys(STRINGS.ru).sort());
  for (const lang of ["en", "ru"]) {
    for (const [key, value] of Object.entries(STRINGS[lang])) {
      assert.ok(String(value).trim(), `${lang}.${key} is empty`);
    }
  }
  try {
    setLanguage("ru");
    assert.equal(getLanguage(), "ru");
    assert.equal(STR.photoFallback, "Фото");
    const posts = parsePage("<div></div>");
    assert.equal(posts.length, 0);
  } finally {
    setLanguage("en");
  }
});
