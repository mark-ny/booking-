"use client";
import { useState, useRef, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
export async function submit(data: Record<string, unknown>) {
  const r = await fetch("/api/action", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const out = await r.json();
  if (!r.ok) throw new Error(out.error || "Request failed.");
  return out;
}
export function Form({
  action,
  values = {},
  label,
  children,
  refresh = true,
  reset = false,
  onDone,
}: {
  action: string;
  values?: Record<string, string>;
  label: string;
  children?: ReactNode;
  refresh?: boolean;
  reset?: boolean;
  onDone?: () => void;
}) {
  const router = useRouter();
  const requestKey = useRef("");
  const [busy, setBusy] = useState(false),
    [result, setResult] = useState(""),
    [error, setError] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult("");
    const f = e.currentTarget;
    try {
      requestKey.current ||= crypto.randomUUID();
      const out = await submit({
        ...Object.fromEntries(new FormData(f)),
        ...values,
        action,
        requestKey: requestKey.current,
      });
      requestKey.current = "";
      setError(false);
      setResult(out.message);
      if (reset) f.reset();
      if (refresh) router.refresh();
      onDone?.();
    } catch (err) {
      setError(true);
      setResult(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={send}>
      {children}
      <button type="submit" disabled={busy}>
        {busy ? "Working…" : label}
      </button>
      <p aria-live="polite" className={error ? "error feedback" : "feedback"}>
        {result}
      </p>
    </form>
  );
}
export function Share({ link }: { link: string }) {
  const [message, setMessage] = useState(
    "Your venue quote is ready. View the details and date hold here: " + link,
  );
  return (
    <div className="share">
      <label>
        Private quote link
        <input readOnly value={link} onFocus={(e) => e.target.select()} />
      </label>
      <label>
        WhatsApp message
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>
      <a
        className="button"
        target="_blank"
        rel="noreferrer"
        href={"https://wa.me/?text=" + encodeURIComponent(message)}
      >
        Open WhatsApp to share ↗
      </a>
    </div>
  );
}
