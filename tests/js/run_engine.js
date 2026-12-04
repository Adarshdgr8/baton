// Usage: node run_engine.js <engine.js> <codebook.json> <cases.json>  -> prints results JSON
const [engPath, cfgPath, casesPath] = process.argv.slice(2);
const E = require(require("path").resolve(engPath));
const fs = require("fs");
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
const cases = JSON.parse(fs.readFileSync(casesPath, "utf8"));
process.stdout.write(JSON.stringify(cases.map((c) => E.runCase(c, cfg))));
