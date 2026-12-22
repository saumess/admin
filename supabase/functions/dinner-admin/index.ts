import qr from "npm:qrcode-generator@1.4.4";
import { admin } from "./handler.js";
Deno.serve(admin((name: string) => Deno.env.get(name), qr));
