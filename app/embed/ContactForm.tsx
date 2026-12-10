"use client";

import { useState } from "react";
import { CUSTOMER_LABELS, CUSTOMER_TYPES, REQUEST_LABELS, REQUEST_TYPES, type FormSpec } from "@/lib/leadForm";
import { analyticsMeta } from "./meta";

type Fields = Required<Omit<FormSpec, "customer_type">> & { customer_type: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Contact form shown inside the chat, pre-filled with what the assistant already knows.
export default function ContactForm({ spec, sent, onSent }: { spec: FormSpec; sent: boolean; onSent: (name: string) => void }) {
  const [f, setF] = useState<Fields>({
    request_type: spec.request_type ?? "quote",
    name: spec.name ?? "",
    email: spec.email ?? "",
    phone: spec.phone ?? "",
    company: spec.company ?? "",
    customer_type: spec.customer_type ?? "",
    location: spec.location ?? "",
    products_of_interest: spec.products_of_interest ?? "",
    project_details: spec.project_details ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");
  const [message, setMessage] = useState("");
  const [trap, setTrap] = useState("");

  if (sent) {
    return (
      <div className="lead-card sent" role="status">
        <strong>Request sent</strong>
        <span>{REQUEST_LABELS[f.request_type]} · {f.name}{f.email ? ` · ${f.email}` : f.phone ? ` · ${f.phone}` : ""}</span>
      </div>
    );
  }

  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setF({ ...f, [k]: e.target.value });
    if (errors[k]) setErrors({ ...errors, [k]: "" });
  };

  function validate() {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = "Please enter your name.";
    if (!f.email.trim() && !f.phone.trim()) e.email = "Please enter an email or phone number.";
    else if (f.email.trim() && !EMAIL_RE.test(f.email.trim())) e.email = "That email doesn't look right.";
    if (f.phone.trim() && f.phone.replace(/\D/g, "").length < 7) e.phone = "That phone number looks too short.";
    setErrors(e);
    return !Object.values(e).some(Boolean);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "sending" || !validate()) return;
    setStatus("sending");
    setMessage("");
    try {
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, website: trap, ...analyticsMeta() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.fields) setErrors(data.fields);
        throw new Error(data.error || "Something went wrong. Please try again.");
      }
      onSent(f.name.trim());
    } catch (err) {
      setStatus("error");
      setMessage((err as Error).message);
      return;
    }
    setStatus("idle");
  }

  const err = (k: string) => (errors[k] ? <span className="field-error">{errors[k]}</span> : null);

  return (
    <form className="lead-card" onSubmit={submit} noValidate aria-label="Contact Permaloc's sales team">
      <div className="lead-title">Contact Permaloc sales</div>
      <label>
        <span>I&rsquo;d like to</span>
        <select value={f.request_type} onChange={set("request_type")}>
          {REQUEST_TYPES.map((t) => (
            <option key={t} value={t}>{REQUEST_LABELS[t]}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Name *</span>
        <input value={f.name} onChange={set("name")} autoComplete="name" aria-invalid={!!errors.name} />
        {err("name")}
      </label>
      <div className="row">
        <label>
          <span>Email</span>
          <input type="email" value={f.email} onChange={set("email")} autoComplete="email" aria-invalid={!!errors.email} />
          {err("email")}
        </label>
        <label>
          <span>Phone</span>
          <input type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" aria-invalid={!!errors.phone} />
          {err("phone")}
        </label>
      </div>
      <p className="hint">Email or phone, whichever you prefer.</p>
      <div className="row">
        <label>
          <span>Company</span>
          <input value={f.company} onChange={set("company")} autoComplete="organization" />
        </label>
        <label>
          <span>ZIP or city, state</span>
          <input value={f.location} onChange={set("location")} autoComplete="postal-code" />
        </label>
      </div>
      <label>
        <span>I&rsquo;m a</span>
        <select value={f.customer_type} onChange={set("customer_type")}>
          <option value="">Choose one (optional)</option>
          {CUSTOMER_TYPES.map((t) => (
            <option key={t} value={t}>{CUSTOMER_LABELS[t]}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Products</span>
        <input value={f.products_of_interest} onChange={set("products_of_interest")} placeholder="e.g. CleanLine 4&quot; Black DuraFlex" />
      </label>
      <label>
        <span>Project details</span>
        <textarea
          value={f.project_details}
          onChange={set("project_details")}
          rows={3}
          placeholder="Length of edging, application, timeline…"
        />
      </label>
      {/* Hidden from people; bots that fill every field get dropped. */}
      <input className="trap" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} aria-hidden="true" name="website" />
      {message && <p className="form-error" role="alert">{message}</p>}
      <button type="submit" className="send-lead" disabled={status === "sending"}>
        {status === "sending" ? "Sending…" : "Send to Permaloc sales"}
      </button>
      <p className="hint">We only use your details to follow up on this request.</p>
    </form>
  );
}
