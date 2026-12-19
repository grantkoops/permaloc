"use client";

import { useEffect, useRef, useState } from "react";
import type { DiagramSpec } from "@/lib/diagramTypes";
import CrossSection from "./CrossSection";
import { LEAF_PATH } from "@/lib/leafPath";
import ContactForm from "./ContactForm";
import { SESSION_KEY, analyticsMeta, listenForHostContext, track, trackLead, type TrackEvent } from "./meta";
import { productsMentioned, type CtaAction, type FormSpec, type RequestType } from "@/lib/leadForm";

type Msg = {
  role: "user" | "assistant";
  content: string;
  diagram?: DiagramSpec;
  form?: FormSpec & { sent?: boolean };
  cta?: CtaAction[];
};

const CAD_URL = "https://permaloc.com/cad-by-application/";

const GREETING =
  "Hi! I'm the Permaloc assistant. I can help with product specs, installation, estimating how much edging you need, or finding where to buy. What are you working on?";

// Shown only if /api/suggestions can't be reached; normally the server picks 1-2 based on
// the page, the visitor's state and what people have been asking (lib/suggestions.ts).
const FALLBACK_SUGGESTIONS = ["Help me choose the right edging", "Where can I buy Permaloc near me?"];

const STORAGE_KEY = "permaloc-chat-v1";

// Pre-fill for forms opened from a button: the product lines talked about so far.
function projectSummary(messages: Msg[]): Partial<FormSpec> {
  const products = productsMentioned(messages.map((m) => m.content).join("\n"));
  return products.length ? { products_of_interest: products.join(", ") } : {};
}

