const test = require("node:test");
const assert = require("node:assert/strict");
const { parseSearchQuery, searchTextMatches } = require("../search-parser.js");

const displayCurrencies = ["EUR", "USD", "GBP"];
const convertCurrency = (amount, fromCurrency, toCurrency) => {
  const rates = { USD: 1, EUR: 0.92, GBP: 0.79 };
  return amount / rates[fromCurrency] * rates[toCurrency];
};
const parseForDisplay = (query, currency) => parseSearchQuery(query, {
  assumedCurrency: currency,
  outputCurrency: "USD",
  convertCurrency
});
const displayPrice = (usdAmount, currency) => convertCurrency(usdAmount, "USD", currency);
const assertDisplayedPrice = (usdAmount, expected, currency) => {
  assert.ok(Math.abs(displayPrice(usdAmount, currency) - expected) < 1e-8);
};

test("parses Greek location, price, bedroom, and near-metro preference without monthly filler", () => {
  const parsed = parseSearchQuery(
    "Διαμέρισμα στην Αθήνα έως 1.000 € τον μήνα, με 2 υπνοδωμάτια, κοντά στο μετρό",
    { locations: ["Κέντρο Αθήνας", "Αθήνα"] }
  );

  assert.deepEqual(parsed.searchState.areas, ["Αθήνα"]);
  assert.equal(parsed.searchState.maxPrice, 1000);
  assert.equal(parsed.searchState.minBedrooms, 2);
  assert.deepEqual(parsed.searchState.preferences, ["κοντά στο μετρό"]);
  assert.equal(JSON.stringify(parsed.searchState).includes("μηνα"), false);
});

test("parses Greek area limits", () => {
  const { searchState } = parseSearchQuery("μέχρι 40 τ.μ.");
  assert.equal(searchState.maxSqm, 40);
});

test("parses a currency range", () => {
  const { searchState } = parseSearchQuery("800-1200€");
  assert.equal(searchState.minPrice, 800);
  assert.equal(searchState.maxPrice, 1200);
});

test("parses a bedroom range", () => {
  const { searchState } = parseSearchQuery("2-3 υπνοδωμάτια");
  assert.equal(searchState.minBedrooms, 2);
  assert.equal(searchState.maxBedrooms, 3);
});

test("parses budget shorthand and minimum price language", () => {
  assert.equal(parseSearchQuery("budget 900").searchState.maxPrice, 900);
  assert.equal(parseSearchQuery("τουλάχιστον 800").searchState.minPrice, 800);
  assert.equal(parseSearchQuery("under 1k").searchState.maxPrice, 1000);
});

test("uses the selected unit for bare area limits", () => {
  const { searchState } = parseSearchQuery("up to 60", { areaUnit: "sqft" });
  assert.equal(searchState.maxSqm, 60 / 10.7639);
});

test("matches accents and common Greek and English plurals", () => {
  assert.equal(searchTextMatches("Κοντά σε μπαλκόνια", "κοντα"), true);
  assert.equal(searchTextMatches("μπαλκόνι", "μπαλκόνια"), true);
  assert.equal(searchTextMatches("home", "homes"), true);
});

test("assumes the displayed currency for bare minimum price criteria", () => {
  for (const displayCurrency of displayCurrencies) {
    const parsed = parseForDisplay("πάνω από 1500", displayCurrency);
    assert.equal(parsed.searchState.minPrice, convertCurrency(1500, displayCurrency, "USD"));
    assert.deepEqual(parsed.assumptions, [{ field: "price", currency: displayCurrency }]);
    const shownPrice = convertCurrency(parsed.searchState.minPrice, "USD", displayCurrency);
    const shownChip = `≥ ${new Intl.NumberFormat("el-GR", { style: "currency", currency: displayCurrency, maximumFractionDigits: 0 }).format(shownPrice)}`;
    assert.match(shownChip.replace(/\s+/g, " "), /≥ 1\.500/);
    if (displayCurrency === "EUR") {
      assert.equal(`${shownChip} (υποθέσαμε ευρώ)`.replace(/\s+/g, " "), "≥ 1.500 € (υποθέσαμε ευρώ)");
    }
  }
});

test("parses euro words without leaving preference fragments", () => {
  for (const displayCurrency of displayCurrencies) {
    for (const query of ["κάτω από 900 euro", "κάτω από 900 euros", "900 ΕΥΡΩ"]) {
      const parsed = parseForDisplay(query, displayCurrency);
      assert.equal(parsed.searchState.maxPrice, convertCurrency(900, "EUR", "USD"), query);
      assert.deepEqual(parsed.searchState.preferences, [], query);
      assert.deepEqual(parsed.textTerms, [], query);
    }
  }
});

test("parses currency amounts without an operator and a standalone apartment budget", () => {
  for (const displayCurrency of displayCurrencies) {
    const withCurrency = parseForDisplay("διαμέρισμα στην Αθήνα 2 υπνοδωμάτια 800 ευρώ", displayCurrency);
    assert.equal(withCurrency.searchState.maxPrice, convertCurrency(800, "EUR", "USD"));
    assert.equal(withCurrency.searchState.minBedrooms, 2);
    assert.deepEqual(withCurrency.searchState.preferences, []);
    assert.deepEqual(withCurrency.unrecognized, []);

    const bareBudget = parseForDisplay("διαμέρισμα 1200", displayCurrency);
    assert.equal(bareBudget.searchState.maxPrice, convertCurrency(1200, displayCurrency, "USD"));
    assert.deepEqual(bareBudget.assumptions, [{ field: "price", currency: displayCurrency }]);
  }
});

