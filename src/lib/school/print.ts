"use client";
// Print helper — opens a clean window containing ONLY the document HTML and prints it.
// Used for transcripts, progress reports and server-rendered accounting documents
// ("show just the document, nothing else").
//
// PRINT STANDARD (user requirement): the injected base CSS sets @page margin 0 so
// the browser's own header/footer strip ("01/11/2026, 19:33 LearnX — Silver Oak
// High School, https://schoolerp.space-z.ai") is NEVER printed. The document HTML
// carries its own margins/letterhead instead.
const PRINT_BASE_CSS = `
  <style>
    @page { size: A4; margin: 0; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
    .lx-doc-page { width: 794px; max-width: 100%; background: #fff; }
    .lx-doc-page + .lx-doc-page { break-before: page; page-break-before: always; }
    .lx-doc-break { break-before: page; page-break-before: always; }
    .lx-doc-noprint { display: none !important; }
    @media screen { body { padding: 24px; } .lx-doc-page { margin: 0 auto 24px; box-shadow: 0 10px 30px rgba(23,43,85,.16); } }
  </style>`;

export function printDocumentHtml(html: string, title = "Document") {
  const w = window.open("", "_blank", "width=1100,height=800");
  if (!w) {
    alert("Please allow pop-ups to print this document.");
    return;
  }
  const withBase = html.includes("<base")
    ? html
    : html.replace("<head>", `<head><base href="${window.location.origin}/">`);
  // Inject the print standard CSS right after <head> (or prepend a head if absent)
  // so the document's own styles always win where they overlap.
  const withCss = /<head[^>]*>/i.test(withBase)
    ? withBase.replace(/<head[^>]*>/i, (m) => m + PRINT_BASE_CSS)
    : PRINT_BASE_CSS + withBase;
  w.document.open();
  w.document.write(withCss);
  w.document.close();
  w.document.title = title;
  // wait for fonts/images then print
  setTimeout(() => {
    try {
      w.focus();
      w.print();
    } catch {
      /* user can print manually */
    }
  }, 900);
}

/** Fetch a PDF/HTML from an API path with auth and trigger browser print of the HTML variant. */
export async function printFromUrl(htmlPath: string, title: string) {
  const token = localStorage.getItem("learnx_token");
  // Callers pass paths that already start with "/api/…"; strip that prefix so we
  // never build "/api/api/…" (a 404 that surfaces as "Failed to load document
  // for printing"). Bare "/route" paths keep working unchanged.
  const path = htmlPath.startsWith("/api/") ? htmlPath.slice(4) : htmlPath;
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`/api${path}${sep}XTransformPort=3001`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Failed to load document for printing");
  const html = await res.text();
  printDocumentHtml(html, title);
}

/** Download a file from an API endpoint (streams with auth headers). */
export async function downloadFromUrl(path: string, port = 3001, filename?: string) {
  const token = localStorage.getItem("learnx_token");
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`/api${path}${sep}XTransformPort=${port}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Download failed");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || "download";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
