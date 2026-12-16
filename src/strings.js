export const STRINGS = {
  en: {
    channelUnavailable:
      "Could not find a channel with web view. Check the channel name and that the owner enabled web view at https://t.me/s/<name>.",
    invalidChannel: "Invalid channel name. Expected a name such as telegram, @telegram or a t.me link.",
    needChannel: "Give a channel: tg-to-obsidian fetch <channel> --vault <folder>",
    needVault: "No vault folder given. Add --vault <folder> or a vault field in the config.",
    needConfigForSync: "sync needs a config with vault and channels. Create one with tg-to-obsidian init.",
    configExists: "Config already exists: {path}",
    configCreated: "Config created: {path}",
    fetchingPage: "Channel page {channel}: posts on the page {count}",
    olderPage: "Requesting older posts: before={before}",
    savingPost: "Saving post {id}",
    downloadingImage: "Downloading image {file}",
    imageFailed: "Could not download image {url}: {error}",
    retrying: "Request failed ({status}), retry {attempt} of {max} in {ms} ms",
    cancelled: "Stopped by the user. Already saved posts stay in place.",
    summary: "Saved {saved} posts, {images} images, skipped {skipped}, errors {errors}.",
    invalidDate: "Invalid --since date. Expected format 2026-01-01.",
    invalidLimit: "--limit must be a positive integer.",
    invalidDelay: "--delay must be a non-negative integer number of milliseconds.",
    invalidLayout: "--layout must be post or day.",
    invalidLinks: "--links must be wiki or md.",
    unknownArg: "Unknown argument: {arg}",
    unknownCommand: "Unknown command: {cmd}. Run tg-to-obsidian --help.",
    videoInTelegram: "Video in Telegram",
    roundVideoInTelegram: "Video message in Telegram",
    voiceInTelegram: "Voice message in Telegram",
    fileInTelegram: "File in Telegram",
    stickerInTelegram: "Sticker in Telegram",
    forwardedFrom: "Forwarded from {name}",
    replyToPost: "Reply to post",
    poll: "Poll",
    photoFallback: "Photo",
    postFallback: "Post",
    flagValueNeeded: "Option {arg} needs a value.",
    noChannels: "The config has no channels list. Recreate the config or fill in channels.",
    channelNoName: "A channel without a name in the config, skipping it.",
    channelError: "Channel {channel} error: {error}",
    errorGeneric: "Error: {error}",
    networkWord: "network",
    photoLink: "Photo",
    linkFallback: "Link",
    httpCode: "code {code}",
    telegramCode: "Telegram returned code {status} for channel {channel}.",
    configRootInvalid: "root must be an object",
    configReadFailed: "Could not read the config {path}: {error}",
    invalidLang: "--lang takes en or ru.",
  },
  ru: {
    channelUnavailable:
      "Не удалось найти канал с веб-просмотром. Проверьте имя канала и что владелец открыл веб-просмотр на странице https://t.me/s/<имя>.",
    invalidChannel: "Некорректное имя канала. Ожидается имя вида telegram, @telegram или ссылка t.me.",
    needChannel: "Укажите канал: tg-to-obsidian fetch <канал> --vault <папка>",
    needVault: "Не указана папка хранилища. Добавьте --vault <папка> или поле vault в конфиг.",
    needConfigForSync: "Для sync нужен конфиг с vault и channels. Создайте его командой tg-to-obsidian init.",
    configExists: "Конфиг уже существует: {path}",
    configCreated: "Создан конфиг: {path}",
    fetchingPage: "Страница канала {channel}: постов на странице {count}",
    olderPage: "Запрашиваю более ранние посты: before={before}",
    savingPost: "Сохраняю пост {id}",
    downloadingImage: "Скачиваю картинку {file}",
    imageFailed: "Не удалось скачать картинку {url}: {error}",
    retrying: "Запрос не удался ({status}), повтор {attempt} из {max} через {ms} мс",
    cancelled: "Остановлено пользователем. Уже сохраненные посты остаются на месте.",
    summary: "Сохранено {saved} постов, {images} картинок, пропущено {skipped}, ошибок {errors}.",
    invalidDate: "Некорректная дата --since. Ожидается формат 2026-01-01.",
    invalidLimit: "--limit должен быть положительным целым числом.",
    invalidDelay: "--delay должен быть неотрицательным целым числом миллисекунд.",
    invalidLayout: "--layout должен быть post или day.",
    invalidLinks: "--links должен быть wiki или md.",
    unknownArg: "Неизвестный аргумент: {arg}",
    unknownCommand: "Неизвестная команда: {cmd}. Запустите tg-to-obsidian --help.",
    videoInTelegram: "Видео в Telegram",
    roundVideoInTelegram: "Кружок в Telegram",
    voiceInTelegram: "Голосовое сообщение в Telegram",
    fileInTelegram: "Файл в Telegram",
    stickerInTelegram: "Стикер в Telegram",
    forwardedFrom: "Переслано из {name}",
    replyToPost: "Ответ на пост",
    poll: "Опрос",
    photoFallback: "Фото",
    postFallback: "Пост",
    flagValueNeeded: "Для параметра {arg} нужно значение.",
    noChannels: "В конфиге нет списка channels. Создайте конфиг заново или заполните channels.",
    channelNoName: "В конфиге есть канал без имени, пропускаю.",
    channelError: "Ошибка канала {channel}: {error}",
    errorGeneric: "Ошибка: {error}",
    networkWord: "сеть",
    photoLink: "Фото",
    linkFallback: "Ссылка",
    httpCode: "код {code}",
    telegramCode: "Telegram вернул код {status} при запросе канала {channel}.",
    configRootInvalid: "корень должен быть объектом",
    configReadFailed: "Не удалось прочитать конфиг {path}: {error}",
    invalidLang: "--lang принимает en или ru.",
  },
};

