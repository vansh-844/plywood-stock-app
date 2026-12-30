export const SHOWS = ["due", "owes", "everyone", "suppliers"] as const;
export type Show = (typeof SHOWS)[number];
