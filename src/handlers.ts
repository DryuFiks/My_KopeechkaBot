import { Bot, Context, InlineKeyboard } from "grammy";
import { getAllRateInfo, refreshRatesIfStale } from "./currency";
import { getLastTransactions, getSummaryForRange, deleteTransactionById } from "./db";
import { DEFAULT_SETTINGS, getUserSettings } from "./db/settings";
import { moneyFor } from "./displayCurrency";
import { CURRENCY_LIST } from "./currencies";
import { formatDateShort, formatRate, renderScreen, PARSE_MODE } from "./format";
import { formatSummary, formatTx } from "./txView";
import { logger } from "./logger";
import { confirmActionKeyboard, mainKeyboard } from "./keyboards";
import { zonedDayBoundaries, zonedMonthBoundaries } from "./timezone";
import { recordIdempotentGuardHit } from "./metrics";
import { safe, safeCallback } from "./middleware/safe";

const HELP_MESSAGE = `<b>Как записать операцию</b> — одной строкой:
<code>-150 rub еда обед</code>   (расход 150 RUB, категория "еда", заметка "обед")
<code>-20 gel транспорт</code>   (расход 20 GEL)
<code>+2000 gel фриланс</code>   (доход 2000 GEL)
<code>-12.50 usd подписка</code>
<code>-5000 kzt еда</code>       (расход 5000 тенге)
<code>-150 еда обед</code>       (без кода — в вашей основной валюте)

Знак: "-" — расход, "+" — доход.
Валюты: ${CURRENCY_LIST}.
Основная валюта выбирается в /settings: в ней показываются суммы, вводятся лимиты и цели,
и она подставляется, если валюта не указана.
Если сумму не удалось распознать или валюта неизвестна — операция не сохраняется.

<b>Команды</b>
/start — приветствие и краткая справка
/help — эта справка
/today — сводка за сегодня
/month — доходы, расходы и баланс за текущий месяц
/last — последние 10 операций
/undo — отменить последнюю операцию
/reconcile — сверка баланса с реальным остатком
/fee — комиссия за перевод, например /fee 3 gel tbc
/rate — используемые курсы валют и когда они обновлялись
/settings — основная валюта, часовой пояс, напоминания
/rank — ваш ранг, опыт и достижения
/feedback текст — написать разработчику (идея, ошибка, что неудобно)`;

const START_MESSAGE = `Привет! Я — бот для учёта доходов и расходов.\n\n${HELP_MESSAGE}`;

const WELCOME_NEW = `<b>Привет! Я Копеечка.</b>
Помогу увидеть, сколько можно спокойно тратить каждый день.

За 2 минуты в мини-приложении отметим доходы и обязательные расходы — и сразу появится сумма на сегодня.
Записывать траты можно и прямо здесь, одной строкой: <code>-150 еда обед</code>. Все команды — /help.
Свою валюту (лари, тенге, лиры, рубли, доллары) можно выбрать кнопкой ниже.`;