let current = "en";
export const STR = { ...STRINGS[current] };

export function getLanguage() {
  return current;
}

export function setLanguage(lang) {
  if (!STRINGS[lang]) throw new Error(`unsupported language: ${lang}`);
  current = lang;
  for (const key of Object.keys(STR)) delete STR[key];
  Object.assign(STR, STRINGS[lang]);
  return current;
}

export const HELP_BY_LANG = {
  en: `tg-to-obsidian 1.0.0

Usage:
  tg-to-obsidian fetch <channel or link> --vault <vault folder> [options]
  tg-to-obsidian sync [--config <file>]
  tg-to-obsidian init [--config <file>]
  tg-to-obsidian --help
  tg-to-obsidian --version

Fetch options:
  --vault <folder>     Obsidian vault folder, required without a config
  --folder <name>      Subfolder inside the vault, Telegram by default
  --since <date>       Posts from the date only, format 2026-01-01
  --limit <number>     Maximum posts to collect
  --layout post|day    One note per post or per day
  --links wiki|md      Image links in Obsidian style or plain Markdown
  --no-images          Do not download images, keep links to originals
  --delay <ms>         Pause between requests, 1500 by default
  --tz <zone>          Time zone for file names and times, for example Europe/Kyiv
  --config <file>      Explicit config path
  --lang en|ru         Interface language, English by default

Examples:
  tg-to-obsidian fetch telegram --vault "D:\\Obsidian\\MyVault" --limit 50
  tg-to-obsidian fetch @example_channel --vault "D:\\Obsidian\\MyVault" --since 2026-01-01
  tg-to-obsidian sync`,
  ru: `tg-to-obsidian 1.0.0

Использование:
  tg-to-obsidian fetch <канал или ссылка> --vault <папка хранилища> [параметры]
  tg-to-obsidian sync [--config <файл>]
  tg-to-obsidian init [--config <файл>]
  tg-to-obsidian --help
  tg-to-obsidian --version

Команда fetch параметры:
  --vault <папка>      Папка хранилища Obsidian, обязательно без конфига
  --folder <имя>       Подпапка внутри хранилища, по умолчанию Telegram
  --since <дата>       Только посты от даты, формат 2026-01-01
  --limit <число>      Сколько постов собрать максимум
  --layout post|day    Одна заметка на пост или на день
  --links wiki|md      Ссылки на картинки в стиле Obsidian или обычный Markdown
  --no-images          Не скачивать картинки, оставить ссылки на оригиналы
  --delay <мс>         Пауза между запросами, по умолчанию 1500
  --tz <зона>          Часовой пояс для имени файла и времени, например Europe/Kyiv
  --config <файл>      Явный путь к конфигу
  --lang en|ru         Язык интерфейса, по умолчанию английский

Примеры:
  tg-to-obsidian fetch telegram --vault "D:\\Obsidian\\MyVault" --limit 50
  tg-to-obsidian fetch @example_channel --vault "D:\\Obsidian\\MyVault" --since 2026-01-01
  tg-to-obsidian sync`,
};

export function getHelp() {
  return HELP_BY_LANG[current] ?? HELP_BY_LANG.en;
}
