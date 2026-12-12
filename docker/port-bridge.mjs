// Forwards extra TCP ports to the web server's $PORT inside the container, so a
// platform domain pointed at 3000 or 8080 works whichever port the host assigned
// (e.g. Railway injects PORT=8080 while a domain may target 3000).
import net from "node:net";

const target = Number(process.env.PORT || 3000);
const extra = (process.env.LEARNX_EXTRA_PORTS || "3000,8080")
  .split(",")
  .map((p) => Number(p.trim()))
  .filter((p) => p && p !== target);

for (const port of extra) {
  net
    .createServer((client) => {
      const upstream = net.connect(target, "127.0.0.1");
      client.pipe(upstream).pipe(client);
      const close = () => { client.destroy(); upstream.destroy(); };
      client.on("error", close);
      upstream.on("error", close);
    })
    .on("error", (e) => console.warn(`[port-bridge] :${port} not available (${e.code})`))
    .listen(port, "0.0.0.0", () => console.log(`[port-bridge] :${port} → :${target}`));
}
