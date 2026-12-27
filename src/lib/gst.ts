export const STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland",
  "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory",
};

/** Tax rates offered on the product form, in hundredths of a percent. */
export const GST_RATES = [0, 500, 1200, 1800, 2800, 4000];

/** Unit codes the GST return accepts, with the word used on screen. */
export const PIECE_UNITS = [
  { word: "piece", uqc: "NOS", fraction: false }, { word: "sheet", uqc: "NOS", fraction: false }, { word: "door", uqc: "NOS", fraction: false },
  { word: "box", uqc: "BOX", fraction: false }, { word: "packet", uqc: "PAC", fraction: false }, { word: "set", uqc: "SET", fraction: false },
  { word: "pair", uqc: "PRS", fraction: false }, { word: "roll", uqc: "ROL", fraction: false }, { word: "tub", uqc: "NOS", fraction: false },
  { word: "bottle", uqc: "BTL", fraction: false }, { word: "kg", uqc: "KGS", fraction: true }, { word: "metre", uqc: "MTR", fraction: true },
  { word: "litre", uqc: "LTR", fraction: true },
];

/** Value from which a buyer without a GST number must have a name and address on the bill (Rule 46). */
export const NAME_NEEDED_FROM = 50_000_00;

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Checks the shape, the state and the check digit, so a mistyped number is caught. */
export function gstinProblem(gstin: string): string | null {
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(gstin)) return "A GST number has 15 letters and digits, like 07ABCDE1234F1Z5";
  if (!STATES[gstin.slice(0, 2)]) return "The first two digits of the GST number are not a state";
  let total = 0;
  for (let i = 0; i < 14; i++) {
    const x = CHARS.indexOf(gstin[i]) * (i % 2 ? 2 : 1);
    total += Math.floor(x / 36) + (x % 36);
  }
  return CHARS[(36 - (total % 36)) % 36] === gstin[14] ? null : "Check the GST number, one letter or digit looks wrong";
}
