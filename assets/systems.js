/* What a row of the County's software catalog is, for the page (assets/app.js) and the MarinOS search list (scripts/build-search-index.js).
   No DOM access, so both can load this file. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MarinSoftware = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const slug = (value) => clean(value).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  /** The named systems, each with its permanent id. The dataset has no id column, and the data portal gives every row a new id each
   * time the County publishes it, so the id is the system's name ("arcgis-enterprise"). Two systems with one name add their vendor. */
  function systemsFrom(rows) {
    const named = rows
      .map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, clean(value)])))
      .filter((row) => slug(row.system_name));
    const uses = new Map();
    named.forEach((row) => uses.set(slug(row.system_name), (uses.get(slug(row.system_name)) || 0) + 1));
    return named.map((row) => ({ ...row, id: slug(uses.get(slug(row.system_name)) > 1 ? `${row.system_name} ${row.system_vendor || ""}` : row.system_name) }));
  }

  return { clean, systemsFrom, address: (id) => `?system=${encodeURIComponent(id)}` };
});
