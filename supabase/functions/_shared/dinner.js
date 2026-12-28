const event = "sau-2026-12-30";
const bucket = "dinner-receipts";
const max = 3145728;
const types = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};
const prices = {
  subscriber: { Veg: 0, "Non-veg": 50 },
  guest: { Veg: 80, "Non-veg": 150 },
};
const digest = async (s) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
function check(ok, status = 400) {
  if (!ok) throw status;
}
function field(x) {
  check(typeof x === "string");
  return x.trim();
}
function normalizeMobile(input) {
  const value = String(input ?? "")
    .trim()
    .replace(/[ ()-]/g, "");
  if (/^[6-9][0-9]{9}$/.test(value)) return "+91" + value;
  if (/^91[6-9][0-9]{9}$/.test(value)) return "+" + value;
  if (
    /^\+[1-9][0-9]{7,14}$/.test(value) &&
    (!value.startsWith("+91") || /^\+91[6-9][0-9]{9}$/.test(value))
  )
    return value;
  throw 400;
}
function contact(d) {
  const email = field(d.email).toLowerCase(),
    category = field(d.category),
    mobile = normalizeMobile(field(d.mobile));
  check(email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email));
  check(["UG", "PG", "PhD", "Staff"].includes(category));
  return { event, email, category, mobile };
}
async function receipt(file) {
  check(
    file instanceof File &&
      file.size >= 24 &&
      file.size <= max &&
      Object.hasOwn(types, file.type),
  );
  const bytes = new Uint8Array(await file.arrayBuffer());
  const at = (i, ...seq) => seq.every((x, j) => bytes[i + j] === x);
  const n = bytes.length;
  if (file.type === "image/png")
    check(
      at(0, 137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82) &&
        at(n - 8, 73, 69, 78, 68, 174, 66, 96, 130),
    );
  else if (file.type === "image/jpeg")
    check(at(0, 255, 216, 255) && at(n - 2, 255, 217));
  else {
    const decode = (b) => new TextDecoder().decode(b);
    check(
      /^%PDF-[12]\.\d/.test(decode(bytes.slice(0, 10))) &&
        /%%EOF\s*$/.test(decode(bytes.slice(-1024))),
    );
  }
  return {
    bytes,
    type: file.type,
    path: crypto.randomUUID() + "." + types[file.type],
  };
}
async function read(req, multipart) {
  const limit = multipart ? max + 16384 : 4096;
  check(
    req.body && Number(req.headers.get("content-length") || 0) <= limit,
    413,
  );
  const reader = req.body.getReader(),
    chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw 413;
    }
    chunks.push(value);
  }
  const ct = req.headers.get("content-type") || "";
  check(
    multipart
      ? /^multipart\/form-data;/i.test(ct)
      : /^application\/json(?:;|$)/i.test(ct),
    415,
  );
  const body = new Response(new Blob(chunks), {
    headers: { "content-type": ct },
  });
  try {
    if (!multipart) return await body.json();
    const form = await body.formData();
    const obj = Object.fromEntries(form);
    check(Object.keys(obj).length === Array.from(form.keys()).length);
    return obj;
  } catch {
    throw 400;
  }
}
export function handler(action, env, send = fetch) {
  const base = env("SUPABASE_URL"),
    secret = env("SUPABASE_SERVICE_ROLE_KEY");
  async function call(path, method = "GET", data, type = "application/json") {
    const res = await send(base + path, {
      method,
      headers: {
        apikey: secret,
        authorization: "Bearer " + secret,
        "content-type": type,
      },
      body:
        data === undefined
          ? undefined
          : type === "application/json"
            ? JSON.stringify(data)
            : data,
      signal: AbortSignal.timeout(12000),
      redirect: "error",
    });
    return res;
  }
  async function allow(scope, limit) {
    const p_hash = await digest(secret + "|" + action + "|" + scope);
    const r = await call("/rest/v1/rpc/dinner_allow", "POST", {
      p_hash,
      p_limit: limit,
    });
    check(r.ok, 503);
    check((await r.json()) === true, 429);
  }
  async function ensureBucket() {
    const url = "/storage/v1/bucket/";
    let r = await call(url + bucket);
    if (!r.ok) {
      await call(url, "POST", {
        id: bucket,
        name: bucket,
        public: false,
        file_size_limit: max,
        allowed_mime_types: Object.keys(types),
      });
      r = await call(url + bucket);
    }
    check(r.ok, 503);
    const b = await r.json();
    check(
      b.id === bucket &&
        b.public === false &&
        Number(b.file_size_limit) === max,
      503,
    );
  }
  let ready;
  return async (req) => {
    const origin = req.headers.get("origin");
    const headers = {
      "cache-control": "no-store",
      vary: "Origin",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "apikey, content-type",
    };
    const reply = (status, value = { accepted: false }) =>
      Response.json(value, { status, headers });
    if (origin) {
      if (!["https://saumess.in", "https://www.saumess.in"].includes(origin))
        return reply(403);
      headers["access-control-allow-origin"] = origin;
    }
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return reply(405);
    try {
      check(
        (await digest(req.headers.get("apikey") || "")) ===
          "d1f02216783b509a2f5ba3b89095305410c6d73e7ef74ef2fad574cf73d6a45d",
        401,
      );
      check(base && secret, 503);
      const register = action === "register";
      const ip =
        req.headers.get("cf-connecting-ip") ||
        req.headers.get("x-forwarded-for")?.split(",").at(-1).trim() ||
        "shared";
      if (action !== "status") await allow("ip:" + ip, register ? 200 : 60);
      const r = await call(
        "/rest/v1/dinner_events?event=eq." +
          event +
          "&select=registration_open,resend_requests_open,upi",
      );
      check(r.ok, 503);
      const [cfg] = await r.json();
      check(cfg, 503);
      if (cfg.registration_open && (register || action === "status")) {
        check(cfg.upi === "2581427620001972023@cnrb", 503);
      }
      if (register && !cfg.registration_open) {
        ready ??= ensureBucket().catch((e) => {
          ready = undefined;
          throw e;
        });
        await ready;
        return reply(403);
      }
      if (action === "resend-request" && !cfg.resend_requests_open)
        return reply(403);
      const d = await read(req, register);
      check(d?.event === event);
      if (action === "status")
        return reply(200, {
          event,
          registration_open: cfg.registration_open,
          resend_requests_open: cfg.resend_requests_open,
          prices,
          upi: cfg.registration_open ? cfg.upi : null,
        });
      const row = contact(d);
      await allow("email:" + row.email, 5);
      if (!register) {
        const result = await call(
          "/rest/v1/dinner_resend_requests",
          "POST",
          row,
        );
        check(result.ok || result.status === 409, 503);
        return reply(202, { accepted: true });
      }
      row.student = field(d.student);
      row.meal = field(d.meal);
      row.card = d.card === undefined ? null : field(d.card).toUpperCase();
      check(
        row.student.length >= 2 &&
          row.student.length <= 90 &&
          !/[\x00-\x1f]/.test(row.student),
      );
      check(
        ["Veg", "Non-veg"].includes(row.meal) &&
          (row.card === null || /^[A-Z0-9/-]{2,35}$/.test(row.card)),
      );
      const amount = prices[row.card ? "subscriber" : "guest"][row.meal];
      check(d.payment === undefined || d.payment === "at_dinner");
      if (d.payment === "at_dinner") {
        check(row.card !== null && amount > 0 && d.reference === undefined && d.receipt === undefined);
        row.pay_at_dinner = true;
      } else if (amount) {
        row.reference = field(d.reference).toUpperCase();
        check(/^[A-Z0-9]{8,35}$/.test(row.reference));
        const file = await receipt(d.receipt);
        await ensureBucket();
        row.receipt_path = file.path;
        const result = await call(
          "/storage/v1/object/" + bucket + "/" + file.path,
          "POST",
          file.bytes,
          file.type,
        );
        check(result.ok, 503);
      } else check(d.reference === undefined && d.receipt === undefined);
      const saved = await call("/rest/v1/dinner_registrations", "POST", row);
      if (!saved.ok) {
        // Avoid deleting a valid receipt after an ambiguous gateway timeout.
        if (
          row.receipt_path &&
          [400, 401, 403, 409, 422].includes(saved.status)
        ) {
          const removed = await call("/storage/v1/object/" + bucket, "DELETE", {
            prefixes: [row.receipt_path],
          });
          if (!removed.ok) console.error("Receipt cleanup required");
        }
        if (saved.status !== 409) throw 503;
        // Map only known unique indexes. Never return database messages or details.
        const failure = await saved.json().catch(() => null);
        if (failure?.code === "23505" && typeof failure.message === "string") {
          const match = /unique constraint "(dinner_(?:email|card|payment)_once)"/.exec(failure.message);
          const reason = {
            dinner_email_once: "duplicate_email",
            dinner_card_once: "duplicate_card",
            dinner_payment_once: "duplicate_payment",
          }[match?.[1]];
          if (reason) return reply(409, { accepted: false, reason });
        }
        throw 409;
      }
      return reply(201, { accepted: true });
    } catch (err) {
      return reply(typeof err === "number" ? err : 503);
    }
  };
}
