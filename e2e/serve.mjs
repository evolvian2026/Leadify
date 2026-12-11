// Serves the static export the way GitHub Pages does: under a base path, with
// folder URLs answered by their index.html and a 404.html for anything else.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const root = new URL("../out/", import.meta.url).pathname;
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const port = Number(process.env.PORT ?? 4173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

async function file(path) {
  try {
    const s = await stat(path);
    return s.isDirectory() ? file(join(path, "index.html")) : path;
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (base && url === "/") {
    res.writeHead(302, { location: `${base}/` }).end();
    return;
  }
  const rel = base && url.startsWith(base) ? url.slice(base.length) : url;
  const path = (base && !url.startsWith(base)) ? null : await file(join(root, normalize(rel)));
  const found = path?.startsWith(root) ? path : null;
  const target = found ?? join(root, "404.html");
  try {
    const body = await readFile(target);
    res.writeHead(found ? 200 : 404, { "content-type": types[extname(target)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, () => console.log(`Serving out/ at http://localhost:${port}${base}/`));
