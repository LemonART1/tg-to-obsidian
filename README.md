[Русская версия](README.ru.md)

# tg-to-obsidian

a console program: give it the name of an open Telegram channel and get tidy Markdown notes for Obsidian with all the text, links and pictures. It runs repeatedly and fetches only new posts. No account login is required: the program reads the public web version of a channel at `https://t.me/s/<channel name>`.

![Example note from an invented post](docs/screenshot.png)

## Interface language

The command line and the service captions inside notes default to English. The `--lang ru` flag selects Russian for a run, the `lang` field in the config sets the default language, and the flag wins over the config. Old configs without a `lang` field and old `state.json` files keep working as before. Post text itself is never translated, only the program framing around it.

## Installation

You need Node.js 20 or newer and PowerShell. From the cloned project folder:

```powershell
npm install -g .
tg-to-obsidian --help
```

Without a global install this also works:

```powershell
node bin/tg-to-obsidian.js --help
```

## Quick start

Three commands:

```powershell
tg-to-obsidian init
tg-to-obsidian fetch telegram --vault "D:\Obsidian\MyVault" --limit 50
tg-to-obsidian sync
```

For a first run the second command with an explicit channel and vault folder is enough. The `init` command creates `tg-to-obsidian.config.json` with example fields, after which you can edit that file and run `sync` with no arguments.

A channel is accepted in several forms and normalized to one name: `telegram`, `@telegram`, `https://t.me/telegram`, `https://t.me/s/telegram`.

## What you get

By default one note per post in `<vault>/<folder>/<channel>/`. Pictures live in `attachments/` next to the channel notes, rerun state in `.tg-state.json` in the same place.

```text
Telegram/
  telegram/
    2026-12-14 1830 First words of the post.md
    attachments/
      telegram_123_1.jpg
    .tg-state.json
```

One post can look like this, the text inside the example is invented:

````markdown
---
type: telegram-post
channel: example
post: 123
source: https://t.me/example/123
date: 2026-12-14T18:30:00Z
views: 12000
tags:
  - telegram
  - telegram/example
  - release
---

First paragraph with **bold** and a [website](https://example.com) link.

![[example_123_1.jpg]]

> [!link] Preview title
> Link description
> https://example.com/article
````

Post text becomes Markdown: bold `**`, italic `*`, strikethrough `~~`, underline stays `<u>`, code in backticks, code block in triple backticks, links `[text](url)`, `<br>` becomes a line break. Hashtags stay in the text as `#tag` and additionally go into frontmatter `tags` without the hash. Forwarded posts get a quote with a "Forwarded from ..." note, link previews become `[!link]` blocks, polls keep the question and option texts.

A rerun neither recreates nor duplicates already saved posts and never touches notes you edited by hand: saved post numbers live in `.tg-state.json`. An image that fails to download does not stop the run: the post is saved with a link to the original, and the error is counted in the summary. On Ctrl+C already written posts and state stay in place because state is written after every post.

## Options

Command line options beat the config.

| Option | What it does |
|---|---|
| `--vault <folder>` | Obsidian vault folder. Required without a config |
| `--folder <name>` | Subfolder inside the vault, `Telegram` by default |
| `--since <date>` | Posts from the date only, format `2026-01-01` |
| `--limit <number>` | Maximum number of freshest posts to collect |
| `--layout post\|day` | One note per post or one note per day `YYYY-MM-DD.md` with sections by time |
| `--links wiki\|md` | Image links as `![[file.jpg]]` or `![](attachments/file.jpg)` |
| `--no-images` | Do not download images, keep links to originals in notes |
| `--delay <ms>` | Pause between page and image requests. 1500 ms plus a random addition up to 500 ms by default |
| `--tz <zone>` | Time zone for file names and times in day layout, for example Europe/Kyiv. UTC without it |
| `--config <file>` | Explicit config path instead of searching the current folder and `%APPDATA%\tg-to-obsidian` |
| `--lang en\|ru` | Interface and service caption language, English by default |

Commands: `fetch <channel>` for one channel, `sync` for all config channels in sequence, `init` to create an example config, `--help` and `--version`. Exit codes: 0 for normal work, 1 when a channel is unavailable, photos partially failed, or a request errored after retries, 2 for invalid arguments. Errors are printed in the selected language without tracebacks.

## Config

`tg-to-obsidian.config.json` is searched first in the current folder, then in `%APPDATA%\tg-to-obsidian`. The example created by `init`:

```json
{
  "vault": "D:\\Obsidian\\MyVault",
  "folder": "Telegram",
  "delayMs": 1500,
  "layout": "post",
  "links": "wiki",
  "images": true,
  "lang": "en",
  "channels": [
    { "name": "telegram", "since": "2026-01-01", "limit": 500 }
  ]
}
```

Per channel `since` and `limit` fields can be set separately for every channel. For a single channel `fetch`, matching settings of that channel are taken from the config, and explicit command line options override them.

## Windows Task Scheduler

1. Run `tg-to-obsidian init` in the folder that will hold the config and fill in `vault` and `channels`.
2. Copy `tg-sync.bat.example` to `tg-sync.bat` in the same folder. When the bat runs outside the config folder, add a `cd /d "config folder"` line before `tg-to-obsidian sync`.
3. Open Task Scheduler, create a basic task, set the action "Start a program" to `tg-sync.bat`, and pick a schedule you like.
4. Run the bat file once by hand before putting it on the schedule.

## Politeness and limitations

- The default pause between requests is 1500 ms plus a random addition up to 500 ms, images download sequentially no faster than pages.
- On 429 and 5xx responses the program retries with a growing pause up to 4 attempts, honoring `Retry-After` on 429.
- The User-Agent header carries the program name and version, with no browser masquerading. No protection circumvention, account login or proxies, only the public web version.
- Only open channels with web view enabled work. When a channel is closed or web view is disabled, the program prints a clear message and exits with code 1.
- Videos, video messages, voice messages, files and stickers are not downloaded, the note keeps a link to the post. Polls keep only question and option texts.
- Channel service messages are skipped. The view counter is parsed from abbreviated forms such as `1.2K` and `3.3M`, so the frontmatter number is rounded.
- Closed chats and direct messages are not supported.

For a personal archive. Respect the authors, do not publish other people's materials as your own.

## Tests

Auto-tests work without network: HTML fixtures are invented, `fetch` is stubbed.

```powershell
npm test
```

## Structure

```text
bin/tg-to-obsidian.js  CLI entry point
src/parse.js           channel page parsing on cheerio
src/fetch.js           page requests with retries and pagination
src/render.js          note Markdown and frontmatter
src/naming.js          post and day file names
src/sync.js            saving posts, images and state
src/config.js          config search and creation
src/strings.js         all user-visible strings in English and Russian
test/                  node:test and HTML fixtures
```

## License

MIT, Copyright (c) 2026 LemonART1, see `LICENSE`. Dependencies and their licenses: `THIRD_PARTY.md`. The only direct HTML dependency is cheerio.
