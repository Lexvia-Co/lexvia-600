// ISO 3166-1 alpha-2 codes reviewed 2026-11-30 against OpenAI's supported locations:
// https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories
// Ukraine is listed with regional exceptions. A country-only signal cannot resolve them.
// Only territories explicitly listed by OpenAI are included.
const supportedCountries = new Set([
  "AD", "AE", "AF", "AG", "AL", "AM", "AO", "AR", "AT", "AU", "AW", "AX",
  "AZ", "BA", "BB", "BD", "BE", "BF", "BG", "BH", "BI", "BJ", "BL", "BM",
  "BN", "BO", "BR", "BS", "BT", "BW", "BZ", "CA", "CD", "CF", "CG", "CH",
  "CI", "CL", "CM", "CO", "CR", "CV", "CY", "CZ", "DE", "DJ", "DK", "DM",
  "DO", "DZ", "EC", "EE", "EG", "ER", "ES", "ET", "FI", "FJ", "FM", "FO",
  "FR", "GA", "GB", "GD", "GE", "GF", "GH", "GL", "GM", "GN", "GP", "GQ",
  "GR", "GT", "GW", "GY", "HN", "HR", "HT", "HU", "ID", "IE", "IL", "IN",
  "IQ", "IS", "IT", "JM", "JO", "JP", "KE", "KG", "KH", "KI", "KM", "KN",
  "KR", "KW", "KY", "KZ", "LA", "LB", "LC", "LI", "LK", "LR", "LS", "LT",
  "LU", "LV", "LY", "MA", "MC", "MD", "ME", "MF", "MG", "MH", "MK", "ML",
  "MM", "MN", "MQ", "MR", "MT", "MU", "MV", "MW", "MX", "MY", "MZ", "NA",
  "NC", "NE", "NG", "NI", "NL", "NO", "NP", "NR", "NZ", "OM", "PA", "PE",
  "PF", "PG", "PH", "PK", "PL", "PM", "PS", "PT", "PW", "PY", "QA", "RE",
  "RO", "RS", "RW", "SA", "SB", "SC", "SD", "SE", "SG", "SH", "SI", "SJ",
  "SK", "SL", "SM", "SN", "SO", "SR", "SS", "ST", "SV", "SZ", "TD", "TF",
  "TG", "TH", "TJ", "TL", "TM", "TN", "TO", "TR", "TT", "TV", "TW", "TZ",
  "UG", "US", "UY", "UZ", "VA", "VC", "VN", "VU", "WF", "WS", "YE", "YT",
  "ZA", "ZM", "ZW",
]);

export function isSupportedAssistantCountry(country: string | null) {
  return country !== null && supportedCountries.has(country);
}
