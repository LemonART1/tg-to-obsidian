export const STR = {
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
};

export const HELP = `tg-to-obsidian 1.0.0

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

Примеры:
  tg-to-obsidian fetch telegram --vault "D:\\Obsidian\\MyVault" --limit 50
  tg-to-obsidian fetch @example_channel --vault "D:\\Obsidian\\MyVault" --since 2026-01-01
  tg-to-obsidian sync`;
