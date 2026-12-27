import Link from "next/link";

export default function NotFound() {
  return <main className="mx-auto max-w-md space-y-4 p-6 pt-16"><h1>This page is not here</h1><p>The link may be old, or it belongs to another shop.</p><Link className="btn btn-main w-full" href="/">Go to New bill</Link></main>;
}