export function registerHandlers(bot: Bot): void {
  const showMainMenu = async (ctx: Context): Promise<void> => {
    // Remove a persistent ReplyKeyboard left over from an older bot version.
    await ctx.reply("Открываю меню…", { reply_markup: { remove_keyboard: true } });
    await ctx.reply(START_MESSAGE, {
      parse_mode: PARSE_MODE,
      reply_markup: mainKeyboard,
    });
  };

  bot.command(
    "start",
    safe("/start", async (ctx) => {
      // MKB-062: someone who hasn't set up the plan yet goes straight to the 2-minute onboarding in the
      // mini app; the chat commands stay available right below.
      const url = process.env.WEBAPP_URL;
      const uid = ctx.from?.id;
      if (uid && url && url.startsWith("https://") && (await getUserSettings(uid)).onboardedAt === null) {
        await ctx.reply(WELCOME_NEW, {
          parse_mode: PARSE_MODE,
          reply_markup: new InlineKeyboard()
            .webApp("🚀 Начать в Копеечке", url)
            .row()
            .text("💱 Выбрать валюту", "action:settings")
            .row()
            .text("Меню бота", "menu:main"),
        });
        return;
      }
      await showMainMenu(ctx);
    }),
  );

  bot.command(
    "menu",
    safe("/menu", async (ctx) => {
      await showMainMenu(ctx);
    }),
  );

  bot.command(
    "help",
    safe("/help", async (ctx) => {
      await ctx.reply(HELP_MESSAGE, { parse_mode: PARSE_MODE, reply_markup: mainKeyboard });
    }),
  );

  bot.command(
    "rate",
    safe("/rate", async (ctx) => {
      await refreshRatesIfStale();
      const uid = ctx.from?.id;
      const settings = uid ? await getUserSettings(uid) : null;
      const factor = settings?.exchangeFactor ?? 1;
      const timeZone = settings?.timezone ?? DEFAULT_SETTINGS.timezone;
      const rates = getAllRateInfo();
      const lines = rates.map((r) => {
        if (r.rateToGel === null) {
          return `${r.currency} → курс недоступен`;
        }
        const staleTag = r.isFallback ? " ⚠️ устаревший (API недоступен)" : "";
        const updated = r.updatedAt ? ` (обновлено ${formatDateShort(r.updatedAt, timeZone)})` : "";
        const exchanger =
          r.currency !== "GEL" && factor !== 1
            ? `\n   обменник (×${factor}): ${formatRate(r.currency, r.rateToGel * factor)}`
            : "";
        return `${formatRate(r.currency, r.rateToGel)}${updated}${staleTag}${exchanger}`;
      });
      await ctx.reply(`Текущие курсы (источник: NBG — Национальный банк Грузии):\n${lines.join("\n")}`, {
        reply_markup: mainKeyboard,
      });
    }),
  );

  bot.command(
    "today",
    safe("/today", async (ctx) => {
      const userId = ctx.from?.id;
      if (!userId) return;

      const settings = await getUserSettings(userId);
      const { from, to } = zonedDayBoundaries(new Date(), settings.timezone);

      const summary = await getSummaryForRange(userId, from, to);
      await ctx.reply(
        formatSummary("Итоги за сегодня", from, to, summary, moneyFor(settings), settings.timezone),
        {
          parse_mode: PARSE_MODE,
          reply_markup: mainKeyboard,
        },
      );
    }),
  );

  bot.command(
    "month",
    safe("/month", async (ctx) => {
      const userId = ctx.from?.id;
      if (!userId) return;

      const settings = await getUserSettings(userId);
      const { from, to } = zonedMonthBoundaries(new Date(), settings.timezone);

      const summary = await getSummaryForRange(userId, from, to);
      await ctx.reply(
        formatSummary("Итоги за месяц", from, to, summary, moneyFor(settings), settings.timezone),
        {
          parse_mode: PARSE_MODE,
          reply_markup: mainKeyboard,
        },
      );
    }),
  );

  bot.command(
    "last",
    safe("/last", async (ctx) => {
      const userId = ctx.from?.id;
      if (!userId) return;

      const [txs, settings] = await Promise.all([getLastTransactions(userId, 10), getUserSettings(userId)]);
      const money = moneyFor(settings);
      const text = renderScreen({
        title: "Последние операции",
        lines: txs.map((tx) => formatTx(tx, money, settings.timezone)),
        emptyText: "Операций пока нет. Отправьте первую, например: -20 gel транспорт",
      });
      await ctx.reply(text, { parse_mode: PARSE_MODE, reply_markup: mainKeyboard });
    }),
  );

  bot.command(
    "undo",
    safe("/undo", async (ctx) => {
      const userId = ctx.from?.id;
      if (!userId) return;

      const [last] = await getLastTransactions(userId, 1);
      if (!last) {
        await ctx.reply("Нечего отменять — операций нет.", { reply_markup: mainKeyboard });
        return;
      }
      const settings = await getUserSettings(userId);
      const line = formatTx(last, moneyFor(settings), settings.timezone);
      await ctx.reply(`Отменить последнюю операцию?\n${line}`, {
        parse_mode: PARSE_MODE,
        reply_markup: confirmActionKeyboard(`undocmd:${last.id}:yes`, `undocmd:${last.id}:no`),
      });
    }),
  );

  bot.callbackQuery(
    /^undocmd:(\d+):(yes|no)$/,
    safeCallback("undo confirm", async (ctx) => {
      const userId = ctx.from?.id;
      if (!userId) {
        await ctx.answerCallbackQuery();
        return;
      }
      if (ctx.match[2] === "no") {
        await ctx.answerCallbackQuery({ text: "Отменено" });
        await ctx.editMessageText("Действие отменено.", { reply_markup: mainKeyboard }).catch(() => {});
        return;
      }
      const deleted = await deleteTransactionById(userId, Number(ctx.match[1]));
      if (!deleted) {
        recordIdempotentGuardHit();
        await ctx.answerCallbackQuery({ text: "Уже отменено", show_alert: true });
        await ctx
          .editMessageText("Нечего отменять — уже отменено.", { reply_markup: mainKeyboard })
          .catch(() => {});
        return;
      }
      await ctx.answerCallbackQuery({ text: "Отменено" });
      const settings = await getUserSettings(userId);
      await ctx
        .editMessageText(`Отменено: ${formatTx(deleted, moneyFor(settings), settings.timezone)}`, {
          parse_mode: PARSE_MODE,
          reply_markup: mainKeyboard,
        })
        .catch(() => {});
    }),
  );

  bot.catch((err) => {
    logger.error(`Unhandled bot error: ${err.message}`);
  });
}
