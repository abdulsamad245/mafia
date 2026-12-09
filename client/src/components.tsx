import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import type { GameState, Role } from "./types";

type IconName =
  | "search"
  | "close"
  | "check"
  | "copy"
  | "share"
  | "lock"
  | "key"
  | "leave"
  | "chevron"
  | "back"
  | "info"
  | "alert"
  | "eye"
  | "eyeOff"
  | "chevronUp";

const ICONS: Record<IconName, ReactNode> = {
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </>
  ),
  share: (
    <>
      <path d="M12 3v12" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="3.5" />
      <path d="M11 15h10v3M18 15v3" />
    </>
  ),
  leave: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </>
  ),
  chevron: <path d="m6 9 6 6 6-6" />,
  chevronUp: <path d="m6 15 6-6 6 6" />,
  back: <path d="m15 18-6-6 6-6" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4M12 17h.01" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1" />
      <path d="M6.6 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
};

export function Brand({ heading = false, size = 52 }: { heading?: boolean; size?: number }) {
  return (
    <div className="brand">
      <LogoMark size={size} />
      {heading ? <h1>Mafia</h1> : <span className="brand-name">Mafia</span>}
    </div>
  );
}

export function Credit() {
  return (
    <p className="credit">
      Made with
      <span className="sr-only"> love </span>
      <svg className="credit-heart" viewBox="0 0 16 16" width="11" height="11" aria-hidden="true" focusable="false">
        <path
          fill="currentColor"
          d="M8 14S2 10.4 2 6.4A3.4 3.4 0 0 1 8 4.2 3.4 3.4 0 0 1 14 6.4C14 10.4 8 14 8 14Z"
        />
      </svg>
      by Rayda
    </p>
  );
}

export function LogoMark({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <g transform="rotate(-14 24 26)">
        <rect x="8" y="8" width="24" height="34" rx="4" fill="#123f6e" />
        <rect x="10.5" y="10.5" width="19" height="29" rx="2.5" fill="none" stroke="#ffffff" strokeOpacity="0.3" strokeWidth="1.2" />
      </g>
      <g transform="rotate(9 27 25)">
        <rect x="15" y="7" width="24" height="34" rx="4" fill="#ffffff" stroke="#123f6e" strokeWidth="1.6" />
        <g transform="translate(16.2 13.65) scale(0.9)">
          <path d="M6.8 14.2C6.6 9.6 7.6 5.6 9.8 5.6c1.1 0 1.4.9 2.2.9s1.1-.9 2.2-.9c2.2 0 3.2 4 3 8.6z" fill="#0f2a43" />
          <path d="M6.9 11.9h10.2l-.06 2.3H6.96z" fill="#a3174a" />
          <path d="M1.8 15.6c0-1.3 4.6-2.3 10.2-2.3s10.2 1 10.2 2.3c0 1.1-2.6 1.9-10.2 1.9S1.8 16.7 1.8 15.6z" fill="#0f2a43" />
        </g>
      </g>
    </svg>
  );
}

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICONS[name]}
    </svg>
  );
}

const PHASE_STEPS = ["Lobby", "Pick", "Discuss", "Vote", "Reveal", "Revealed", "Result"];

function phaseIndex(state: GameState): number {
  const revealedThisRound = state.reveals.some((row) => row.round === state.room.currentRound);
  switch (state.room.phase) {
    case "lobby":
      return 0;
    case "picking":
      return 1;
    case "discussion":
      return 2;
    case "voting":
      return 3;
    case "defence":
      return revealedThisRound ? 5 : 4;
    default:
      return 6;
  }
}

function phaseTitle(state: GameState, index: number): string {
  if (state.room.phase === "ended") return "Game over";
  if (state.room.phase === "round_result") return "Round result";
  return ["Lobby", "Card picking", "Discuss", "Vote", "Reveal", "Revealed", "Result"][index];
}

