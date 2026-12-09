#!/usr/bin/env python3
"""Browser test of Marin Software's search, filter column, cards and each system's page with a made-up feed.

Never sends requests to the live public service. Needs Playwright for Python and Chromium.
Run: python3 tests/browser_software.py
"""
from __future__ import annotations

import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FEED = [
    {"system_name": "Permit Tracker", "system_vendor": "Acme Civic", "system_purpose": "Track building permits", "custodian_department": "Community Development Agency"},
    {"system_name": "Ledger Pro", "system_vendor": "Books Inc", "system_purpose": "General ledger", "system_product": "Ledger Suite", "data_category": "Accounts", "data_custodian": "Finance IT", "data_collection_frequency": "Daily", "data_update_frequency": "Weekly", "custodian_department": "Department of Finance"},
    {"system_name": "Payroll Plus", "system_vendor": "Books Inc", "system_purpose": "Payroll", "custodian_department": "Department of Finance"},
    {"system_name": "Case Notes", "system_vendor": "Helpful Co", "system_purpose": "Client case notes", "custodian_department": "Health and Human Services"},
    {"system_name": "=Danger() <script>x</script>", "system_vendor": "Evil Corp", "system_purpose": "Hostile text", "custodian_department": ""},
]
PANEL = "#software-filter-panel"


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def titles(page):
    return page.locator("#software-results > li:visible .app-card__title").all_inner_texts()


