import { Bot, InlineKeyboard } from "grammy";
import { getUserSettings, resetUserSettings, updateUserSettings, UserSettings } from "../db/settings";
import { mainKeyboard } from "../keyboards";
import { editOrReply } from "../editOrReply";
import { renderScreen, PARSE_MODE } from "../format";
import { isValidTimeZone } from "../timezone";
import {
  CURRENCY_PATTERN,
  SUPPORTED_CURRENCIES,
  SupportedCurrency,
  isValidExchangeFactor,
} from "../currencies";
import { safe, safeCallback } from "../middleware/safe";

const CURRENCY_COMMAND = new RegExp(`^/settings\\s+currency\\s+(${CURRENCY_PATTERN})\\s*$`, "i");

function settingsKeyboard(current: SupportedCurrency): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  SUPPORTED_CURRENCIES.forEach((currency, index) => {
    if (index === 3) keyboard.row();
    keyboard.text(currency === current ? `• ${currency}` : currency, `settings:currency:${currency}`);
  });
  return keyboard
    .row()
    .text("🔔 Напоминания о платежах: переключить", "settings:notify:toggle")
    .row()
    .text("🌙 Вечернее напоминание: переключить", "settings:evening:toggle")
    .row()
    .text("📊 Итоги недели: переключить", "settings:digest:toggle")
    .row()
    .text("⚖️ Напоминание о сверке: переключить", "settings:reconcile:toggle")
    .row()
    .text("↩️ Сбросить настройки", "settings:reset")
    .row()
    .text("⬅️ Главное меню", "menu:main");
}

function settingsText(settings: UserSettings): string {
  return renderScreen({
    title: "Настройки",
    lines: [
      `Основная валюта: ${settings.displayCurrency} (в ней суммы, лимиты и цели)`,
      `Часовой пояс: ${settings.timezone}`,
      `Коэффициент обменника: ×${settings.exchangeFactor} (1 = официальный курс)`,
      `Напоминания о платежах: ${settings.notifyPayments ? "включены" : "выключены"}`,
      `Вечернее напоминание «записать траты?»: ${settings.remindEvening ? `включено, в ${settings.remindHour}:00` : "выключено"}`,
      `Итоги недели по воскресеньям в 19:00: ${settings.weeklyDigest ? "включены" : "выключены"}`,
      `Напоминание о сверке баланса в начале месяца: ${settings.remindReconcile ? "включено" : "выключено"}`,
      "",
      "Команды:",
      `/settings currency ${CURRENCY_PATTERN}`,
      "/settings timezone &lt;IANA-зона&gt;, например Europe/Moscow",
      "/settings factor 0.9 — коэффициент обменника, от 0.5 до 1",
      "/settings notify on|off",
      "/settings evening on|off — вечернее напоминание (время — в мини-приложении)",
      "/settings digest on|off — итоги недели",
      "/settings reconcile on|off — напоминание о сверке баланса",
      "/settings reset — вернуть настройки по умолчанию",
    ],
  });
}