export default function Chat({ embedded }: { embedded: boolean }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [zoomed, setZoomed] = useState<DiagramSpec | null>(null);
  const [suggestions, setSuggestions] = useState<string[] | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    const page = analyticsMeta().pageUrl;
    fetch(`/api/suggestions?page=${encodeURIComponent(page || "")}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { suggestions?: string[] }) =>
        setSuggestions(Array.isArray(d.suggestions) && d.suggestions.length ? d.suggestions.slice(0, 2) : FALLBACK_SUGGESTIONS),
      )
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setSuggestions(FALLBACK_SUGGESTIONS);
      });
    return () => ctrl.abort();
  }, []);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Page and traffic source from the host page's bubble script.
  useEffect(() => listenForHostContext(), []);

  // Keep the conversation across page navigations on the host site.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) setMessages(JSON.parse(saved));
    } catch {}
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {}
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    if (!messages.some((m) => m.role === "user")) track("first_message");
    const history: Msg[] = [...messages, { role: "user", content }];
    // Messages added by the window itself (the contact form) can put two assistant turns in a row: merge them.
    const apiHistory: { role: Msg["role"]; content: string }[] = [];
    for (const m of history) {
      if (!m.content) continue;
      const last = apiHistory[apiHistory.length - 1];
      if (last && last.role === m.role) last.content += "\n\n" + m.content;
      else apiHistory.push({ role: m.role, content: m.content });
    }
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setQuickReplies([]);
    setBusy(true);
    setStatus("Thinking…");

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let reply = "";
    let needBreak = false;
    let options: string[] = [];
    let diagram: DiagramSpec | undefined;
    let form: FormSpec | undefined;
    let cta: CtaAction[] | undefined;
    const update = () =>
      setMessages((m) => [...m.slice(0, -1), { role: "assistant", content: reply, diagram, form, cta }]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: apiHistory, ...analyticsMeta() }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({}));
        // The Vercel Firewall rate limit answers 429 with its own page, not our JSON.
        if (res.status === 429) throw new Error(err.error || "You're sending messages quickly. Please wait a minute and try again.");
        throw new Error(err.error || "Request failed");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "text") {
            if (ev.text) {
              // keep text from separate tool rounds in separate paragraphs
              if (needBreak && reply) reply += "\n\n";
              needBreak = false;
              reply += ev.text;
              setStatus(null);
              update();
            } else {
              needBreak = true; // empty text event = a tool round ended
            }
          } else if (ev.type === "diagram") {
            diagram = ev.spec;
            update();
          } else if (ev.type === "form" && ev.form) {
            form = ev.form;
            update();
          } else if (ev.type === "cta") {
            cta = Array.isArray(ev.actions) ? ev.actions : undefined;
          } else if (ev.type === "options") {
            options = Array.isArray(ev.options) ? ev.options : [];
          } else if (ev.type === "track" && typeof ev.name === "string") {
            track(ev.name as TrackEvent, ev.params && typeof ev.params === "object" ? ev.params : {});
          } else if (ev.type === "status") {
            setStatus(ev.text);
          } else if (ev.type === "error") {
            reply = (reply + "\n\n" + ev.text).trim();
            update();
          }
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        reply = reply || `Sorry, I couldn't connect. ${(e as Error).message}`;
      }
    } finally {
      update();
      setQuickReplies(options);
      setBusy(false);
      setStatus(null);
      abortRef.current = null;
    }
  }

  // Contact form opened from a button (header or next-step), without asking the assistant.
  function openForm(request_type: RequestType) {
    if (busy) return;
    setQuickReplies([]);
    const intro =
      request_type === "quote"
        ? "Happy to get you a quote. Add your details below and Permaloc's sales team will follow up."
        : "Glad to connect you with Permaloc's sales team. Add your details below and they'll be in touch.";
    const summary = projectSummary(messages);
    setMessages((m) => [...m, { role: "assistant", content: intro, form: { request_type, ...summary } }]);
  }

  function formSent(index: number, name: string, requestType: string) {
    trackLead(requestType, "form");
    const first = name.split(/\s+/)[0];
    setMessages((m) => [
      ...m.slice(0, index),
      { ...m[index], form: { ...m[index].form!, sent: true } },
      ...m.slice(index + 1),
      {
        role: "assistant",
        content: `Thanks, ${first}! Your request is with Permaloc's sales team, and they'll follow up soon. Anything else I can help with in the meantime?`,
      },
    ]);
  }

  function reset() {
    abortRef.current?.abort();
    try {
      sessionStorage.removeItem(SESSION_KEY); // "Start over" begins a new session in the reports
    } catch {}
    setMessages([]);
    setQuickReplies([]);
  }

  const leadSent = messages.some((m) => m.form?.sent);
  const last = messages[messages.length - 1];
  // Next steps under the latest reply only; once a request is sent, drop the form buttons.
  const ctaActions = last?.role === "assistant" && last.cta && !last.form ? last.cta.filter((a) => !(leadSent && a.form)) : [];

  function close() {
    window.parent?.postMessage({ type: "permaloc-chat:close" }, "*");
  }

  return (
    <div className={`chat ${embedded ? "embedded" : "standalone"}`}>
      <header className="chat-header">
        <div className="brand">
          <div className="logo" aria-hidden>
            <svg viewBox="-12 0 48 48">
              <path fill="#4DB971" d={LEAF_PATH} />
            </svg>
          </div>
          <div>
            <div className="title">Permaloc Assistant</div>
            <div className="subtitle">Aluminum landscape edging</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="contact-btn" onClick={() => openForm("rep_contact")} disabled={busy || leadSent} title="Contact Permaloc's sales team">
            {leadSent ? "Sent ✓" : <>Contact<span className="wide-only"> sales</span></>}
          </button>
          {messages.length > 0 && (
            <button className="icon-btn" onClick={reset} title="Start over" aria-label="Start over">↺</button>
          )}
          {embedded && (
            <button className="icon-btn" onClick={close} title="Close" aria-label="Close chat">✕</button>
          )}
        </div>
      </header>

      <div className="messages" ref={listRef} aria-live="polite">
        <Bubble role="assistant" content={GREETING} />
        {messages.length === 0 && suggestions && (
          <div className="suggestions">
            {suggestions.map((s) => (
              <button key={s} onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        )}
        {messages.map((m, i) =>
          m.content || m.role === "user" || m.diagram || m.form ? (
            <div key={i} className={`turn ${m.role}`}>
              {(m.content || m.role === "user") && <Bubble role={m.role} content={m.content} />}
              {m.diagram && <DiagramCard spec={m.diagram} onOpen={() => setZoomed(m.diagram!)} />}
              {m.form && (
                <ContactForm
                  spec={m.form}
                  sent={!!m.form.sent}
                  onSent={(name, requestType) => formSent(i, name, requestType)}
                  history={messages.slice(0, i).map(({ role, content }) => ({ role, content }))}
                />
              )}
            </div>
          ) : null,
        )}
        {!busy && ctaActions.length > 0 && (
          <div className="suggestions cta">
            {ctaActions.map((a) => (
              <button
                key={a.label}
                className={a.form ? "primary" : undefined}
                onClick={() => (a.form ? openForm(a.form) : a.ask && send(a.ask))}
              >
                {a.label}
              </button>
            ))}
          </div>
        )}
        {!busy && quickReplies.length > 0 && (
          <div className="suggestions quick-replies">
            {quickReplies.map((o) => (
              <button key={o} onClick={() => send(o)}>{o}</button>
            ))}
          </div>
        )}
        {status && <div className="status"><span className="dots"><i /><i /><i /></span>{status}</div>}
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder="Ask about products, installs, quantities…"
          rows={1}
          maxLength={4000}
          aria-label="Message"
        />
        <button type="submit" disabled={busy || !input.trim()} aria-label="Send">➤</button>
      </form>
      {zoomed && <DiagramOverlay spec={zoomed} onClose={() => setZoomed(null)} />}
      <div className="footnote">AI assistant · answers may be imperfect, so confirm specs with Permaloc</div>
    </div>
  );
}

function DiagramCard({ spec, onOpen }: { spec: DiagramSpec; onOpen: () => void }) {
  return (
    <div className="diagram-card">
      <button className="diagram-open" onClick={onOpen} aria-label={`Enlarge cross-section of ${spec.title}`}>
        <CrossSection spec={spec} />
        <span className="diagram-hint">Tap to enlarge</span>
      </button>
      <p className="diagram-caption">
        Illustrative cross-section, not for construction. Confirm details with{" "}
        <a href={CAD_URL} target="_blank" rel="noopener">Permaloc&rsquo;s CAD drawings</a>.
      </p>
    </div>
  );
}

function DiagramOverlay({ spec, onClose }: { spec: DiagramSpec; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function save() {
    const svg = ref.current?.querySelector("svg");
    if (!svg) return;
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg.outerHTML}`], { type: "image/svg+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `permaloc-${spec.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="diagram-overlay" role="dialog" aria-modal="true" aria-label={spec.title} onClick={onClose}>
      <div className="diagram-sheet" ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="diagram-actions">
          <button onClick={save}>Save image</button>
          <button onClick={onClose} aria-label="Close">✕</button>
        </div>
        <CrossSection spec={spec} />
        <p className="diagram-caption">
          Illustrative cross-section, not for construction. Confirm details with{" "}
          <a href={CAD_URL} target="_blank" rel="noopener">Permaloc&rsquo;s CAD drawings</a>.
        </p>
      </div>
    </div>
  );
}

function Bubble({ role, content }: Msg) {
  return (
    <div className={`bubble ${role}`}>
      {role === "assistant" ? <div dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} /> : content}
    </div>
  );
}

// Small, safe markdown subset: escape everything, then add bold, italics, links, lists, paragraphs.
function renderMarkdown(src: string): string {
  const esc = src.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  const inline = (s: string) =>
    s
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,])/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const raw of esc.split("\n")) {
    const line = raw.trimEnd();
    const ul = line.match(/^\s*[-*•]\s+(.*)/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)/);
    const h = line.match(/^#{1,4}\s+(.*)/);
    if (ul || ol) {
      const kind = ul ? "ul" : "ol";
      if (list !== kind) {
        closeList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline((ul || ol)![1])}</li>`);
    } else if (!line.trim()) {
      closeList();
    } else {
      closeList();
      out.push(h ? `<p><strong>${inline(h[1])}</strong></p>` : `<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return out.join("");
}
