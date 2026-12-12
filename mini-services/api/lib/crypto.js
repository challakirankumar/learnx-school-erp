import { createHash } from "crypto";
export function hash(p) { return createHash("sha256").update(String(p)).digest("hex"); }