export function registerSettingsHandlers(bot: Bot): void {
  bot.command(
    "settings",
    safe("settings", async (ctx) => {
      const uid = ctx.from?.id;
      if (!uid) return;
      const text = ctx.message?.text ?? "";

      const currencyMatch = CURRENCY_COMMAND.exec(text);
      if (currencyMatch) {
        const displayCurrency = currencyMatch[1].toUpperCase() as SupportedCurrency;
        const settings = await updateUserSettings(uid, { displayCurrency });
        await ctx.reply(settingsText(settings), {
          parse_mode: PARSE_MODE,
          reply_markup: settingsKeyboard(settings.displayCurrency),
        });
        return;
      }

      const factorMatch = /^\/settings\s+factor\s+(\d+(?:[.,]\d{1,3})?)\s*$/i.exec(text);
      if (factorMatch) {
        const exchangeFactor = Number(factorMatch[1].replace(",", "."));
        if (!isValidExchangeFactor(exchangeFactor)) {
          await ctx.reply("Коэффициент должен быть от 0.5 до 1 (1 — официальный курс).", {
            reply_markup: mainKeyboard,
          });
          return;
        }
        const settings = await updateUserSettings(uid, { exchangeFactor });
        await ctx.reply(settingsText(settings), {
          parse_mode: PARSE_MODE,
          reply_markup: settingsKeyboard(settings.displayCurrency),
        });
        return;
      }

      const timezoneMatch = /^\/settings\s+timezone\s+(\S+)\s*$/i.exec(text);
      if (timezoneMatch) {
        const timezone = timezoneMatch[1];
        if (!isValidTimeZone(timezone)) {
          await ctx.reply(
            `Неизвестный часовой пояс «${timezone}». Используйте IANA-название, например Europe/Moscow, Asia/Tbilisi, UTC.`,
            { reply_markup: mainKeyboard },
          );
          return;
        }
        const settings = await updateUserSettings(uid, { timezone });
        await ctx.reply(settingsText(settings), {
          parse_mode: PARSE_MODE,
          reply_markup: settingsKeyboard(settings.displayCurrency),
        });
        return;
      }

      const notifyMatch = /^\/settings\s+(notify|evening|digest|reconcile)\s+(on|off)\s*$/i.exec(text);
      if (notifyMatch) {
        const on = notifyMatch[2].toLowerCase() === "on";
        const field = {
          notify: "notifyPayments",
          evening: "remindEvening",
          digest: "weeklyDigest",
          reconcile: "remindReconcile",
        } as const;
        const key = field[notifyMatch[1].toLowerCase() as keyof typeof field];
        const settings = await updateUserSettings(uid, { [key]: on });
        await ctx.reply(settingsText(settings), {
          parse_mode: PARSE_MODE,
          reply_markup: settingsKeyboard(settings.displayCurrency),
        });
        return;
      }

      if (/^\/settings\s+reset\s*$/i.test(text)) {
        await resetUserSettings(uid);
        const settings = await getUserSettings(uid);
        await ctx.reply(`Настройки сброшены на значения по умолчанию.\n\n${settingsText(settings)}`, {
          parse_mode: PARSE_MODE,
          reply_markup: settingsKeyboard(settings.displayCurrency),
        });
        return;
      }

      const settings = await getUserSettings(uid);
      await ctx.reply(settingsText(settings), {
        parse_mode: PARSE_MODE,
        reply_markup: settingsKeyboard(settings.displayCurrency),
      });
    }),
  );

  bot.callbackQuery(
    "action:settings",
    safeCallback("action:settings", async (ctx) => {
      const settings = await getUserSettings(ctx.from.id);
      await editOrReply(ctx, settingsText(settings), {
        reply_markup: settingsKeyboard(settings.displayCurrency),
        parse_mode: PARSE_MODE,
      });
    }),
  );

  bot.callbackQuery(
    new RegExp(`^settings:currency:(${CURRENCY_PATTERN})$`),
    safeCallback("settings:currency", async (ctx) => {
      const settings = await updateUserSettings(ctx.from.id, {
        displayCurrency: ctx.match[1] as SupportedCurrency,
      });
      await editOrReply(ctx, settingsText(settings), {
        reply_markup: settingsKeyboard(settings.displayCurrency),
        parse_mode: PARSE_MODE,
      });
    }),
  );

  bot.callbackQuery(
    "settings:notify:toggle",
    safeCallback("settings:notify", async (ctx) => {
      const current = await getUserSettings(ctx.from.id);
      const settings = await updateUserSettings(ctx.from.id, { notifyPayments: !current.notifyPayments });
      await editOrReply(ctx, settingsText(settings), {
        reply_markup: settingsKeyboard(settings.displayCurrency),
        parse_mode: PARSE_MODE,
      });
    }),
  );

  bot.callbackQuery(
    "settings:evening:toggle",
    safeCallback("settings:evening", async (ctx) => {
      const current = await getUserSettings(ctx.from.id);
      const settings = await updateUserSettings(ctx.from.id, { remindEvening: !current.remindEvening });
      await editOrReply(ctx, settingsText(settings), {
        reply_markup: settingsKeyboard(settings.displayCurrency),
        parse_mode: PARSE_MODE,
      });
    }),
  );

  bot.callbackQuery(
    "settings:digest:toggle",
    safeCallback("settings:digest", async (ctx) => {
      const current = await getUserSettings(ctx.from.id);
      const settings = await updateUserSettings(ctx.from.id, { weeklyDigest: !current.weeklyDigest });
      await editOrReply(ctx, settingsText(settings), {
        reply_markup: settingsKeyboard(settings.displayCurrency),
        parse_mode: PARSE_MODE,
      });
    }),
  );

  bot.callbackQuery(
    "settings:reconcile:toggle",
    safeCallback("settings:reconcile", async (ctx) => {
      const current = await getUserSettings(ctx.from.id);
      const settings = await updateUserSettings(ctx.from.id, { remindReconcile: !current.remindReconcile });
      await editOrReply(ctx, settingsText(settings), {
        reply_markup: settingsKeyboard(settings.displayCurrency),
        parse_mode: PARSE_MODE,
      });
    }),
  );

  bot.callbackQuery(
    "settings:reset",
    safeCallback("settings:reset", async (ctx) => {
      await resetUserSettings(ctx.from.id);
      const settings = await getUserSettings(ctx.from.id);
      await editOrReply(ctx, settingsText(settings), {
        reply_markup: settingsKeyboard(settings.displayCurrency),
        parse_mode: PARSE_MODE,
      });
    }),
  );
}
