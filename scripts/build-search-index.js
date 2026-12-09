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

// The same ids the page gives each system, so a result opens the system's own page.
const { address, systemsFrom } = require("../assets/systems.js");

function entriesFrom(rows) {
  return systemsFrom(rows)
    .map(({ id, system_name: name, system_vendor: vendor, system_product: product, system_purpose: purpose }) => {
      // The vendor is not another name: "IST" should find the department before each system it made.
      return { k: "Software system", n: name, ...(product && product !== name ? { a: [product] } : {}), ...(vendor ? { w: `Software system, ${vendor}` } : {}), ...(purpose ? { d: purpose } : {}), h: address(id) };
    })
    .sort((a, b) => a.n.localeCompare(b.n, "en"));
}

function check(doc) {
  const problems = [];
  if (doc.base !== BASE) problems.push(`base is not ${BASE}`);
  if (!Array.isArray(doc.entries) || !doc.entries.length) problems.push("there are no entries");
  const addresses = new Set();
  for (const entry of doc.entries || []) {
    if (entry.k !== "Software system" || !entry.n || !/^\?system=[a-z0-9-]+$/.test(entry.h)) problems.push(`bad entry: ${JSON.stringify(entry)}`);
    if (addresses.has(entry.h)) problems.push(`listed twice: ${entry.n}`);
    addresses.add(entry.h);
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
