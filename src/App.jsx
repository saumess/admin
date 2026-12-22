import { useEffect, useState } from "react";
import { sb, api } from "./supabase";
import { excel } from "./export";
import { matches } from "../supabase/functions/dinner-admin/handler";
const date = (x) =>
  new Date(x).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
function download(file, name) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function Brand() {
  return (
    <div className="brand">
      <b>SAU</b> Mess <span>Administration</span>
    </div>
  );
}
export default function App() {
  const [user, setUser] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    const sub = sb?.auth.onAuthStateChange((_, session) =>
      setUser(session?.user || null),
    );
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  async function login(e) {
    e.preventDefault();
    wait(true);
    fail("");
    try {
      const { error } = await sb.auth.signInWithPassword(
        Object.fromEntries(new FormData(e.target)),
      );
      if (error) fail("Check your email and password.");
    } catch {
      fail("Cannot connect. Try again.");
    } finally {
      wait(false);
    }
  }
  if (user) return <Dashboard key={user.id} />;
  return (
    <main className="login">
      <form onSubmit={login}>
        <Brand />
        <p className="eyebrow">30 DECEMBER 2026</p>
        <h1>Special dinner</h1>
        <p>Sign in to review registrations and manage passes.</p>
        <label>
          Admin email
          <input autoComplete="username" type="email" name="email" required />
        </label>
        <label>
          Password
          <input
            autoComplete="current-password"
            type="password"
            name="password"
            required
          />
        </label>
        <button disabled={!sb || busy} className="primary">
          {busy ? "Signing in…" : "Sign in →"}
        </button>
        <p role="alert">{!sb ? "Supabase configuration is missing." : error}</p>
      </form>
    </main>
  );
}
function Dashboard() {
  const [data, set] = useState(null),
    [tab, select] = useState("Registrations"),
    [query, search] = useState(""),
    [status, filter] = useState("all"),
    [meal, choose] = useState("all"),
    [selected, pick] = useState(null),
    [busy, wait] = useState(false),
    [msg, say] = useState("");
  async function run(action = "list", args = {}, confirmText) {
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    wait(true);
    say("");
    try {
      if (action === "receipt") {
        download(await api(action, args), "receipt." + args.ext);
        return;
      }
      if (action !== "list") await api(action, args);
      const next = await api("list");
      set(next);
      pick(null);
      if (action !== "list")
        say(
          ["send", "resend"].includes(action)
            ? "Email accepted by provider."
            : "Changes saved.",
        );
    } catch (e) {
      if (action === "list") set(null);
      say(e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    run();
  }, []);
  const {
    rows = [],
    queue = [],
    config: c = {},
    canApprove,
    canMail,
    sentToday,
  } = data || {};
  const approved = rows.filter((r) => r.status === "approved");
  const unsent = (r) =>
    r.status === "approved" &&
    r.dinner_passes &&
    !r.dinner_passes.used_at &&
    !r.dinner_passes.dinner_mail_log?.length;
  const visible = rows.filter(
    (r) =>
      (status === "all" ||
        status === r.status ||
        (status === "unsent" && unsent(r))) &&
      (meal === "all" || meal === r.meal) &&
      [r.student, r.enrolment, r.email, r.reference, r.card]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const total = approved.reduce((n, r) => n + r.amount_inr, 0);
  function details(r, q) {
    const used = r.dinner_passes?.used_at,
      mailed = r.dinner_passes?.dinner_mail_log?.length;
    const id = r.id;
    return (
      <div className="details">
        <div>
          <strong>{r.student}</strong>
          <p>{r.email}</p>
          <p>
            {r.category} · {r.enrolment} · {r.meal}
          </p>
          <p>
            {r.card ? "Card " + r.card : "Non-subscriber"} · ₹{r.amount_inr} ·{" "}
            {r.status}
          </p>
          {r.reference && (
            <p>
              UPI reference <b>{r.reference}</b>{" "}
              <button
                onClick={() =>
                  run("receipt", { id, ext: r.receipt_path.split(".").pop() })
                }
              >
                Download receipt
              </button>
            </p>
          )}
        </div>
        <div>
          {used ? (
            <strong>Used {date(used)}</strong>
          ) : r.status === "approved" ? (
            <>
              <p>{mailed ? "Sent " + mailed + " time(s)" : "Email pending"}</p>
              {(!mailed || q) && (
                <button
                  className="primary"
                  disabled={!canMail || Boolean(q && !mailed)}
                  onClick={() =>
                    run(
                      q ? "resend" : "send",
                      { id, request: q?.id },
                      "Send the single-use pass to " + r.email + "?",
                    )
                  }
                >
                  {q ? "Resend original pass" : "Send pass"}
                </button>
              )}
              {q && !mailed && <p>Send the first pass from Registrations.</p>}
            </>
          ) : !q && r.status === "pending" ? (
            <>
              <p>
                Check identity{r.card ? " and the subscriber roster" : ""}.
                {r.amount_inr
                  ? " Verify the bank credit against the reference."
                  : ""}
              </p>
              <button
                className="primary"
                disabled={!canApprove}
                onClick={() =>
                  run(
                    "approve",
                    { id, verified: true },
                    "Confirm all checks for " +
                      r.student +
                      " (₹" +
                      r.amount_inr +
                      ") and approve without sending?",
                  )
                }
              >
                Approve
              </button>{" "}
              <button
                className="reject"
                onClick={() =>
                  run("reject", { id }, "Reject " + r.student + "?")
                }
              >
                Reject
              </button>
            </>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <>
      <header>
        <Brand />
        <button onClick={() => sb.auth.signOut({ scope: "local" })}>
          Sign out
        </button>
      </header>
      <main>
        <div className="heading">
          <div>
            <p className="eyebrow">WEDNESDAY · 30 DECEMBER 2026</p>
            <h1>Special dinner</h1>
          </div>
          <button disabled={busy} onClick={() => run()}>
            ↻ Refresh
          </button>
        </div>
        <div role="status">{busy ? "Working…" : msg}</div>
        {data && (
          <fieldset disabled={busy}>
            <section className="stats">
              {[
                [
                  "Pending review",
                  rows.filter((r) => r.status === "pending").length,
                ],
                [
                  "Veg approved",
                  approved.filter((r) => r.meal === "Veg").length,
                ],
                [
                  "Non-veg approved",
                  approved.filter((r) => r.meal === "Non-veg").length,
                ],
                ["Approved amount", "₹" + total.toLocaleString("en-IN")],
                [
                  "Checked in",
                  approved.filter((r) => r.dinner_passes?.used_at).length,
                ],
              ].map(([label, n]) => (
                <article key={label}>
                  {label}
                  <strong>{n}</strong>
                </article>
              ))}
            </section>
            {Number.isInteger(sentToday) && (
              <p className="mail-count">
                <strong>{sentToday} dinner emails logged today</strong> ·
                Includes resends. Resend Free resets at 5:30 am IST. Other
                account activity also counts toward the 100-email limit.
              </p>
            )}
            {!canMail && (
              <p className="warning">
                {!canApprove ? "Pass signing is not configured. " : ""}Email
                delivery is unavailable until setup is complete.
              </p>
            )}
            <nav>
              {["Registrations", "Resend requests", "Event controls"].map(
                (t) => (
                  <button
                    key={t}
                    aria-pressed={t === tab}
                    onClick={() => select(t)}
                  >
                    {t}
                    {t === "Resend requests" ? " (" + queue.length + ")" : ""}
                  </button>
                ),
              )}
            </nav>
            <section className="panel">
              {tab === "Registrations" ? (
                <>
                  <div className="tools">
                    <input
                      type="search"
                      aria-label="Search"
                      placeholder="Search name, ID, email, card or UPI"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <select
                      aria-label="Status"
                      value={status}
                      onChange={(e) => filter(e.target.value)}
                    >
                      <option value="all">All statuses</option>
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="unsent">
                        Approved · unsent ({rows.filter(unsent).length})
                      </option>
                      <option value="rejected">Rejected</option>
                    </select>
                    <select
                      aria-label="Meal"
                      value={meal}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option value="all">All meals</option>
                      <option>Veg</option>
                      <option>Non-veg</option>
                    </select>
                    <button
                      disabled={!visible.length}
                      onClick={() =>
                        download(new Blob([excel(visible)]), "SAU-dinner.xlsx")
                      }
                    >
                      ↓ Excel ({visible.length})
                    </button>
                  </div>
                  {!visible.length && (
                    <p className="empty">
                      {rows.length
                        ? "No matching records."
                        : "No registrations yet."}
                    </p>
                  )}
                  {visible.map((r) => (
                    <div className="record" key={r.id}>
                      <button
                        className="row"
                        aria-expanded={selected === r.id}
                        onClick={() => pick(selected === r.id ? null : r.id)}
                      >
                        <span>
                          <strong>{r.student}</strong>
                          <small>
                            {r.enrolment} · {date(r.created_at)}
                          </small>
                        </span>
                        <span>{r.meal}</span>
                        <span>₹{r.amount_inr}</span>
                        <span className={r.status}>{r.status}</span>
                        <span>
                          {r.dinner_passes?.used_at
                            ? "Used"
                            : r.dinner_passes?.dinner_mail_log?.length
                              ? "Sent"
                              : r.status === "approved"
                                ? "Unsent"
                                : "Review"}{" "}
                          ›
                        </span>
                      </button>
                      {selected === r.id && details(r)}
                    </div>
                  ))}
                </>
              ) : tab === "Resend requests" ? (
                <>
                  {!queue.length && (
                    <p className="empty">No requests awaiting review.</p>
                  )}
                  {queue.map((q) => {
                    const found = rows.filter((r) => matches(q, r));
                    return (
                      <article key={q.id}>
                        <p>
                          {date(q.created_at)} · {q.email} · {q.category} ·{" "}
                          {q.enrolment}
                        </p>
                        {found.length === 1 ? (
                          details(found[0], q)
                        ) : (
                          <p>Manual verification required. No unique match.</p>
                        )}
                        <button
                          onClick={() =>
                            run(
                              "dismiss",
                              { request: q.id },
                              "Close this request without sending a pass?",
                            )
                          }
                        >
                          Close without sending
                        </button>
                      </article>
                    );
                  })}
                </>
              ) : (
                <>
                  <p>Receiving UPI · {c.upi || "Not configured"}</p>
                  {[
                    ["registration", "Registration", c.registration_open],
                    ["resends", "Resend requests", c.resend_requests_open],
                    ["scanning", "Counter scanning", c.scanning_open],
                  ].map(([action, title, open]) => (
                    <article key={action} className="setting">
                      <strong>
                        {title} · {open ? "Open" : "Closed"}
                      </strong>
                      <button
                        disabled={
                          !open &&
                          ((action === "registration" && !c.upi) ||
                            (action !== "scanning" && !canMail))
                        }
                        onClick={() =>
                          run(
                            action,
                            { open: !open },
                            (open ? "Close " : "Open ") + title + "?",
                          )
                        }
                      >
                        {open ? "Close" : "Open"}
                      </button>
                    </article>
                  ))}
                </>
              )}
            </section>
          </fieldset>
        )}
      </main>
    </>
  );
}
