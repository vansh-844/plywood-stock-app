/**
 * Stands at our own domain and passes every visit to the app on Google Cloud Run.
 * Cloud Run only answers to its own name, so the name the visitor typed goes along as x-forwarded-host.
 * `ops/cloud.sh domain` puts it online. APP_HOST is Cloud Run's name.
 */
const worker = {
  async fetch(request, env) {
    const url = new URL(request.url), name = url.host;
    if (url.protocol === "http:") {
      url.protocol = "https:";
      return Response.redirect(url.href, 301);
    }
    url.host = env.APP_HOST;
    const headers = new Headers(request.headers);
    headers.set("x-forwarded-host", name); // set here, so a visitor cannot choose it
    // Nothing is kept at Cloudflare: a shop must never see an old balance. Redirects go to the browser as they are
    return fetch(new Request(url, new Request(request, { headers, redirect: "manual" })), { cache: "no-store" });
  },
};
export default worker;
