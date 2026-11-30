import { numberPattern, readNumber } from "./local-conversation";

const numbers = new RegExp("-?" + numberPattern, "gu");
const format = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const currencies = { AUD: /澳元|澳币|澳幣|\bAUD\b/iu, CNY: /人民币|\b(?:CNY|RMB)\b/iu, USD: /美元|\bUSD\b/iu };
const currencyLabel = { AUD: "澳元", CNY: "元人民币", USD: "美元" };
const bases = { person: /人|位|people|each|split/iu, night: /晚|夜|night/iu, day: /天|日|day/iu };
const basisLabel = { person: "每人", night: "每晚", day: "每天" };
export const arithmeticOperations = ["add", "subtract", "multiply", "divide"] as const;

// Only numbers supplied by the user may be used as operands. Neither retrieved text nor
// prior model replies can introduce a price, divisor or exchange rate.
export function conversationQuantities(userText: string) {
  return [...userText.normalize("NFKC").matchAll(numbers)].map(match => {
    const token = match[0];
    const value = token.startsWith("-") ? -readNumber(token.slice(1)) : readNumber(token);
    return { token, value };
  }).filter(q => Number.isFinite(q.value) && Math.abs(q.value) <= 1e9).slice(-30);
}

export type Calculation = { start: number; steps: { operation: typeof arithmeticOperations[number]; index: number }[];
  currency: "" | keyof typeof currencies; basis: "" | keyof typeof bases };

export function evaluateCalculation(command: Calculation | null, userText: string): string | null {
  if (!command || typeof command !== "object" || !Array.isArray(command.steps)
    || command.steps.length < 1 || command.steps.length > 3) return null;
  const quantities = conversationQuantities(userText);
  const validIndex = (index: number) => Number.isInteger(index) && index >= 0 && index < quantities.length;
  if (!validIndex(command.start)) return null;
  const { currency, basis } = command;
  // An exchange rate has a direction and date that this four-operation tool cannot verify.
  if (Object.values(currencies).filter(pattern => pattern.test(userText)).length > 1) return null;
  if (currency !== "" && (!Object.hasOwn(currencies, currency) || !currencies[currency].test(userText))) return null;
  if (basis !== "" && (!Object.hasOwn(bases, basis) || !bases[basis].test(userText))) return null;
  let value = quantities[command.start].value;
  let expression = format.format(value);
  for (const [position, step] of command.steps.entries()) {
    if (!step || !validIndex(step.index) || !arithmeticOperations.includes(step.operation)) return null;
    const operand = quantities[step.index].value;
    const symbol = { add: "+", subtract: "−", multiply: "×", divide: "÷" }[step.operation];
    expression = (position ? "(" + expression + ")" : expression) + " " + symbol + " " + format.format(operand);
    switch (step.operation) {
      case "add": value += operand; break;
      case "subtract": value -= operand; break;
      case "multiply": value *= operand; break;
      case "divide":
        if (operand === 0) return "除数为零，无法计算。";
        value /= operand;
    }
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) return null;
  }
  const rounded = Math.round(value * 100) / 100;
  return expression + (Math.abs(value - rounded) > 1e-8 ? " ≈ " : " = ") + (basis ? basisLabel[basis] : "")
    + format.format(value) + (currency ? " " + currencyLabel[currency] : "") + "。";
}
