const event = "sau-2026-12-30";
const bytes = (s) => new TextEncoder().encode(s);
const hex = (b) =>
  Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, "0")).join(
    "",
  );
export async function pass(secret, id) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const token =
    "SAU1." +
    hex(await crypto.subtle.sign("HMAC", key, bytes(event + ":" + id)));
  return {
    token,
    hash: hex(await crypto.subtle.digest("SHA-256", bytes(token))),
  };
}
function requireThat(ok, code = 400) {
  if (!ok) throw code;
}
export const matches = (q, r) =>
  q.email === r.email &&
  Boolean(r.mobile) &&
  q.mobile === r.mobile &&
  q.category === r.category &&
  r.status !== "rejected";
export function admin(env, qr, send = fetch) {
  const base = env("SUPABASE_URL"),
    key = env("SUPABASE_SERVICE_ROLE_KEY"),
    seed = env("DINNER_PASS_SECRET"),
    mail = env("RESEND_API_KEY"),
    from = env("DINNER_FROM");
  const canApprove = Boolean(seed && seed.length >= 32),
    canMail = Boolean(canApprove && mail && from);
  const allowedOrigins = new Set([
    (env("DINNER_ADMIN_ORIGIN") || "https://admin.saumess.in")
      .trim()
      .replace(/\/+$/, ""),
    "https://feature-dinner-admin-2026.admin-9aj.pages.dev",
  ]);
  return async (req) => {
    const origin = req.headers.get("origin");
    const headers = {
      "cache-control": "no-store",
      "access-control-allow-headers":
        "authorization,apikey,content-type,x-client-info",
      "access-control-allow-methods": "POST, OPTIONS",
      vary: "Origin",
    };
    function reply(body, status = 200) {
      return Response.json(body, { status, headers });
    }
    if (origin && !allowedOrigins.has(origin)) return reply({}, 403);
    if (origin) headers["access-control-allow-origin"] = origin;
    if (req.method === "OPTIONS")
      return new Response(null, { headers, status: 204 });
    try {
      requireThat(req.method === "POST", 405);
      const auth = req.headers.get("authorization");
      requireThat(auth?.startsWith("Bearer "), 401);
      const user = await send(base + "/auth/v1/user", {
        headers: { apikey: key, authorization: auth },
      });
      requireThat(user.ok, 401);
      const actor = (await user.json()).id;
      const uuid = (x) =>
        typeof x === "string" &&
        /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
      requireThat(uuid(actor), 401);
      async function db(path, body) {
        const r = await send(base + "/rest/v1/" + path, {
          method: body ? "POST" : "GET",
          headers: {
            apikey: key,
            authorization: "Bearer " + key,
            "content-type": "application/json",
          },
          body: body ? JSON.stringify(body) : undefined,
        });
        requireThat(r.ok, r.status === 409 ? 409 : 503);
        return r.json();
      }
      const operator = await db(
        "dinner_operators?select=role,active&user_id=eq." + actor,
      );
      requireThat(operator[0]?.role === "admin" && operator[0].active, 403);
      requireThat(Number(req.headers.get("content-length") || 0) < 2048, 413);
      const { action, id, request, open, verified } = await req.json();
      const change = async (name, values) =>
        requireThat(
          await db("rpc/dinner_admin_action", {
            p_actor: actor,
            p_event: event,
            p_action: name,
            ...values,
          }),
          409,
        );
      const filter = "event=eq." + event;
      const reg = "dinner_registrations?" + filter;
      const requests =
        "dinner_resend_requests?" + filter + "&handled_at=is.null";
      async function all(path) {
        const rows = [];
        for (;;) {
          const page = await db(path + "&limit=500&offset=" + rows.length);
          rows.push(...page);
          if (page.length < 500) return rows;
        }
      }
      if (action === "list") {
        const [[config], rows, queue] = await Promise.all([
          db("dinner_events?" + filter),
          all(
            reg +
              "&select=*,dinner_passes(used_at,dinner_mail_log(sent_at))&order=created_at.desc,id",
          ),
          all(requests + "&order=created_at,id"),
        ]);
        const midnight = new Date().toISOString().slice(0, 10) + "T00:00:00Z";
        const sentToday = rows.reduce(
          (count, row) =>
            count +
            (row.dinner_passes?.dinner_mail_log || []).filter(
              (log) => Date.parse(log.sent_at) >= Date.parse(midnight),
            ).length,
          0,
        );
        return reply({ config, rows, queue, canMail, canApprove, sentToday });
      }
      if (["registration", "scanning", "resends"].includes(action)) {
        requireThat(typeof open === "boolean");
        if (open) requireThat(action === "scanning" || canMail, 409);
        await change(action, { p_open: open });
        return reply({ ok: true });
      }
      if (action === "dismiss") {
        requireThat(uuid(request));
        await change("dismiss", { p_request: request });
        return reply({ ok: true });
      }
      requireThat(uuid(id));
      const [r] = await db(reg + "&id=eq." + id);
      requireThat(r, 404);
      if (action === "receipt") {
        requireThat(r.receipt_path, 404);
        const file = await send(
          base +
            "/storage/v1/object/authenticated/dinner-receipts/" +
            r.receipt_path,
          { headers: { apikey: key, authorization: "Bearer " + key } },
        );
        requireThat(file.ok, 404);
        return new Response(file.body, {
          headers: {
            ...headers,
            "Content-Type": "application/octet-stream",
            "Content-Disposition":
              'attachment; filename="receipt.' +
              r.receipt_path.split(".").pop() +
              '"',
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
      if (action === "approve" || action === "reject") {
        const yes = action === "approve";
        requireThat(
          r.status === "pending" && (!yes || (canApprove && verified === true)),
          409,
        );
        requireThat(
          await db("rpc/dinner_review", {
            p_registration: id,
            p_actor: actor,
            p_approve: yes,
            p_hash: yes ? (await pass(seed, id)).hash : null,
          }),
          409,
        );
        return reply({ ok: true });
      }
      requireThat(action === "send" || action === "resend");
      requireThat(canMail && r.status === "approved", 409);
      if (action === "resend") {
        requireThat(uuid(request));
        const [q] = await db(requests + "&id=eq." + request);
        requireThat(q && matches(q, r), 409);
      } else requireThat(!request);
      const history = await db(
        "dinner_mail_log?registration_id=eq." + id + "&select=request_id",
      );
      requireThat(
        action === "send"
          ? history.length === 0
          : history.length > 0 &&
              !history.some((x) => x.request_id === request),
        409,
      );
      const { token, hash } = await pass(seed, id);
      const [ticket] = await db("dinner_passes?registration_id=eq." + id);
      requireThat(ticket && ticket.token_hash === hash && !ticket.used_at, 409);
      const image = qr(0, "M");
      image.addData(token);
      image.make();
      const meal = r.meal === "Veg" ? "Vegetarian" : "Non-Vegetarian";

      const studentName = String(r.student || "Student")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

      const sent = await send("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: "Bearer " + mail,
          "content-type": "application/json",
          "Idempotency-Key": "dinner/" + (request || id),
        },
        body: JSON.stringify({
          from,
          to: [r.email],
          reply_to: "saumessmanagement@gmail.com",

          subject: "Special Dinner Pass | SAU Mess – 30 December 2026",

          text: `Dear ${r.student || "Student"},
    
    Your dinner pass is attached to this email. Please present the QR code at the respective food counter and carry your university ID for verification. 
    NOTE: Each QR code is valid for one-time use only. Kindly do not share it with anyone.
    Regards,
   Mess Committee 2026–27
  

   SAU Mess Website: https://saumess.in
   Share Feedback: https://saumess.in/feedback
   Contact Us : saumessmanagement@gmail.com`,

          html: `
      <div style="font-family:Arial,sans-serif;
                  font-size:14px;
                  line-height:1.6;
                  color:#000000;">

        <p>Dear ${studentName},</p>

      

        <p>
          Your dinner pass is attached to this email. Please present the QR code at the respective food counter and carry your university ID for verification. 
        </p>

        <p>
          <strong> NOTE: Each QR code is valid for one-time use only.</strong>
          Kindly do not share it with anyone.
        </p>

        <p>
          Regards,<br>
          <strong>Mess Committee 2026–27</strong><br>
          
        </p>

        <p>
          <a href="https://saumess.in">SAU Mess Website</a>
          &nbsp;|&nbsp;
          <a href="https://saumess.in/feedback">Share Feedback</a>
          &nbsp;|&nbsp;
          <a href="mailto:saumessmanagement@gmail.com">Contact Us</a>
        </p>

      </div>
    `,

          attachments: [
            {
              filename: "SAU-Mess-Dinner-Pass.gif",
              content: image.createDataURL(8, 32).split(",")[1],
            },
          ],
        }),
      });
      if (sent.status === 429)
        return reply({ ok: false, reason: "provider_limit" }, 429);
      requireThat(sent.ok, 502);
      const provider = (await sent.json()).id;
      requireThat(provider, 502);
      await change("log", {
        p_id: id,
        p_request: request || null,
        p_provider: provider,
      });
      return reply({ ok: true });
    } catch (e) {
      return reply({ ok: false }, typeof e === "number" ? e : 503);
    }
  };
}
