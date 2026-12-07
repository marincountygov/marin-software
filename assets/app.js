(() => {
  const API_URL = "https://data.marincounty.gov/resource/ihh2-e4ix.json?$limit=1000";
  const CACHE_KEY = "software-catalog-cache-v1";
  const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

  const resultsEl = document.getElementById("software-results");
  const countEl = document.getElementById("software-results-count");
  // The filter column is drawn by the shell from filters.json. This app supplies the departments (counted from the
  // rows) and does the matching; the column keeps the search, the choices, the address and the result message.
  const column = document.querySelector("[data-filter-column]");

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])
    );
  }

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

  function detailRow(label, value) {
    if (!value) return "";
    return `<dl class="mini-dl"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></dl>`;
  }

  // Each card's Copy and Share come from the shell's action buttons (<marin-actions context="card">). Copy link opens this page
  // filtered to the one system.
  function cardActions(name) {
    const link = `${window.location.origin}${window.location.pathname}?q=${encodeURIComponent(name)}`;
    return `<marin-actions context="card" item="${escapeHtml(name)}" url="${escapeHtml(link)}"></marin-actions>`;
  }

  // The rows on the page, in the order they are listed, so a list item and its row share an index.
  let shown = [];
  const sortGroup = document.getElementById("software-sort");

  function renderResults(rows) {
    const direction = sortGroup.value === "za" ? -1 : 1;
    const sorted = [...rows].sort((a, b) =>
      (a.system_name || "").localeCompare(b.system_name || "") * direction
    );
    shown = sorted;

    const departmentCounts = new Map();
    sorted.forEach((row) => {
      const department = (row.custodian_department || "").trim();
      if (!department) return;
      departmentCounts.set(department, (departmentCounts.get(department) || 0) + 1);
    });
    const departments = Array.from(departmentCounts.keys()).sort((a, b) => a.localeCompare(b));

    resultsEl.innerHTML = sorted
      .map((row) => {
        const department = (row.custodian_department || "").trim();
        return `
          <li class="app-card" data-search-item>
            <h3 class="software-card__name mm-card__title">${escapeHtml(row.system_name || "Unnamed system")}</h3>
            ${row.system_vendor ? `<p class="software-card__vendor mm-card__byline">${escapeHtml(row.system_vendor)}</p>` : ""}
            ${row.system_purpose ? `<p class="software-card__purpose mm-card__text">${escapeHtml(row.system_purpose)}</p>` : ""}
            <details class="software-card__details">
              <summary>More details</summary>
              ${detailRow("System / product", row.system_product)}
              ${detailRow("Data category", row.data_category)}
              ${detailRow("Custodian department", department)}
              ${detailRow("Data custodian", row.data_custodian)}
              ${detailRow("Collection frequency", row.data_collection_frequency)}
              ${detailRow("Update frequency", row.data_update_frequency)}
            </details>
            ${cardActions(row.system_name || "Unnamed system")}
          </li>
        `;
      })
      .join("");

    // The column is drawn once its own file has loaded, which can be before or after the rows arrive.
    const offer = () => {
      column.setOptions("department", departments.map((department) => ({ value: department, label: department, count: departmentCounts.get(department) })));
      applyFilter();
    };
    if (column.setOptions) offer();
    else column.addEventListener("marin-filter-ready", offer, { once: true });
  }

  // The column does the matching: filters.json names the row field the department looks at and the fields the search reads.
  function applyFilter() {
    if (!column?.setResults || !shown.length) return;
    const matching = new Set(column.filter(shown));
    Array.from(resultsEl.querySelectorAll("[data-search-item]")).forEach((item, index) => {
      item.hidden = !matching.has(shown[index]);
    });
    column.updateCounts(shown);
    column.setResults(matching.size, matching.size ? `${matching.size} of ${shown.length} software systems` : undefined);
  }
  column.addEventListener("marin-filter-change", applyFilter);
  // The shell's Sort buttons. There are two orders by name, so a change turns the list and its rows around together.
  sortGroup.addEventListener("marin-sort", () => {
    const list = document.getElementById("software-results");
    list.append(...[...list.children].reverse());
    shown = [...shown].reverse();
  });

  function showError(message) {
    countEl.textContent = message;
  }

  const cached = readCache(false);
  if (cached) {
    renderResults(cached);
  } else {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    fetch(API_URL, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("bad response"))))
      .then((rows) => {
        writeCache(rows);
        renderResults(rows);
      })
      .catch(() => {
        const stale = readCache(true);
        if (stale) {
          renderResults(stale);
        } else {
          showError("Could not load the software catalog right now. Try reloading the page.");
        }
      })
      .finally(() => clearTimeout(timeout));
  }
})();
