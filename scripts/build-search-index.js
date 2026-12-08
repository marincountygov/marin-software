#!/usr/bin/env node
// Writes search-index.json: every software system in the County's dataset, for MarinOS search (marin-os reads it through the
// "searchIndex" of this app in its catalog.json). The page itself reads the live dataset, not this file.
//
// An entry is { k kind, n name, a other name (the product), w what it is (with its vendor), d purpose, h address under `base` }.
//
//   node scripts/build-search-index.js           read the dataset and write the file
//   node scripts/build-search-index.js --check   check the saved file, without the network
const fs = require("node:fs");
const path = require("node:path");
const FILE = path.join(__dirname, "..", "search-index.json");
const BASE = "https://marincountygov.github.io/marin-software/";
// The address the page reads, so the two cannot differ.
const API_URL = fs.readFileSync(path.join(__dirname, "..", "assets", "app.js"), "utf8").match(/const API_URL = "([^"]+)"/)[1];
const LIMIT = Number(new URL(API_URL).searchParams.get("$limit"));

// Opens the page with the name in its search box, like a card's Share link.
const address = (name) => `?q=${encodeURIComponent(name)}`;

const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();

function entriesFrom(rows) {
  return rows
    .map((row) => {
      const name = clean(row.system_name);
      const vendor = clean(row.system_vendor);
      const product = clean(row.system_product);
      const purpose = clean(row.system_purpose);
      // The vendor is not another name: "IST" should find the department before each system it made.
      return { k: "Software system", n: name, ...(product && product !== name ? { a: [product] } : {}), ...(vendor ? { w: `Software system, ${vendor}` } : {}), ...(purpose ? { d: purpose } : {}), h: address(name) };
    })
    .filter((entry) => entry.n)
    .sort((a, b) => a.n.localeCompare(b.n, "en"));
}

function check(doc) {
  const problems = [];
  if (doc.base !== BASE) problems.push(`base is not ${BASE}`);
  if (!Array.isArray(doc.entries) || !doc.entries.length) problems.push("there are no entries");
  const names = new Set();
  for (const entry of doc.entries || []) {
    if (entry.k !== "Software system" || !entry.n || entry.h !== address(entry.n)) problems.push(`bad entry: ${JSON.stringify(entry)}`);
    if (names.has(entry.n)) problems.push(`listed twice: ${entry.n}`);
    names.add(entry.n);
  }
  return problems;
}

async function read() {
  const response = await fetch(API_URL, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`The dataset answered ${response.status}`);
  const rows = await response.json();
  if (rows.length >= LIMIT) throw new Error(`The dataset has reached the ${LIMIT} rows this app reads`);
  return rows;
}

async function main() {
  const checking = process.argv.includes("--check");
  const doc = checking
    ? JSON.parse(fs.readFileSync(FILE, "utf8"))
    : { schemaVersion: "1.0.0", title: "Marin Software search list", base: BASE, entries: entriesFrom(await read()) };
  const problems = check(doc);
  if (problems.length) throw new Error(`search-index.json has problems:\n  - ${problems.join("\n  - ")}`);
  if (!checking) fs.writeFileSync(FILE, `${JSON.stringify(doc, null, 1)}\n`);
  console.log(`${checking ? "ok:" : "wrote"} search-index.json: ${doc.entries.length} entries`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
