/** Where to go after signing in. Only the page behind an override link, so a made-up link can never lead elsewhere. */
export const safeNext = (s: unknown) => (typeof s === "string" && /^\/ok\/[0-9a-f-]{36}$/.test(s) ? s : "/");
