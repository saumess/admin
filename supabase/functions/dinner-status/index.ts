import { handler } from "../_shared/dinner.js";
Deno.serve(handler("status", (key: string) => Deno.env.get(key)));
