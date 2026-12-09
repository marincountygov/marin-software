/* The County's catalog of enterprise software, from public County open data.
   The shell draws the cards (marinCards) and a system's page (?system=) (marinRecordPage). */
(() => {
  "use strict";
  const Core = window.MarinSoftware;
  const API_URL = "https://data.marincounty.gov/resource/ihh2-e4ix.json?$limit=1000";
  const SOURCE = { text: "Catalog of Enterprise Software SB272, Marin County open data", href: "https://data.marincounty.gov/d/ihh2-e4ix" };
  const CACHE_KEY = "software-catalog-cache-v1";
  const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
  const $ = (id) => document.getElementById(id);
  const list = $("software-list");
  const page = $("software-page");
  const sortGroup = $("software-sort");
  // The filter column is drawn by the shell from filters.json. This app supplies the departments (counted from the
  // rows); the column keeps the search, the choices, the address and the result message.
  const column = document.querySelector("[data-filter-column]");
  let systems = [];
  let drawn = false; // the list on the page matches the filters and the sort

  function readCache(ignoreTtl) {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.rows) || typeof parsed.fetchedAt !== "number") return null;
      if (!ignoreTtl && Date.now() - parsed.fetchedAt > CACHE_TTL_MS) return null;
      return parsed.rows;
    } catch {
      return null;
    }
  }

  function writeCache(rows) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ rows, fetchedAt: Date.now() }));
    } catch {
      // Storage full or unavailable — refetching next load is fine.
    }
  }

  const cardOf = (system) => ({
    id: system.id,
    name: system.system_name,
    href: Core.address(system.id),
    detail: system.system_vendor,
    text: system.system_purpose,
  });

  // What is on a system's page; the shell draws it.
  const pageOf = (system) => ({
    name: system.system_name,
    facts: [
      ["Vendor", system.system_vendor],
      ["System / product", system.system_product],
      ["Purpose", system.system_purpose],
      ["Data category", system.data_category],
      ["Custodian department", system.custodian_department],
      ["Data custodian", system.data_custodian],
      ["Collection frequency", system.data_collection_frequency],
      ["Update frequency", system.data_update_frequency],
    ],
    source: SOURCE,
    fileName: `marin-software-${system.id}`,
  });

  // The column does the matching: filters.json names the row field the department looks at and the fields the search reads.
  function drawList() {
    drawn = Boolean(column?.setResults) && systems.length > 0 && !list.hidden;
    if (!drawn) return; // a system's page is on show, or the column is not ready: the list is drawn when it is
    const direction = sortGroup.value === "za" ? -1 : 1;
    const matching = column.filter(systems).sort((a, b) => a.system_name.localeCompare(b.system_name) * direction);
    $("software-results").innerHTML = window.marinCards(matching.map(cardOf));
    column.updateCounts(systems);
    column.setResults(matching.length, matching.length ? `${matching.length} of ${systems.length} software systems` : undefined);
  }

  function offerDepartments() {
    const counts = new Map();
    systems.forEach(({ custodian_department: department }) => {
      if (department) counts.set(department, (counts.get(department) || 0) + 1);
    });
    const departments = [...counts.keys()].sort((a, b) => a.localeCompare(b));
    column.setOptions("department", departments.map((department) => ({ value: department, label: department, count: counts.get(department) })));
    drawList();
  }

  function show(rows) {
    systems = Core.systemsFrom(rows);
    $("software-loading").hidden = true;
    // The column is drawn once its own file has loaded, which can be before or after the rows arrive.
    if (column.setOptions) offerDepartments();
    else column.addEventListener("marin-filter-ready", offerDepartments, { once: true });
    // The list stays as it was behind a page, so Back finds the same cards; it is drawn here only when the visit began on a page.
    page.addEventListener("marin-record-page", (event) => {
      if (event.detail.id === null && !drawn) drawList();
    });
    window.marinRecordPage({
      list,
      page,
      param: "system",
      noun: ["software system", "software systems"],
      find: (id) => systems.find((system) => system.id === id),
      draw: pageOf,
    });
  }

  function showError() {
    const message = "Could not load the software catalog right now. Try reloading the page.";
    $("software-results-count").textContent = message;
    $("software-loading").textContent = message; // what shows when the visit began on a system's page
  }

  function load() {
    const cached = readCache(false);
    if (cached) {
      show(cached);
      return;
    }
    $("software-loading").hidden = !list.hidden; // the list has its own line
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    fetch(API_URL, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("bad response"))))
      .then((rows) => {
        writeCache(rows);
        return rows;
      })
      .catch(() => readCache(true))
      .then((rows) => (rows ? show(rows) : showError()))
      .finally(() => clearTimeout(timeout));
  }

  column.addEventListener("marin-filter-change", drawList);
  sortGroup.addEventListener("marin-sort", drawList);

  // A link to a system does not show the list while the rows load.
  list.hidden = new URLSearchParams(window.location.search).has("system");
  // The shell draws the header first: the page of a system changes the header's h1.
  if (document.readyState === "complete") load();
  else document.addEventListener("DOMContentLoaded", load, { once: true });
})();
