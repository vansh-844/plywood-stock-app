/** Rupees in words the Indian way: lakh and crore. */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen",
  "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
  for (const [size, name] of [[10_000_000, "Crore"], [100_000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as const)
    if (n >= size) return [words(Math.floor(n / size)), name, words(n % size)].filter(Boolean).join(" ");
  return "";
}

export function amountInWords(paise: number): string {
  const r = Math.floor(paise / 100), p = paise % 100;
  return `Rupees ${words(r) || "Zero"}${p ? ` and ${words(p)} Paise` : ""} Only`;
}
