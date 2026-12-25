import { handler } from "../_shared/dinner.js";
Deno.serve(handler("resend-request", (key: string) => Deno.env.get(key)));
