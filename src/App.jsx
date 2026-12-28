import { useEffect, useState } from "react";
import { breakdown, inGroup } from "./report";
import Receipt from "./Receipt";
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
    [updated, stamp] = useState(null),
    [focus, start] = useState(false),
    [preview, show] = useState(null),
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
      stamp(new Date());
      show(null);
      pick(null);
      if (action !== "list")
        say(
          ["send", "resend"].includes(action)
            ? "Email accepted by provider."
            : action === "approve"
              ? "Approved."
              : action === "collect"
                ? "Payment recorded and registration approved."
              : action === "reject"
                ? "Registration rejected."
                : "Changes saved.",
        );
    } catch (e) {
      if (action !== "receipt") set(null);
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
  const summary = breakdown(rows);
  const total = summary[2];
  const count = (key) => rows.filter((r) => inGroup(r, key)).length;
  const visible = rows.filter(
    (r) =>
      inGroup(r, status) &&
      (meal === "all" || meal === r.meal) &&
      [r.student, r.mobile, r.email, r.reference, r.card]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const current = visible.find((r) => r.id === selected) || visible[0];
  const money = (n) => "₹" + n.toLocaleString("en-IN");
  function openGroup(key) {
    select("Registrations");
    filter(key);
    choose("all");
    search("");
    pick(null);
    show(null);
    start(key === "pending" || key === "unsent");
  }
  function details(r, q) {
    const used = r.dinner_passes?.used_at,
      mailed = r.dinner_passes?.dinner_mail_log?.length;
    const id = r.id;
    const ext = r.receipt_path?.split(".").pop().toLowerCase();
    const save = () => run("receipt", { id, ext });
    return (
      <div className="details">
        <div>
          <strong>{r.student}</strong>
          <p>{r.email}</p>
          <p>
            {r.category} · {r.mobile} · {r.meal}
          </p>
          <p>
            {r.card ? "Card " + r.card : "Non-subscriber"} · ₹{r.amount_inr} ·{" "}
            {r.status}
          </p>
          {r.pay_at_dinner && <p><b>{r.status === "approved" ? "Collected at dinner" : r.status === "pending" ? "Due at dinner" : "Pay at dinner · rejected"}</b></p>}
          {r.reference && (
            <p>
              UPI reference <b>{r.reference}</b>
            </p>
          )}
          {ext &&
            (["png", "jpeg", "jpg"].includes(ext) ? (
              preview === id ? (
                <Receipt key={id} id={id} ext={ext} download={save} />
              ) : (
                <button onClick={() => show(id)}>View receipt</button>
              )
            ) : (
              <button onClick={save}>
                Download receipt ({ext.toUpperCase()})
              </button>
            ))}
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
                {r.pay_at_dinner
                  ? " Collect ₹" + r.amount_inr + " before approving. Check for a previous payment first."
                  : r.amount_inr
                  ? " Verify the bank credit against the reference."
                  : ""}
              </p>
              <button
                className="primary"
                disabled={!canApprove}
                onClick={() =>
                  run(
                    r.pay_at_dinner ? "collect" : "approve",
                    { id, verified: true, collected: r.pay_at_dinner ? r.amount_inr : undefined },
                    r.pay_at_dinner
                      ? "Confirm you received ₹" + r.amount_inr + " from " + r.student + " and verified their details. Approve this meal?"
                      :
                    "Confirm identity and any applicable subscriber and bank checks for " +
                      r.student +
                      " (₹" +
                      r.amount_inr +
                      ") and approve without sending?",
                  )
                }
              >
                {r.pay_at_dinner ? "Received ₹" + r.amount_inr + " · Approve" : "Approve"}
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
          <div className="refresh">
            {updated && data && <small>Updated {date(updated)} IST</small>}
            <button disabled={busy} onClick={() => run()}>
              ↻ Refresh
            </button>
          </div>
        </div>
        <div role="status">{busy ? "Working…" : msg}</div>
        {data && (
          <fieldset disabled={busy}>
            <section className="stats" aria-label="Registration shortcuts">
              {[
                ["all", "Registrations", rows.length],
                ["pending", "Review pending", total.pending],
                ["approved", "Approved", total.approved],
                ["unsent", "Send emails", count("unsent")],
                ["used", "Checked in", total.served],
              ].map(([key, label, n]) => (
                <button
                  key={key}
                  aria-pressed={tab === "Registrations" && status === key}
                  onClick={() => openGroup(key)}
                >
                  {label}
                  <strong>{n}</strong>
                </button>
              ))}
            </section>
            <div className="summary">
              <span>
                Approved meals{" "}
                <b>
                  {summary[0].approved} veg · {summary[1].approved} non-veg
                </b>
              </span>
              <span>
                Approved amount <b>{money(total.amount)}</b>
              </span>
              <button aria-pressed={status === "due"} onClick={() => openGroup("due")}>
                Pay at dinner · {total.due} due · {money(total.outstanding)}
              </button>
              <button onClick={() => select("Statistics")}>
                View statistics →
              </button>
            </div>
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
              {[
                "Registrations",
                "Resend requests",
                "Statistics",
                "Event controls",
              ].map((t) => (
                <button
                  key={t}
                  aria-pressed={t === tab}
                  onClick={() => {
                    select(t);
                    show(null);
                  }}
                >
                  {t}
                  {t === "Resend requests" ? " (" + queue.length + ")" : ""}
                </button>
              ))}
            </nav>
            <section className="panel">
              {tab === "Registrations" ? (
                <>
                  <div className="tools">
                    <input
                      type="search"
                      aria-label="Search"
                      placeholder="Search name, mobile, email, card or UPI"
                      value={query}
                      onChange={(e) => {
                        search(e.target.value);
                        pick(null);
                        show(null);
                      }}
                    />
                    <select
                      aria-label="Status"
                      value={status}
                      onChange={(e) => {
                        filter(e.target.value);
                        start(false);
                        pick(null);
                        show(null);
                      }}
                    >
                      <option value="all">All statuses</option>
                      <option value="pending">Pending review</option>
                      <option value="due">Pay at dinner · unpaid</option>
                      <option value="approved">Approved</option>
                      <option value="unsent">
                        Approved · unsent ({count("unsent")})
                      </option>
                      <option value="sent">Pass sent</option>
                      <option value="used">Checked in</option>
                      <option value="rejected">Rejected</option>
                    </select>
                    <select
                      aria-label="Meal"
                      value={meal}
                      onChange={(e) => {
                        choose(e.target.value);
                        pick(null);
                        show(null);
                      }}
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
                  {["pending", "unsent"].includes(status) &&
                    visible.length > 0 && (
                      <div className="work">
                        <strong>
                          {visible.length}{" "}
                          {status === "pending" ? "to review" : "to send"}
                        </strong>
                        {focus && visible.length > 1 && (
                          <button
                            onClick={() => {
                              pick(
                                visible[
                                  (visible.indexOf(current) + 1) %
                                    visible.length
                                ].id,
                              );
                              show(null);
                            }}
                          >
                            Skip for now →
                          </button>
                        )}
                        <button
                          onClick={() => {
                            start(!focus);
                            pick(null);
                            show(null);
                          }}
                        >
                          {focus ? "Show list" : "Work one by one"}
                        </button>
                      </div>
                    )}
                  {!visible.length && (
                    <p className="empty">
                      {rows.length
                        ? focus && !query && meal === "all"
                          ? "Queue clear. No more records to process."
                          : "No matching records."
                        : "No registrations yet."}
                    </p>
                  )}
                  {focus
                    ? current && <div key={current.id}>{details(current)}</div>
                    : visible.map((r) => (
                        <div className="record" key={r.id}>
                          <button
                            className="row"
                            aria-expanded={selected === r.id}
                            onClick={() => {
                              pick(selected === r.id ? null : r.id);
                              show(null);
                            }}
                          >
                            <span>
                              <strong>{r.student}</strong>
                              <small>
                                {r.mobile} · {date(r.created_at)}
                              </small>
                            </span>
                            <span>{r.meal}</span>
                            <span>₹{r.amount_inr}</span>
                            <span className={r.status}>{inGroup(r, "due") ? "Due" : r.status}</span>
                            <span>
                              {r.dinner_passes?.used_at
                                ? "Used"
                                : r.dinner_passes?.dinner_mail_log?.length
                                  ? "Sent"
                                  : r.status === "approved"
                                    ? "Unsent"
                                    : r.status === "pending"
                                      ? (r.pay_at_dinner ? "Collect" : "Review")
                                      : "Details"}{" "}
                              ›
                            </span>
                          </button>
                          {selected === r.id && details(r)}
                        </div>
                      ))}
                </>
              ) : tab === "Statistics" ? (
                <>
                  <h2>Meal planning</h2>
                  <p>
                    Plan for approved meals plus unpaid dinner bookings. Only approved amounts count as collected.
                  </p>
                  <table>
                    <thead>
                      <tr>
                        <th>Measure</th>
                        {summary.map((x) => (
                          <th key={x.meal}>{x.meal}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ["Approved", "approved"],
                        ["Subscribers", "subscribers"],
                        ["Non-subscribers", "guests"],
                        ["Approved amount", "amount"],
                        ["Checked in", "served"],
                        ["Yet to check in", "left"],
                        ["Pay at dinner · unpaid", "due"],
                        ["Amount due at dinner", "outstanding"],
                        ["Approved + unpaid dinner bookings", "planned"],
                        ["Pending review", "pending"],
                      ].map(([label, key]) => (
                        <tr key={key}>
                          <th scope="row">{label}</th>
                          {summary.map((x) => (
                            <td key={x.meal}>
                              {key === "left"
                                ? x.approved - x.served
                                : key === "planned" ? x.approved + x.due
                                : key === "amount" || key === "outstanding"
                                  ? money(x.amount)
                                  : x[key]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <h2>Registration details</h2>
                  <div className="links">
                    {[
                      ["sent", "Pass sent"],
                      ["unsent", "Awaiting email"],
                      ["rejected", "Rejected"],
                    ].map(([key, label]) => (
                      <button key={key} onClick={() => openGroup(key)}>
                        {label} ({count(key)}) →
                      </button>
                    ))}
                  </div>
                  <p>
                    Pass sent counts each registration once, including any that
                    have checked in.
                  </p>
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
                          {q.mobile}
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
