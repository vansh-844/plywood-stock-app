"use client";

export default function PageError() {
  return <main className="mx-auto max-w-md space-y-4 p-6 pt-16"><h1>This page could not open</h1><p>Check the internet and try again. Everything that was saved is safe.</p><button type="button" className="btn btn-main w-full" onClick={() => location.reload()}>Try again</button></main>;
}
