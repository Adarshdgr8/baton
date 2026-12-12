/* Prints the portal's #report page (all three companies) to one A4 PDF.
 * Usage: python -m baton.cli site --out docs && node scripts/build_report_pdf.js && python -m baton.cli site --out docs
 * Needs Node and Playwright with Chromium. Serves docs/ locally; nothing is sent anywhere else except the Google Fonts request in index.html. */
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const DOCS = path.join(ROOT, "docs"), OUT = path.join(ROOT, "report", "Baton_final_report.pdf");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".pdf": "application/pdf" };

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "index.html";
  const file = path.join(DOCS, rel);
  if (!file.startsWith(DOCS) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

server.listen(0, "127.0.0.1", async () => {
  const port = server.address().port;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1600 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ media: "print", reducedMotion: "reduce" });
    await page.goto(`http://127.0.0.1:${port}/#report`, { waitUntil: "networkidle" });
    await page.waitForSelector('body[data-ready="1"] .report');
    await page.evaluate(() => document.fonts.ready);
    if (errors.length) throw new Error("Page errors: " + errors.join("; "));
    await page.pdf({
      path: OUT, format: "A4", printBackground: true, preferCSSPageSize: true,
      displayHeaderFooter: true, headerTemplate: "<span></span>",
      footerTemplate: '<div style="width:100%;font:8px Helvetica,Arial,sans-serif;color:#777;padding:0 11mm;display:flex;justify-content:space-between"><span>Baton final report · IIM Lucknow DWO, Section B, Group 01 · AI-generated, not investment advice: use with caution and your own review</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
    });
    console.log("Wrote " + path.relative(ROOT, OUT));
  } finally { await browser.close(); server.close(); }
});
