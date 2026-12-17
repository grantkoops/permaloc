"use client";

import { useState } from "react";
import { REQUEST_LABELS, REQUEST_TYPES, type FormSpec, type RequestType } from "@/lib/leadForm";
import { analyticsMeta } from "./meta";

// The form's title for each request; the visitor can switch it with "change".
const REQUEST_TITLES: Record<RequestType, string> = {
  quote: "Get a quote",
  samples: "Request samples",
  rep_contact: "Talk to a sales rep",
  spec_help: "Get help with specs",
  dealer_inquiry: "Become a dealer",
  other: "Contact Permaloc sales",
};
const REQUEST_SHORT: Record<RequestType, string> = {
  quote: "Quote",
  samples: "Samples",
  rep_contact: "Sales rep",
  spec_help: "Spec help",
  dealer_inquiry: "Become a dealer",
  other: "Other",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** One "Email or phone" box: anything with an @ is an email, otherwise a phone number. */
function splitContact(v: string): { email?: string; phone?: string } {
  const t = v.trim();
  if (!t) return {};
  return t.includes("@") ? { email: t } : { phone: t };
}

// Contact form shown inside the chat: name, email or phone, ZIP, and an optional note.
// What the chat already learned (products, company, visitor type) is sent along without asking again.
export default function ContactForm({ spec, sent, onSent }: { spec: FormSpec; sent: boolean; onSent: (name: string) => void }) {
  const [requestType, setRequestType] = useState<RequestType>(spec.request_type ?? "quote");
  const [changing, setChanging] = useState(false);
  const [name, setName] = useState(spec.name ?? "");
  const [contact, setContact] = useState(spec.email || spec.phone || "");
  const [zip, setZip] = useState(spec.location ?? "");
  const [note, setNote] = useState(spec.project_details ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");
  const [message, setMessage] = useState("");
  const [trap, setTrap] = useState("");

  if (sent) {
    const c = splitContact(contact);
    return (
      <div className="lead-card sent" role="status">
        <strong>Request sent</strong>
        <span>{REQUEST_LABELS[requestType]} · {name}{c.email ? ` · ${c.email}` : c.phone ? ` · ${c.phone}` : ""}</span>
      </div>
    );
  }

  function validate() {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "Please enter your name.";
    const c = splitContact(contact);
    if (!c.email && !c.phone) e.contact = "Please enter an email or phone number.";
    else if (c.email && !EMAIL_RE.test(c.email)) e.contact = "That email doesn't look right.";
    else if (c.phone && !/\d/.test(c.phone)) e.contact = "Please enter a valid email or phone number.";
    else if (c.phone && c.phone.replace(/\D/g, "").length < 7) e.contact = "That phone number looks too short.";
    setErrors(e);
    return !Object.values(e).some(Boolean);
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (status === "sending" || !validate()) return;
    setStatus("sending");
    setMessage("");
    try {
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_type: requestType,
          name: name.trim(),
          ...splitContact(contact),
          location: zip.trim(),
          project_details: note.trim(),
          // Known from the chat; not asked again.
          products_of_interest: spec.products_of_interest ?? "",
          company: spec.company ?? "",
          customer_type: spec.customer_type ?? "",
          website: trap,
          ...analyticsMeta(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.fields) {
          const { email, phone, ...rest } = data.fields as Record<string, string>;
          setErrors({ ...rest, contact: email || phone || "" });
        }
        throw new Error(data.error || "Something went wrong. Please try again.");
      }
      onSent(name.trim());
    } catch (err) {
      setStatus("error");
      setMessage((err as Error).message);
      return;
    }
    setStatus("idle");
  }

  const clear = (k: string) => errors[k] && setErrors({ ...errors, [k]: "" });
  const err = (k: string) => (errors[k] ? <span className="field-error">{errors[k]}</span> : null);

  return (
    <form className="lead-card" onSubmit={submit} noValidate aria-label="Contact Permaloc's sales team">
      <div className="lead-head">
        <div className="lead-title-row">
          <div className="lead-title">{REQUEST_TITLES[requestType]}</div>
          {!changing && (
            <button type="button" className="link-btn" onClick={() => setChanging(true)}>
              change
            </button>
          )}
        </div>
        <div className="lead-sub">A Permaloc specialist will follow up.</div>
      </div>

      {changing && (
        <div className="chips" role="group" aria-label="What can we help with?">
          {REQUEST_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              className={`chip${t === requestType ? " on" : ""}`}
              aria-pressed={t === requestType}
              onClick={() => {
                setRequestType(t);
                setChanging(false);
              }}
            >
              {REQUEST_SHORT[t]}
            </button>
          ))}
        </div>
      )}

      <label className="field">
        <span>Name</span>
        <input
          value={name}
          onChange={(e) => (setName(e.target.value), clear("name"))}
          autoComplete="name"
          aria-invalid={!!errors.name}
        />
        {err("name")}
      </label>
      <label className="field">
        <span>Email or phone</span>
        <input
          value={contact}
          onChange={(e) => (setContact(e.target.value), clear("contact"))}
          autoComplete="email"
          inputMode="email"
          aria-invalid={!!errors.contact}
        />
        {err("contact")}
      </label>
      <label className="field zip">
        <span>ZIP code</span>
        <input value={zip} onChange={(e) => setZip(e.target.value)} autoComplete="postal-code" />
      </label>
      <label className="field">
        <span>
          Anything else? <em>optional</em>
        </span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="Length of edging, timeline, questions…"
        />
        {spec.products_of_interest && <span className="hint">We&rsquo;ll include: {spec.products_of_interest}</span>}
      </label>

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
