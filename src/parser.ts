import { CURRENCY_LIST, isSupportedCurrency, SupportedCurrency } from "./currencies";

export type TransactionType = "expense" | "income";

export interface ParsedAmountLine {
  amount: number;
  currency: SupportedCurrency;
  category: string | null;
  note: string | null;
}

export interface ParsedTransaction extends ParsedAmountLine {
  type: TransactionType;
}

export interface ParseError {
  error: string;
}

export type ParseResult = ParsedTransaction | ParseError;

export function isParseError<T>(result: T | ParseError): result is ParseError {
  return (result as ParseError).error !== undefined;
}

// A 3-letter latin token right after the amount is treated as an attempted
// currency code (so "-10 xyz" is rejected rather than silently becoming a
// category called "xyz").
const CURRENCY_TOKEN_PATTERN = /^[a-zA-Z]{3}$/;

/** Shared by both entry points: everything after the amount is currency? category note... */
function parseAmountAndRest(
  rawAmount: string,
  rest: string,
  defaultCurrency: SupportedCurrency,
): ParsedAmountLine | ParseError {
  const amount = parseFloat(rawAmount.replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: "Сумма должна быть числом больше нуля." };
  }

  const restTrimmed = rest.trim();
  const tokens = restTrimmed.length > 0 ? restTrimmed.split(/\s+/) : [];

  let currency: SupportedCurrency = defaultCurrency;
  let contentTokens = tokens;

  if (tokens.length > 0 && CURRENCY_TOKEN_PATTERN.test(tokens[0])) {
    const candidate = tokens[0].toUpperCase();
    if (!isSupportedCurrency(candidate)) {
      return {
        error: `Неизвестная валюта "${tokens[0]}". Поддерживаются: ${CURRENCY_LIST}.`,
      };
    }
    currency = candidate as SupportedCurrency;
    contentTokens = tokens.slice(1);
  }

  const category = contentTokens.length > 0 ? contentTokens[0] : null;
  const note = contentTokens.length > 1 ? contentTokens.slice(1).join(" ") : null;

  return { amount, currency, category, note };
}

// Matches: sign, amount (dot or comma decimal), rest of the line.
const SIGNED_LINE_PATTERN = /^([+-])\s*(\d+(?:[.,]\d+)?)\s*(.*)$/s;

/**
 * Parses a single free-text message into a transaction, or returns an error.
 * Does not touch the database — pure function, testable in isolation.
 * `defaultCurrency` (the user's main currency) applies when the line names none.
 */
export function parseTransactionMessage(
  rawText: string,
  defaultCurrency: SupportedCurrency = "GEL",
): ParseResult {
  const text = rawText.trim();

  if (text.length === 0) {
    return { error: "Пустое сообщение. Пример: -150 gel еда обед" };
  }

  const match = SIGNED_LINE_PATTERN.exec(text);
  if (!match) {
    return {
      error: "Не понял формат. Начни с + (доход) или - (расход), затем сумма. Пример: -150 gel еда обед",
    };
  }

  const [, sign, rawAmount, rest] = match;
  const type: TransactionType = sign === "-" ? "expense" : "income";

  const parsed = parseAmountAndRest(rawAmount, rest, defaultCurrency);
  if (isParseError(parsed)) return parsed;
  return { type, ...parsed };
}

const BARE_LINE_PATTERN = /^(\d+(?:[.,]\d+)?)\s*(.*)$/s;

/**
 * Parses an amount line WITHOUT a leading sign — for the guided wizard, where the
 * transaction type is already known from the Расход/Доход button the user tapped,
 * so requiring "+"/"-" again would just be confusing.
 */
export function parseAmountLine(
  rawText: string,
  defaultCurrency: SupportedCurrency = "GEL",
): ParsedAmountLine | ParseError {
  const text = rawText.trim();

  if (text.length === 0) {
    return { error: "Пустое сообщение. Пример: 150 gel еда обед" };
  }

  const match = BARE_LINE_PATTERN.exec(text);
  if (!match) {
    return { error: "Не понял сумму. Пример: 150 gel еда обед" };
  }

  const [, rawAmount, rest] = match;
  return parseAmountAndRest(rawAmount, rest, defaultCurrency);
}

const BARE_NUMBER_PATTERN = /^(\d+(?:[.,]\d{1,2})?)$/;
const MAX_AMOUNT = 1_000_000_000;

/**
 * The wizard has already asked for currency and category, so at the amount step the user
 * just types a number ("25", "25.5", "25,5"). Anything else is rejected here and the caller
 * may still try the classic one-line format.
 */
export function parseBareAmount(rawText: string): number | ParseError {
  const text = rawText.trim().replace(/\s+/g, "");
  const match = BARE_NUMBER_PATTERN.exec(text);
  if (!match) return { error: "Введите сумму числом, например 25 или 25.5" };
  const amount = Number(match[1].replace(",", "."));
  if (!(amount > 0) || amount > MAX_AMOUNT)
    return { error: "Сумма должна быть больше нуля и не слишком большой." };
  return amount;
}
