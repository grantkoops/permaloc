"use client";

import { useState } from "react";
import { CUSTOMER_TYPES, REQUEST_LABELS, REQUEST_TYPES, type FormSpec } from "@/lib/leadForm";
import { analyticsMeta } from "./meta";

type Fields = Required<Omit<FormSpec, "customer_type">> & { customer_type: string };

// Short labels for the pill buttons.
const REQUEST_SHORT: Record<(typeof REQUEST_TYPES)[number], string> = {
  quote: "Quote",
  samples: "Samples",
  rep_contact: "Sales rep",
  spec_help: "Spec help",
  dealer_inquiry: "Become a dealer",
  other: "Other",
};

const CUSTOMER_SHORT: Record<(typeof CUSTOMER_TYPES)[number], string> = {
  contractor: "Contractor",
  landscape_architect: "Architect / specifier",
  distributor: "Distributor",
  homeowner: "Homeowner",
  other: "Other",
};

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
  // Optional fields stay tucked away unless the chat already filled one in.
  const [more, setMore] = useState(Boolean(spec.company || spec.location || spec.customer_type || spec.products_of_interest));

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
  const chip = (k: "request_type" | "customer_type", value: string, label: string, toggle = false) => {
    const on = f[k] === value;
    return (
      <button
        key={value}
        type="button"
        className={`chip${on ? " on" : ""}`}
        aria-pressed={on}
        onClick={() => setF({ ...f, [k]: toggle && on ? "" : value })}
      >
        {label}
      </button>
    );
  };

  return (
    <form className="lead-card" onSubmit={submit} noValidate aria-label="Contact Permaloc's sales team">
      <div className="lead-head">
        <div className="lead-title">Contact Permaloc sales</div>
        <div className="lead-sub">A Permaloc specialist will follow up with you.</div>
      </div>

      <fieldset className="chips">
        <legend>What can we help with?</legend>
        {REQUEST_TYPES.map((t) => chip("request_type", t, REQUEST_SHORT[t]))}
      </fieldset>

      <label className="field">
        <span>Name</span>
        <input value={f.name} onChange={set("name")} autoComplete="name" placeholder="Your name" aria-invalid={!!errors.name} />
        {err("name")}
      </label>
      <div className="row">
        <label className="field">
          <span>Email</span>
          <input type="email" value={f.email} onChange={set("email")} autoComplete="email" placeholder="you@company.com" aria-invalid={!!errors.email} />
        </label>
        <label className="field">
          <span>Phone</span>
          <input type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" placeholder="(555) 555-5555" aria-invalid={!!errors.phone} />
        </label>
      </div>
      {errors.email || errors.phone ? err(errors.email ? "email" : "phone") : <p className="hint">Email or phone, whichever you prefer.</p>}

      <label className="field">
        <span>Project details</span>
        <textarea
          value={f.project_details}
          onChange={set("project_details")}
          rows={3}
          placeholder="Length of edging, application, timeline…"
        />
      </label>

      {more ? (
        <div className="more">
          <label className="field">
            <span>Products</span>
            <input value={f.products_of_interest} onChange={set("products_of_interest")} placeholder="e.g. CleanLine 4&quot; Black DuraFlex" />
          </label>
          <div className="row">
            <label className="field">
              <span>Company</span>
              <input value={f.company} onChange={set("company")} autoComplete="organization" />
            </label>
            <label className="field">
              <span>ZIP or city</span>
              <input value={f.location} onChange={set("location")} autoComplete="postal-code" />
            </label>
          </div>
          <fieldset className="chips">
            <legend>I&rsquo;m a</legend>
            {CUSTOMER_TYPES.map((t) => chip("customer_type", t, CUSTOMER_SHORT[t], true))}
          </fieldset>
        </div>
      ) : (
        <button type="button" className="more-toggle" onClick={() => setMore(true)}>
          + Add company, location &amp; products
        </button>
      )}

      {/* Hidden from people; bots that fill every field get dropped. */}
      <input className="trap" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} aria-hidden="true" name="website" />
      {message && <p className="form-error" role="alert">{message}</p>}
      <button type="submit" className="send-lead" disabled={status === "sending"}>
        {status === "sending" ? "Sending…" : "Send request"}
      </button>
      <p className="hint center">We only use your details to follow up on this request.</p>
    </form>
  );
}