def run(browser, base):
    import json

    context = browser.new_context(bypass_csp=True, viewport={"width": 1200, "height": 900})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("https://data.marincounty.gov/**", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(FEED)))
    page.goto(base)
    page.wait_for_function('document.getElementById("software-results-count").textContent === "5 of 5 software systems"')

    # The column comes from filters.json: the words are the file's, and nothing is hand-written in the page.
    require(page.inner_text(f"{PANEL}-title") == "Filter" and page.inner_text(f"{PANEL} .search-input-field label") == "Search", "Title and search label")
    require(page.evaluate(f"document.querySelectorAll('{PANEL} [placeholder]').length") == 0, "No placeholders")
    require(page.inner_text("#department-facet legend") == "Departments" and page.inner_text("#department-summary") == "All departments", "Group name and All text")
    options = page.eval_on_selector_all("#department-options li", "els => els.map(e => e.textContent.trim())")
    require([o.split("(")[0].strip() for o in options] == ["Community Development Agency", "Department of Finance", "Health and Human Services"], f"Departments are counted from the feed: {options}")
    require(page.locator("#software-results script").count() == 0, "Untrusted text stays text")

    # Search, address, and Reset.
    page.fill("#software-search-input", "ledger")
    page.wait_for_function('document.getElementById("software-results-count").textContent === "1 of 5 software systems"')
    require(titles(page) == ["Ledger Pro"] and "q=ledger" in page.url, "Search filters and reaches the address")
    page.click(f"{PANEL} .action-button")
    require(len(titles(page)) == 5 and "q=" not in page.url, "Reset restores the list and clears the address")

    # A department choice.
    page.click("#department-summary")
    page.check("#department-options input[value='Department of Finance']")
    page.wait_for_function('document.getElementById("software-results-count").textContent === "2 of 5 software systems"')
    require(titles(page) == ["Ledger Pro", "Payroll Plus"] and page.inner_text("#department-summary") == "1 selected", "A department filters, and the summary counts it")

    # Nothing matches: it says so, and the only Reset is in the filter column.
    page.fill("#software-search-input", "zzzz")
    page.wait_for_function('document.getElementById("software-results-count").textContent.startsWith("No results.")')
    require(page.locator("#software-results-count button").count() == 0, "No Reset button outside the filter column")
    page.click(f"{PANEL} [aria-label='Reset filters']")
    page.wait_for_function('document.getElementById("software-results-count").textContent.includes("5 of 5 software systems")')

    # A card: its name opens the system's page, with no accordion and no Compare.
    card = page.locator('[data-card="ledger-pro"]')
    require([line for line in card.inner_text().split("\n") if line][:3] == ["Ledger Pro", "Books Inc", "General ledger"], f"A card's words: {card.inner_text()!r}")
    require(card.locator("[data-marin-action]").evaluate_all("els => els.map(e => e.dataset.marinAction)") == ["copy", "share"], "A card's buttons")
    require(page.locator("#software-results details").count() == 0, "Nothing opens in place")
    page.click("#software-sort [aria-label='Name, Z to A']")
    require(titles(page)[0] == "Permit Tracker" and len(titles(page)) == 5, f"Z to A: {titles(page)}")

    # The page has everything the accordion had; Back returns to the same list and card.
    page.fill("#software-search-input", "books")
    page.wait_for_function('document.getElementById("software-results-count").textContent === "2 of 5 software systems"')
    before = page.url
    card.locator("h3 a").click()
    page.wait_for_selector("#software-page h1")
    page.wait_for_function("document.activeElement.localName === 'h1'")
    require(page.url == f"{base}?system=ledger-pro" and page.title() == "Ledger Pro | Marin Software", f"The address and title: {page.url}, {page.title()}")
    require(page.locator("h1").all_inner_texts() == ["Ledger Pro"], "One h1, the system's name")
    facts = page.locator("#software-page dl.details > *").all_inner_texts()
    require(facts == ["Vendor", "Books Inc", "System / product", "Ledger Suite", "Purpose", "General ledger", "Data category", "Accounts", "Custodian department",
                      "Department of Finance", "Data custodian", "Finance IT", "Collection frequency", "Daily", "Update frequency", "Weekly"], f"The facts: {facts}")
    require(page.locator("#software-page section").last.locator("a").get_attribute("href") == "https://data.marincounty.gov/d/ihh2-e4ix", "The source is last")
    page.go_back()
    page.wait_for_function("document.activeElement.textContent === 'Ledger Pro' && document.activeElement.localName === 'a'")
    require(page.url == before and titles(page) == ["Payroll Plus", "Ledger Pro"], f"Back keeps the search and the sort: {titles(page)}")

    # A link to a system opens it, its Back link draws the list, hostile text has a plain address, and an unknown one says so.
    page.goto(base + "?system=danger-script-x-script")
    page.wait_for_selector("#software-page h1")
    require(page.inner_text("#software-page h1") == FEED[4]["system_name"] and not page.is_visible("#software-list"), "A link opens a system")
    page.goto(base + "?system=nothing")
    page.wait_for_selector("#software-page [role=alert]")
    require(page.inner_text("#software-page [role=alert]") == "This software system is not in the list. All software systems", "An unknown system says so")

    # 320 px and 200% text, with letters a little wide: fonts are wider on some systems.
    page.set_viewport_size({"width": 320, "height": 800})
    for query, ready in (("", "[data-card]"), ("?system=ledger-pro", "#software-page h1"), ("?system=nothing", "#software-page [role=alert]")):
        page.goto(base + query)
        page.wait_for_selector(ready)
        for size in ("100%", "200%"):
            page.evaluate("(size) => { document.documentElement.style.fontSize = size; document.body.style.letterSpacing = '0.05em'; }", size)
            require(page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{query or 'The list'} scrolls sideways at 320 px, {size} text")
    page.set_viewport_size({"width": 1200, "height": 900})

    # A link restores search and choice.
    page.goto(base + "?q=payroll&department=Department+of+Finance")
    page.wait_for_function('document.getElementById("software-results-count").textContent === "1 of 5 software systems"')
    require(titles(page) == ["Payroll Plus"] and page.input_value("#software-search-input") == "payroll", "The address restores the search")
    require(page.locator("#department-options input[value='Department of Finance']").is_checked(), "The address restores the department")

    # Narrow screens: the column starts closed and nothing scrolls sideways.
    page.set_viewport_size({"width": 360, "height": 800})
    page.goto(base)
    page.wait_for_function('document.getElementById("software-results-count").textContent === "5 of 5 software systems"')
    require(page.get_attribute(f"{PANEL}-toggle", "aria-expanded") == "false", "Narrow screens start closed")
    require(not page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"), "No sideways scrolling at 360 px")

    # A feed that fails shows the app's own message.
    page.set_viewport_size({"width": 1200, "height": 900})
    page.evaluate("localStorage.clear()")
    page.unroute("https://data.marincounty.gov/**")
    page.route("https://data.marincounty.gov/**", lambda r: r.fulfill(status=500, body="no"))
    page.goto(base)
    page.wait_for_function('document.getElementById("software-results-count").textContent.startsWith("Could not load")')
    page.goto(base + "?system=ledger-pro")
    page.wait_for_function('document.getElementById("software-loading").textContent.startsWith("Could not load")')
    require(page.is_visible("#software-loading"), "A link to a system says so too")
    require(not errors, f"No JavaScript errors: {errors}")
    context.close()


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT)))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            run(browser, f"http://127.0.0.1:{server.server_port}/")
            browser.close()
    finally:
        server.shutdown()
    print("Marin Software browser test (mock feed): PASS")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as error:
        print(f"ERROR: {error}", file=sys.stderr)
        sys.exit(1)
