import { handler } from "../_shared/dinner.js";
Deno.serve(handler("register", (key: string) => Deno.env.get(key)));