test("recognizes Greek and English price words", () => {
  for (const displayCurrency of displayCurrencies) {
    for (const query of ["ενοίκιο 900", "τιμή 900", "προϋπολογισμός 900 ευρώ", "μπατζετ 900", "budget 900"]) {
      const parsed = parseForDisplay(query, displayCurrency);
      const currency = /ευρω/u.test(query.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()) ? "EUR" : displayCurrency;
      assert.equal(parsed.searchState.maxPrice, convertCurrency(900, currency, "USD"), query);
      assert.deepEqual(parsed.searchState.preferences, [], query);
      assert.deepEqual(parsed.textTerms, [], query);
    }
  }
});

test("extracts numeric criteria before preference phrases", () => {
  for (const displayCurrency of displayCurrencies) {
    const nearSea = parseForDisplay("κοντά στη θάλασσα έως 50 τ.μ.", displayCurrency);
    assert.equal(nearSea.searchState.maxSqm, 50);
    assert.deepEqual(nearSea.searchState.preferences, ["κοντά στη θάλασσα"]);

    const nearMetro = parseForDisplay("κοντά στο μετρό με κήπο", displayCurrency);
    assert.deepEqual(nearMetro.searchState.preferences, ["κοντά στο μετρό", "κήπος"]);
  }
});

test("reports ambiguous ranges and classifies leftover numbers as budgets", () => {
  for (const displayCurrency of displayCurrencies) {
    const ambiguous = parseForDisplay("50-80", displayCurrency);
    assert.equal(ambiguous.searchState.minPrice, null);
    assert.equal(ambiguous.searchState.maxPrice, null);
    assert.deepEqual(ambiguous.unrecognized, ["50-80"]);

    const partial = parseForDisplay("1500 και 2 υπνοδωμάτια", displayCurrency);
    assertDisplayedPrice(partial.searchState.maxPrice, 1500, displayCurrency);
    assert.deepEqual(partial.unrecognized, []);
    assert.equal(partial.searchState.minBedrooms, 2);
    assert.equal(partial.textTerms.includes("1500"), false);
  }
});

test("resolves city aliases to a shared area", () => {
  const aliasCases = [
    ["Athens", "Αθήνα"],
    ["Athina", "Αθήνα"],
    ["Αθήνα", "Αθήνα"],
    ["Thessaloniki", "Θεσσαλονίκη"],
    ["Θεσσαλονίκη", "Θεσσαλονίκη"],
    ["Piraeus", "Πειραιάς"],
    ["Πειραιάς", "Πειραιάς"]
  ];
  for (const displayCurrency of displayCurrencies) {
    for (const [query, canonical] of aliasCases) {
      assert.deepEqual(parseForDisplay(query, displayCurrency).searchState.areas, [canonical], query);
    }
  }
});

test("parses a city and bare maximum price in each selected currency", () => {
  for (const displayCurrency of displayCurrencies) {
    const parsed = parseForDisplay("Αθήνα 1000", displayCurrency);
    assert.deepEqual(parsed.searchState.areas, ["Αθήνα"]);
    assertDisplayedPrice(parsed.searchState.maxPrice, 1000, displayCurrency);
    assert.deepEqual(parsed.assumptions, [{ field: "price", currency: displayCurrency }]);
    assert.deepEqual(parsed.unrecognized, []);
  }
});

test("parses a bare maximum price after room or preference criteria", () => {
  for (const displayCurrency of displayCurrencies) {
    for (const [query, expected] of [["2 υπνοδωμάτια 1000", 1000], ["διαμέρισμα με κήπο 900", 900]]) {
      const parsed = parseForDisplay(query, displayCurrency);
      assertDisplayedPrice(parsed.searchState.maxPrice, expected, displayCurrency);
      assert.deepEqual(parsed.unrecognized, [], query);
    }
  }
});

test("parses ranges with currency and Greek/English range markers", () => {
  for (const displayCurrency of displayCurrencies) {
    for (const query of ["800-1200", "από 800 έως 1200", "μεταξύ 800 και 1200 ευρώ"]) {
      const parsed = parseForDisplay(query, displayCurrency);
      const rangeCurrency = /ευρω/u.test(query.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase())
        ? "EUR"
        : displayCurrency;
      assertDisplayedPrice(parsed.searchState.minPrice, 800, rangeCurrency);
      assertDisplayedPrice(parsed.searchState.maxPrice, 1200, rangeCurrency);
      assert.equal(parsed.searchState.preferences.includes("απο"), false, query);
      assert.equal(parsed.searchState.preferences.includes("μεταξυ"), false, query);
    }
  }
});

test("does not treat a distance as a price", () => {
  for (const displayCurrency of displayCurrencies) {
    const parsed = parseForDisplay("κοντά στο μετρό 500 μέτρα", displayCurrency);
    assert.equal(parsed.searchState.minPrice, null);
    assert.equal(parsed.searchState.maxPrice, null);
    assert.ok(parsed.unrecognized.includes("500 μετρα"));
  }
});

test("keeps a bare small range unrecognized", () => {
  for (const displayCurrency of displayCurrencies) {
    const parsed = parseForDisplay("50-80", displayCurrency);
    assert.equal(parsed.searchState.minPrice, null);
    assert.equal(parsed.searchState.maxPrice, null);
    assert.ok(parsed.unrecognized.includes("50-80"));
  }
});

test("converts an explicit euro amount to internal USD", () => {
  const parsed = parseForDisplay("εως 1000 ευρω", "USD");
  assert.ok(Math.abs(parsed.searchState.maxPrice - convertCurrency(1000, "EUR", "USD")) < 1e-8);
  assert.ok(Math.abs(displayPrice(parsed.searchState.maxPrice, "USD") - 1000 / 0.92) < 1e-8);
});
