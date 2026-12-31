/** Asks for one report. Signed out, or another shop is open by now: this page is no longer right. */
export async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const shop = document.querySelector<HTMLElement>("[data-shop]")?.dataset.shop ?? "";
  const res = await fetch(path, { headers: { "x-shop": shop }, signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) });
  if (res.status === 401 || res.status === 409) location.assign(res.status === 401 ? "/sign-in" : "/");
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}
