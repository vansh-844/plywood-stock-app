"use client";
import { useState } from "react";
import { Icon } from "./icons";

/** Prints our own PDF. With `label` it is only a picture. A phone opens it instead, since phones print from the PDF viewer. */
export function Print({ url, className = "btn", children = "Print", label }: { url: string; className?: string; children?: string; label?: string }) {
  function print() {
    if (window.matchMedia("(pointer: coarse)").matches) return void window.open(url, "_blank");
    document.getElementById("print-frame")?.remove();
    const f = document.createElement("iframe");
    f.id = "print-frame";
    f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
    f.onload = () => {
      try {
        f.contentWindow!.focus();
        f.contentWindow!.print();
      } catch {
        window.open(url, "_blank");
      }
    };
    f.src = url;
    document.body.append(f);
  }
  return <button type="button" className={className} onClick={print} aria-label={label}><Icon name="print" size={19} />{!label && children}</button>;
}

/**
 * Sends the PDF with the phone's own share list, where WhatsApp is. A laptop that cannot share files
 * downloads the PDF and opens the WhatsApp chat with the text ready.
 */
export function Send({ url, name, text, phone, className = "btn", children = "Send" }: { url: string; name: string; text: string; phone?: string | null; className?: string; children?: string }) {
  const [state, setState] = useState<"" | "busy" | "failed" | "saved">("");
  async function send() {
    setState("busy");
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const file = new File([await res.blob()], `${name.replace(/[^\w.-]+/g, "-")}.pdf`, { type: "application/pdf" });
      if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text });
        } catch (e) {
          if ((e as Error).name !== "AbortError") throw e;
        }
        return setState("");
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      window.open(`https://wa.me/${/^\d{10}$/.test(phone ?? "") ? `91${phone}` : ""}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      setState("saved");
    } catch {
      setState("failed");
    }
  }
  return (
    <>
      <button type="button" className={className} onClick={send} disabled={state === "busy"}><Icon name="send" size={19} />{state === "busy" ? "Getting it ready" : children}</button>
      <span role="status" className={state === "saved" || state === "failed" ? "hint basis-full" : "sr-only"}>
        {state === "saved" && "The PDF is in your downloads. Attach it in WhatsApp."}
        {state === "failed" && "Could not get the PDF. Check the internet and try again."}
      </span>
    </>
  );
}