export function RoomHeader({ state, onLeave }: { state: GameState; onLeave: () => void }) {
  const index = phaseIndex(state);
  const title = phaseTitle(state, index);
  const who =
    state.you.kind === "organizer" ? "Hi, organizer" : `Hi, ${state.you.displayName ?? "player"}`;
  const showRound = state.room.currentRound > 0 && state.room.phase !== "ended";
  return (
    <header className="top">
      <div className="top-row">
        <Brand />
        <button type="button" className="btn btn-quiet btn-sm leave-btn" onClick={onLeave}>
          <Icon name="leave" size={18} />
          Leave
        </button>
      </div>
      <div className="top-id">
        <span className="room-chip">Room {state.room.code}</span>
        <span className="top-who">{who}</span>
      </div>
      <div className="phase">
        <div className="phase-head">
          <span className="phase-name">{title}</span>
          {showRound ? (
            <span className="pill">
              {state.room.roundCount === 0
                ? `Round ${state.room.currentRound} · Auto`
                : `Round ${state.room.currentRound} of ${state.room.roundCount}`}
            </span>
          ) : (
            <span className="phase-step">
              Step {index + 1} of {PHASE_STEPS.length}
            </span>
          )}
        </div>
        <ol className="phase-track" aria-label={`Step ${index + 1} of ${PHASE_STEPS.length}: ${title}`}>
          {PHASE_STEPS.map((step, i) => (
            <li key={step} className={i < index ? "done" : i === index ? "current" : undefined}>
              <span className="sr-only">{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </header>
  );
}

export function PageTop({ back, label = "Back" }: { back: string; label?: string }) {
  return (
    <div className="page-top">
      <Link to={back} className="back-link">
        <Icon name="back" />
        {label}
      </Link>
      <Brand />
    </div>
  );
}

export function ActionBar({ children }: { children: ReactNode }) {
  return <div className="action-bar">{children}</div>;
}

export function Stepper({
  label,
  description,
  value,
  min,
  max,
  onChange,
  disabled,
  hint,
}: {
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  hint?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const hintId = useId();
  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  function commit(raw: string) {
    const parsed = Number.parseInt(raw.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const next = Math.min(max, Math.max(min, parsed));
    setDraft(String(next));
    if (next !== value) onChange(next);
  }

  const describedBy = hint ? hintId : undefined;
  return (
    <div className="setting">
      <div className="setting-text">
        <span className="setting-label">{label}</span>
        {description && <span className="setting-desc">{description}</span>}
      </div>
      <div className="stepper">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          aria-describedby={describedBy}
          disabled={disabled || value <= min}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <input
          className="stepper-value"
          inputMode="numeric"
          pattern="[0-9]*"
          enterKeyHint="done"
          aria-label={label}
          aria-describedby={describedBy}
          value={draft}
          disabled={disabled}
          onChange={(event) => {
            setDraft(event.target.value.replace(/\D/g, "").slice(0, 2));
          }}
          onFocus={(event) => {
            const input = event.target;
            requestAnimationFrame(() => input.select());
          }}
          onBlur={() => commit(draft)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
        <button
          type="button"
          aria-label={`Increase ${label}`}
          aria-describedby={describedBy}
          disabled={disabled || value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </div>
      {hint && (
        <p className="field-hint" id={hintId}>
          <Icon name="info" size={16} />
          <span>{hint}</span>
        </p>
      )}
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="search">
      <Icon name="search" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button type="button" className="search-clear" aria-label="Clear search" onClick={() => onChange("")}>
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );
}

const SHEET_EXIT_MS = 180;

export function Sheet({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode | ((close: () => void) => ReactNode);
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const closingRef = useRef(false);
  const [closing, setClosing] = useState(false);

  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    window.setTimeout(() => closeRef.current(), SHEET_EXIT_MS);
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, [close]);

  const footerContent = typeof footer === "function" ? footer(close) : footer;
  return createPortal(
    <div
      className={`sheet-backdrop${closing ? " closing" : ""}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={panelRef} tabIndex={-1}>
        <div className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footerContent && <div className="sheet-foot">{footerContent}</div>}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={(close) => (
        <>
          <button
            type="button"
            className={`btn btn-block btn-lg ${danger ? "btn-danger" : "btn-primary"}`}
            onClick={() => {
              onConfirm();
              close();
            }}
          >
            {confirmLabel}
          </button>
          <button type="button" className="btn btn-block btn-secondary" onClick={close}>
            Cancel
          </button>
        </>
      )}
    >
      <p className="muted">{body}</p>
    </Sheet>
  );
}

export function Banner({
  kind,
  children,
  onDismiss,
}: {
  kind: "info" | "warn" | "err" | "ok";
  children: ReactNode;
  onDismiss?: () => void;
}) {
  return (
    <div className={`banner ${kind}`} role={kind === "err" ? "alert" : "status"}>
      <Icon name={kind === "err" || kind === "warn" ? "alert" : kind === "ok" ? "check" : "info"} />
      <div className="banner-text">{children}</div>
      {onDismiss && (
        <button type="button" className="icon-btn" aria-label="Dismiss" onClick={onDismiss}>
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );
}

export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="progress">
      <span className="progress-label">{label}</span>
      <div
        className="progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div className={`progress-fill${pct === 100 ? " full" : ""}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Disclosure({ title, meta, children }: { title: string; meta?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panelRef.current?.toggleAttribute("inert", !open);
  }, [open]);
  return (
    <section className={`disclosure${open ? " open" : ""}`}>
      <button
        type="button"
        className="disclosure-head"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="disclosure-title">{title}</span>
        {meta && <span className="disclosure-meta">{meta}</span>}
        <span className="disclosure-chevron">
          <Icon name="chevron" />
        </span>
      </button>
      <div className="collapse" id={bodyId} ref={panelRef}>
        <div className="collapse-inner">
          <div className="disclosure-body">{children}</div>
        </div>
      </div>
    </section>
  );
}

export function useRoleReveal() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const hide = () => setShow(false);
    const onVisibility = () => {
      if (document.visibilityState !== "visible") hide();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", hide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", hide);
    };
  }, []);
  useEffect(() => {
    if (!show) return;
    const timer = window.setTimeout(() => setShow(false), 20000);
    return () => window.clearTimeout(timer);
  }, [show]);
  return [show, () => setShow((value) => !value)] as const;
}

export function RolesToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="btn btn-quiet btn-sm roles-toggle" aria-pressed={show} onClick={onToggle}>
      <Icon name={show ? "eyeOff" : "eye"} size={18} />
      {show ? "Hide roles" : "Show roles"}
    </button>
  );
}

export function SecretRoleBadge({ role }: { role: Role }) {
  return (
    <span className={`badge ${role} secret`} title="Only you can see this">
      <Icon name="lock" size={12} />
      {roleLabel(role)}
    </span>
  );
}

export function Avatar({ name }: { name: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span className="avatar" aria-hidden="true">
      {initial}
    </span>
  );
}

export function roleLabel(role: Role): string {
  return role === "mafia" ? "Mafia" : "Civilian";
}

export function RoleBadge({ role }: { role: Role }) {
  return <span className={`badge ${role}`}>{roleLabel(role)}</span>;
}

function copyTextSync(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";
  document.body.appendChild(area);
  area.focus();
  area.select();
  area.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(area);
  return ok;
}

async function copyText(text: string): Promise<boolean> {
  if (copyTextSync(text)) return true;
  if (!navigator.clipboard || !window.isSecureContext) return false;
  try {
    await Promise.race([
      navigator.clipboard.writeText(text),
      new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error("clipboard timeout")), 800);
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

export function CopyCode({ value, label = "code" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  useEffect(() => {
    if (copied === "idle") return;
    const timer = window.setTimeout(() => setCopied("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      className={`code-display${copied === "done" ? " copied" : ""}`}
      onClick={async () => setCopied((await copyText(value)) ? "done" : "failed")}
      aria-label={copied === "done" ? `${label} copied` : `Copy ${label} ${value}`}
    >
      <span className="code-display-value">{value}</span>
      <span className="code-display-hint">
        {copied === "done" ? "Copied" : copied === "failed" ? "Copy failed" : "Tap to copy"}
      </span>
    </button>
  );
}

export function InviteCard({ url, code }: { url: string; code: string }) {
  const [src, setSrc] = useState("");
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: "#0F2A43", light: "#FFFFFF" } })
      .then(setSrc)
      .catch(() => setSrc(""));
  }, [url]);

  useEffect(() => {
    if (copied === "idle") return;
    const timer = window.setTimeout(() => setCopied("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <section className="card invite">
      <div>
        <h2 className="card-title">Invite players</h2>
        <p className="muted small">Players scan this code or open the link on their own phone.</p>
      </div>
      <div className="qr-frame">
        {src ? (
          <img src={src} alt={`QR code to join room ${code}`} width={200} height={200} />
        ) : (
          <span className="muted small">Preparing QR code…</span>
        )}
      </div>
      <CopyCode value={code} label="room code" />
      <p className="invite-url">{url}</p>
      <div className={canShare ? "btn-pair" : undefined}>
        <button
          type="button"
          className="btn btn-secondary btn-block"
          onClick={async () => setCopied((await copyText(url)) ? "done" : "failed")}
        >
          <Icon name={copied === "done" ? "check" : "copy"} />
          {copied === "done" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy link"}
        </button>
        {canShare && (
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={() => navigator.share({ title: "Join our Mafia game", url }).catch(() => undefined)}
          >
            <Icon name="share" />
            Share
          </button>
        )}
      </div>
    </section>
  );
}

export function RoleCard({
  role,
  cardNumber,
  teammates,
}: {
  role: Role | null | undefined;
  cardNumber?: number | null;
  teammates?: string[];
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState !== "visible") setOpen(false);
    };
    const hideNow = () => setOpen(false);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", hideNow);
    window.addEventListener("blur", hideNow);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", hideNow);
      window.removeEventListener("blur", hideNow);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => setOpen(false), 15000);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!role) return null;

  if (!open) {
    return (
      <button
        type="button"
        className="role-card back"
        onClick={() => setOpen(true)}
        aria-label={`Card ${cardNumber}. Tap to reveal your role privately.`}
      >
        <span className="role-card-num">Card {cardNumber}</span>
        <Icon name="lock" size={32} />
        <span className="role-card-title">Tap to see your role</span>
        <span className="role-card-sub">Check nobody can see your screen.</span>
      </button>
    );
  }

  return (
    <div className="stack-sm">
      <div className={`role-card ${role}`} role="status">
        <span className="role-card-num">Card {cardNumber}</span>
        <span className="role-card-role">{roleLabel(role)}</span>
        <span className="role-card-sub">
          {role === "mafia" ? "Stay hidden until the last round ends." : "Find every Mafia before the rounds run out."}
        </span>
        {role === "mafia" && (
          <span className="role-card-team">
            {teammates === undefined
              ? "Your teammates appear once everyone has picked."
              : teammates.length > 0
                ? `Your team: ${teammates.join(", ")}`
                : "You are the only Mafia."}
          </span>
        )}
      </div>
      <button type="button" className="btn btn-secondary btn-block" onClick={() => setOpen(false)}>
        Hide role
      </button>
      <p className="hint-center">Hides automatically after 15 seconds or when you leave the app.</p>
    </div>
  );
}

export function matches(query: string, name: string) {
  return name.toLowerCase().includes(query.trim().toLowerCase());
}
