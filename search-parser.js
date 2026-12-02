(function (root) {
  const rates = { USD: 1, EUR: 0.92, GBP: 0.79 };
  const squareFeetPerSquareMeter = 10.7639;
  const featureAliases = [
    { tag: "Traditional architecture", aliases: ["traditional architecture", "παραδοσιακη αρχιτεκτονικη", "architettura tradizionale", "architecture traditionnelle", "traditionelle architektur", "arquitectura tradicional"] },
    { tag: "Near metro", aliases: ["near metro transit", "near metro", "near a metro", "near the metro", "near transit", "close to metro", "close to the metro", "metro nearby", "κοντα σε μετρο", "διπλα στο μετρο", "vicino alla metro", "pres du metro", "u bahn nahe", "cerca del metro"] },
    { tag: "Quiet area", aliases: ["quiet area", "quiet neighborhood", "quiet neighbourhood", "ησυχη περιοχη", "zona tranquilla", "quartier calme", "ruhige lage", "zona tranquila"] },
    { tag: "New build", aliases: ["new build", "newly built", "νεοδμητο", "nuova costruzione", "construction recente", "neubau", "obra nueva"] },
    { tag: "Sea view", aliases: ["sea view", "sea views", "ocean view", "view of the sea", "θεα θαλασσα", "θεα στη θαλασσα", "vista mare", "vue sur mer", "meerblick", "vistas al mar"] },
    { tag: "Penthouse", aliases: ["penthouse", "ρετιρε", "attico", "appartement en dernier etage", "atico"] },
    { tag: "Investment", aliases: ["investment", "επενδυτικο", "investimento", "investissement", "anlageobjekt", "inversion"] },
    { tag: "Balcony", aliases: ["balcony", "balconies", "terrace", "terrace", "μπαλκονι", "βεραντα", "balcone", "balcon", "balkon", "balcon"] },
    { tag: "Garden", aliases: ["garden", "κηπος", "κηπο", "giardino", "jardin", "garten"] }
  ];
  const areaUnitPattern = "(?:sq\\.?\\s*(?:m|meters?|metres?|ft|feet|foot)|sqm|sqft|m²|m2|ft²|ft2|square\\s*(?:meters?|metres?|feet|foot)|τ\\.?\\s*μ\\.?|τετραγωνικα\\s+μετρα)";
  const currencyPattern = "(?:€|\\$|£|eur|euros?|usd|dollars?|gbp|pounds?)";
  const numberPattern = "\\d+(?:(?:,|\\.)\\d{3})*(?:[.,]\\d+)?";
  const stopWords = new Set([
    "a", "an", "and", "apartment", "apartments", "at", "flat", "flats", "find", "for", "home", "homes", "house", "houses",
    "above", "at", "below", "between", "euros", "exact", "exactly", "from", "i", "in", "least", "less", "looking", "max", "maximum", "me", "min", "minimum",
    "more", "most", "near", "of", "or", "over", "please", "price", "property", "properties", "rent", "search", "than", "the", "to",
    "under", "up", "want", "with",
    "διαμερισμα", "διαμερισματα", "ζηταω", "κατοικια", "κατοικιες", "με", "μου", "να", "σε", "σπιτι", "σπιτια", "στο", "στη",
    "στην", "τα", "το", "των", "ψαχνω", "για", "και", "ενα", "μια", "με", "και", "εχω", "θελω", "κοντα", "απο", "ακριβως"
  ]);
  const genericUnitWords = new Set([
    "bed", "beds", "bedroom", "bedrooms", "bath", "baths", "bathroom", "bathrooms", "br",
    "υπνοδωματιο", "υπνοδωματια", "μπανιο", "μπανια", "δωματιο", "δωματια"
  ]);
  const genericHomeWords = new Set([
    "apartment", "flat", "home", "house", "property", "διαμερισμα", "κατοικια", "σπιτι"
  ]);

  function normalize(value) {
    return String(value ?? "")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase()
      .replace(/[\u2010-\u2015]/g, "-")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseNumber(value) {
    const text = value.replace(/\s/g, "");
    if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)) return Number(text.replace(/,/g, ""));
    if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(text)) return Number(text.replace(/\./g, "").replace(",", "."));
    return Number(text.replace(",", "."));
  }

  function currencyCode(value, defaultCurrency) {
    if (!value) return defaultCurrency;
    if (value.includes("€") || /\beur|euro/.test(value)) return "EUR";
    if (value.includes("£") || /\bgbp|pound/.test(value)) return "GBP";
    return "USD";
  }

  function convertToUsd(value, currency, converter) {
    if (converter) return converter(value, currency, "USD");
    return value / rates[currency];
  }

  function mergeBound(current, next, bound) {
    if (!Number.isFinite(next) || next < 0) return current;
    if (!current) return { min: null, max: null, [bound]: next };
    const previous = current[bound];
    current[bound] = previous === null ? next : bound === "min" ? Math.max(previous, next) : Math.min(previous, next);
    return current;
  }

  function parseQuery(query, convertCurrency, defaultCurrency = "EUR") {
    let remaining = normalize(query);
    const filters = {
      area: null,
      budget: null,
      bedrooms: null,
      bathrooms: null,
      features: [],
      location: null
    };

    const addArea = (min, max, unit) => {
      const factor = /ft|feet|foot/.test(unit) ? squareFeetPerSquareMeter : 1;
      if (min !== null) filters.area = mergeBound(filters.area, min / factor, "min");
      if (max !== null) filters.area = mergeBound(filters.area, max / factor, "max");
    };
    const addBudget = (min, max, currency) => {
      if (min !== null) filters.budget = mergeBound(filters.budget, convertToUsd(min, currency, convertCurrency), "min");
      if (max !== null) filters.budget = mergeBound(filters.budget, convertToUsd(max, currency, convertCurrency), "max");
    };

    const areaRange = new RegExp(`(${numberPattern})\\s*(${areaUnitPattern})?\\s*(?:-|\\bto\\b|\\band\\b|εως)\\s*(${numberPattern})\\s*(${areaUnitPattern})`, "gu");
    remaining = remaining.replace(areaRange, (whole, first, firstUnit = "", second, secondUnit = "") => {
      const unit = firstUnit || secondUnit;
      addArea(parseNumber(first), parseNumber(second), unit);
      return " ";
    });

    const bedroomRangePattern = new RegExp(`(${numberPattern})\\s*(?:-|\\bto\\b)\\s*(${numberPattern})\\s*(?:bedrooms?|beds?|υπνοδωματια|υπνοδωματιο|δωματια|δωματιο)`, "gu");
    remaining = remaining.replace(bedroomRangePattern, (whole, lower, upper) => {
      filters.bedrooms = { min: parseNumber(lower), max: parseNumber(upper) };
      return " ";
    });

    const bathroomRangePattern = new RegExp(`(${numberPattern})\\s*(?:-|\\bto\\b)\\s*(${numberPattern})\\s*(?:bathrooms?|baths?|μπανια|μπανιο)`, "gu");
    remaining = remaining.replace(bathroomRangePattern, (whole, lower, upper) => {
      filters.bathrooms = { min: parseNumber(lower), max: parseNumber(upper) };
      return " ";
    });

    const moneyRange = new RegExp(`(${currencyPattern})?\\s*(${numberPattern})\\s*(?:-|\\bto\\b)\\s*(${currencyPattern})?\\s*(${numberPattern})\\s*(${currencyPattern})?`, "gu");
    remaining = remaining.replace(moneyRange, (whole, prefixCurrency = "", first, middleCurrency = "", second, suffixCurrency = "") => {
      const currency = currencyCode(`${prefixCurrency} ${middleCurrency} ${suffixCurrency}`, defaultCurrency);
      const lower = parseNumber(first);
      const upper = parseNumber(second);
      const hasCurrency = Boolean(prefixCurrency || middleCurrency || suffixCurrency);
      if (!hasCurrency && Math.max(lower, upper) <= 200) addArea(lower, upper, "sqm");
      else addBudget(lower, upper, currency);
      return " ";
    });

    const numericBedroomPattern = new RegExp(`(?:(?:at\\s+least|minimum|min|more\\s+than|over|τουλαχιστον|πανω\\s+απο)\\s*)?(${numberPattern})(\\s*\\+)?\\s*[- ]?\\s*(?:bedrooms?|beds?|br|υπνοδωματια|υπνοδωματιο|δωματια|δωματιο)`, "gu");
    remaining = remaining.replace(numericBedroomPattern, (whole, value, plus = "") => {
      const count = parseNumber(value);
      const isMinimum = Boolean(plus) || /(?:at least|minimum|min|more than|over|τουλαχιστον|πανω απο)/.test(whole);
      filters.bedrooms = isMinimum
        ? mergeBound(filters.bedrooms, count, "min")
        : { min: count, max: count };
      return " ";
    });

    const numericBathroomPattern = new RegExp(`(?:(?:at\\s+least|minimum|min|more\\s+than|over|τουλαχιστον|πανω\\s+απο)\\s*)?(${numberPattern})(\\s*\\+)?\\s*[- ]?\\s*(?:bathrooms?|baths?|μπανια|μπανιο)`, "gu");
    remaining = remaining.replace(numericBathroomPattern, (whole, value, plus = "") => {
      const count = parseNumber(value);
      const isMinimum = Boolean(plus) || /(?:at least|minimum|min|more than|over|τουλαχιστον|πανω απο)/.test(whole);
      filters.bathrooms = isMinimum
        ? mergeBound(filters.bathrooms, count, "min")
        : { min: count, max: count };
      return " ";
    });

    const simpleLimitPattern = new RegExp(`(<=|≥|>=|≤|<|>|under|below|less\\s+than|up\\s+to|at\\s+most|maximum|max|no\\s+more\\s+than|over|above|more\\s+than|at\\s+least|minimum|min|μεχρι|εως|το\\s+πολυ|λιγοτερο\\s+απο|πανω\\s+απο|τουλαχιστον|κατω\\s+απο)\\s*(${currencyPattern})?\\s*(${numberPattern})\\s*(${areaUnitPattern}|${currencyPattern})?`, "gu");
    remaining = remaining.replace(simpleLimitPattern, (whole, operator, prefixCurrency = "", rawValue, suffix = "") => {
      const value = parseNumber(rawValue);
      const suffixIsArea = new RegExp(areaUnitPattern, "u").test(suffix);
      const money = `${prefixCurrency} ${suffix}`;
      const hasCurrency = new RegExp(currencyPattern, "u").test(money);
      const isMin = /^(?:>|≥|>=|over|above|more than|at least|minimum|min|πανω|τουλαχιστον)/.test(operator);
      if (suffixIsArea || (!hasCurrency && value <= 200)) {
        addArea(isMin ? value : null, isMin ? null : value, suffix);
      } else {
        addBudget(isMin ? value : null, isMin ? null : value, currencyCode(money, defaultCurrency));
      }
      return " ";
    });

    for (const feature of featureAliases) {
      for (const alias of [...feature.aliases].sort((a, b) => b.length - a.length)) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])(${escaped})(?=$|[^\\p{L}\\p{N}])`, "gu");
        if (pattern.test(remaining)) {
          filters.features.push(feature.tag);
          remaining = remaining.replace(pattern, "$1 ");
        }
      }
    }

    remaining = remaining
      .replace(new RegExp(areaUnitPattern, "gu"), " ")
      .replace(new RegExp(currencyPattern, "gu"), " ")
      .replace(/(?:<=|>=|≤|≥|<|>|[€$£])/gu, " ")
      .replace(/[^\p{L}\p{N}' -]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    const locationMarker = /(?:^|\s)(?:in|at|around|within|near|στο|στη|στην|σε|στης|κοντα\s+σε|περιοχη)\s+([\p{L}\p{N}][\p{L}\p{N}' -]*?)(?=\s+(?:and|with|near|και|με|κοντα)\s+|$)/u.exec(remaining);
    if (locationMarker) {
      const locationWords = locationMarker[1].split(/\s+/).filter((word) => !stopWords.has(word) && !genericHomeWords.has(word));
      const locationText = locationWords.join(" ");
      if (locationWords.length && !["park", "parks", "school", "schools", "shop", "shops", "metro", "beach", "coffee"].includes(locationText)) {
        filters.location = locationText;
        remaining = remaining.replace(locationMarker[0], " ");
      }
    }
    const textTerms = remaining.split(" ").filter((word) => word && !stopWords.has(word) && !genericUnitWords.has(word) && !genericHomeWords.has(word));
    filters.features = [...new Set(filters.features)];
    return { filters, textTerms };
  }

  function normalizeSearchQuery(value) {
    return String(value ?? "")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase()
      .replace(/ς/g, "σ")
      .replace(/[\u2010-\u2015]/g, "-")
      .replace(/\s+/g, " ")
      .trim();
  }

  function searchTextMatches(searchableText, term) {
    const source = normalizeSearchQuery(searchableText);
    const words = normalizeSearchQuery(term).split(/\s+/u).filter(Boolean);
    if (!words.length) return false;
    return words.every((word) => {
      const forms = [word];
      if (/^[a-z]+ies$/.test(word)) forms.push(`${word.slice(0, -3)}y`);
      else if (/^[a-z]+s$/.test(word)) forms.push(word.slice(0, -1));
      if (/^[a-z]+y$/.test(word)) forms.push(`${word.slice(0, -1)}ies`);
      if (/^[\p{L}]+ια$/u.test(word)) forms.push(`${word.slice(0, -2)}ι`);
      if (/^[\p{L}]+ι$/u.test(word)) forms.push(`${word.slice(0, -1)}ια`);
      return forms.some((form) => source.includes(form));
    });
  }

  function parseSearchNumber(value) {
    const text = String(value).replace(/\s/g, "").replace(/k$/i, "");
    let number;
    if (/^\d{1,3}(?:[,.]\d{3})+(?:[,.]\d+)?$/.test(text)) {
      const decimalSeparator = text.lastIndexOf(",") > text.lastIndexOf(".") ? "," : ".";
      const decimals = text.split(decimalSeparator).at(-1);
      number = decimals.length < 3 && text.lastIndexOf(decimalSeparator) > text.indexOf(decimalSeparator)
        ? Number(text.slice(0, text.lastIndexOf(decimalSeparator)).replace(/[,.]/g, "") + "." + decimals)
        : Number(text.replace(/[,.]/g, ""));
    } else {
      number = Number(text.replace(",", "."));
    }
    return /k$/i.test(String(value)) ? number * 1000 : number;
  }

  function parseSearchQuery(query, options = {}) {
    const {
      convertCurrency: converter,
      assumedCurrency = "EUR",
      outputCurrency: requestedOutputCurrency,
      areaUnit = "sqm",
      locations = [],
      locationAliases = []
    } = options;
    const outputCurrency = requestedOutputCurrency || assumedCurrency;
    let remaining = normalizeSearchQuery(query);
    const searchState = {
      areas: [],
      minPrice: null,
      maxPrice: null,
      minBedrooms: null,
      maxBedrooms: null,
      minBathrooms: null,
      maxBathrooms: null,
      minSqm: null,
      maxSqm: null,
      preferences: []
    };
    const assumptions = [];
    const unrecognized = [];
    const addAssumption = (assumption) => {
      if (!assumptions.some((item) => item.field === assumption.field)) assumptions.push(assumption);
    };
    const number = "(?:\\d{1,3}(?:[,.]\\d{3})+(?:[,.]\\d+)?|\\d+(?:[,.]\\d+)?)(?:k)?";
    const currencySource = "(?:euros?|eur|ευρω|dollars?|usd|pounds?|gbp|€|\\$|£)(?!\\p{L})";
    const currencyToken = `(?<!\\p{L})${currencySource}`;
    const areaUnitPattern = "(?:square\\s*(?:meters?|metres?|feet|foot)|sq\\.?\\s*(?:m|meters?|metres?|ft|feet|foot)|sqm|sqft|m²|m2|ft²|ft2|τ\\.?\\s*μ\\.?|τετραγωνικα\\s+μετρα)";
    const explicitCurrency = (value) => {
      if (/€|eur|euro|ευρω/u.test(value)) return "EUR";
      if (/£|gbp|pound/u.test(value)) return "GBP";
      if (/\$|usd|dollar/u.test(value)) return "USD";
      return null;
    };
    const convertPrice = (value, currency) => {
      if (currency === outputCurrency) return value;
      return converter ? converter(value, currency, outputCurrency) : value / rates[currency] * rates[outputCurrency];
    };
    const addPrice = (raw, currency = assumedCurrency, side = "max", assumed = false) => {
      const field = side === "min" ? "minPrice" : "maxPrice";
      searchState[field] = convertPrice(parseSearchNumber(raw), currency);
      if (assumed) addAssumption({ field: "price", currency });
    };
    const parseArea = (raw, unit = "") => {
      const feet = /ft|feet|foot|sqft|ft²|ft2/u.test(unit) || (!unit && areaUnit === "sqft");
      return parseSearchNumber(raw) / (feet ? squareFeetPerSquareMeter : 1);
    };
    const addArea = (raw, unit, side) => {
      const field = side === "min" ? "minSqm" : "maxSqm";
      searchState[field] = parseArea(raw, unit);
      if (!unit) addAssumption({ field: "area", unit: areaUnit });
    };
    const isMinimum = (operator) => /^(?:>|≥|>=|over|above|more than|at least|minimum|min|πανω|τουλαχιστον)/u.test(operator);
    const priceWords = "(?:budget|rent|price|ενοικιο|τιμη|προυπολογισμοσ|μπατζετ)";
    const priceOperator = "(?:<=|≥|>=|≤|<|>|under|below|less\\s+than|up\\s+to|at\\s+most|maximum|max|no\\s+more\\s+than|over|above|more\\s+than|at\\s+least|minimum|min|μεχρι|εωσ|το\\s+πολυ|λιγοτερο\\s+απο|πανω\\s+απο|τουλαχιστον|κατω\\s+απο)";
    const stopWords = new Set([
      "a", "an", "and", "apartment", "apartments", "at", "flat", "flats", "find", "for", "home", "homes", "house", "houses",
      "in", "near", "the", "with", "to", "of", "rent", "budget", "property", "properties", "price", "bedroom", "bedrooms", "bed", "beds",
      "bathroom", "bathrooms", "bath", "baths", "sqm", "sqft", "m2", "ft2", "under", "below", "above", "over", "up", "least", "minimum",
      "διαμερισμα", "διαμερισματα", "κατοικια", "κατοικιες", "σπιτι", "σπιτια", "στην", "στη", "στο", "σε", "με", "για", "και", "κοντα",
      "ενα", "μια", "θελω", "ψαχνω", "αναζητω", "τον", "το", "μηνα", "ευρω", "υπνοδωματιο", "υπνοδωματια", "μπανιο", "μπανια",
      "ενοικιο", "τιμη", "προυπολογισμοσ", "μπατζετ", "ευρω", "per", "month", "monthly",
      "απο", "μεταξυ", "εωσ", "μεχρι", "from", "between"
    ]);

    remaining = remaining.replace(/(?<![\p{L}\p{N}])(?:τον\s+μηνα|το\s+μηνα|ανα\s+μηνα|\/\s*μηνα|per\s+month|monthly)(?![\p{L}\p{N}])/gu, " ");

    const areaRangePattern = new RegExp(`(${number})\\s*(${areaUnitPattern})\\s*(?:-|\\bto\\b|\\band\\b|εωσ)\\s*(${number})\\s*(${areaUnitPattern})?|(${number})\\s*(?:-|\\bto\\b|\\band\\b|εωσ)\\s*(${number})\\s*(${areaUnitPattern})`, "gu");
    remaining = remaining.replace(areaRangePattern, (whole, first, firstUnit, second, secondUnit, bareFirst, bareSecond, bareUnit) => {
      const lower = first || bareFirst;
      const upper = second || bareSecond;
      const unit = firstUnit || secondUnit || bareUnit || "";
      addArea(lower, unit, "min");
      addArea(upper, unit, "max");
      return " ";
    });

    const areaLimitPattern = new RegExp(`(${priceOperator})\\s*(${number})\\s*(${areaUnitPattern})`, "gu");
    remaining = remaining.replace(areaLimitPattern, (_whole, operator, raw, unit) => {
      addArea(raw, unit, isMinimum(operator) ? "min" : "max");
      return " ";
    });
    remaining = remaining.replace(new RegExp(`(${number})\\s*(${areaUnitPattern})`, "gu"), (_whole, raw, unit) => {
      addArea(raw, unit, "min");
      searchState.maxSqm = searchState.minSqm;
      return " ";
    });

    const bedroomRange = new RegExp(`(${number})\\s*(?:-|\\bto\\b)\\s*(${number})\\s*(?:bedrooms?|beds?|υπνοδωματια|υπνοδωματιο|δωματια|δωματιο)`, "gu");
    remaining = remaining.replace(bedroomRange, (_whole, lower, upper) => {
      searchState.minBedrooms = parseSearchNumber(lower);
      searchState.maxBedrooms = parseSearchNumber(upper);
      return " ";
    });
    const bathroomRange = new RegExp(`(${number})\\s*(?:-|\\bto\\b)\\s*(${number})\\s*(?:bathrooms?|baths?|μπανια|μπανιο)`, "gu");
    remaining = remaining.replace(bathroomRange, (_whole, lower, upper) => {
      searchState.minBathrooms = parseSearchNumber(lower);
      searchState.maxBathrooms = parseSearchNumber(upper);
      return " ";
    });
    const bedroomPattern = new RegExp(`(?:(?:at\\s+least|minimum|min|more\\s+than|over|τουλαχιστον|πανω\\s+απο)\\s*)?(${number})(\\s*\\+)?\\s*(?:bedrooms?|beds?|br|υπνοδωματια|υπνοδωματιο|δωματια|δωματιο)`, "gu");
    remaining = remaining.replace(bedroomPattern, (whole, raw, plus = "") => {
      const count = parseSearchNumber(raw);
      searchState.minBedrooms = count;
      searchState.maxBedrooms = Boolean(plus) || /at least|minimum|min|more than|over|τουλαχιστον|πανω απο/u.test(whole) ? null : count;
      return " ";
    });
    const bathroomPattern = new RegExp(`(?:(?:at\\s+least|minimum|min|more\\s+than|over|τουλαχιστον|πανω\\s+απο)\\s*)?(${number})(\\s*\\+)?\\s*(?:bathrooms?|baths?|μπανια|μπανιο)`, "gu");
    remaining = remaining.replace(bathroomPattern, (whole, raw, plus = "") => {
      const count = parseSearchNumber(raw);
      searchState.minBathrooms = count;
      searchState.maxBathrooms = Boolean(plus) || /at least|minimum|min|more than|over|τουλαχιστον|πανω απο/u.test(whole) ? null : count;
      return " ";
    });

    const priceWordPattern = new RegExp(`${priceWords}\\s*(${currencyToken})?\\s*(${number})\\s*(${currencyToken})?`, "gu");
    remaining = remaining.replace(priceWordPattern, (_whole, prefixCurrency = "", raw, suffixCurrency = "") => {
      const currency = explicitCurrency(`${prefixCurrency} ${suffixCurrency}`) || assumedCurrency;
      addPrice(raw, currency, "max", !explicitCurrency(`${prefixCurrency} ${suffixCurrency}`));
      return " ";
    });
    const priceRangePattern = new RegExp(`(?:(?:μεταξυ|απο|between|from)\\s*)?(${currencyToken})?\\s*(${number})\\s*(${currencyToken})?\\s*(?:-|\\bto\\b|\\band\\b|και|εωσ|μεχρι)\\s*(${currencyToken})?\\s*(${number})\\s*(${currencyToken})?`, "gu");
    remaining = remaining.replace(priceRangePattern, (whole, c1 = "", lower, c2 = "", c3 = "", upper, c4 = "") => {
      const explicit = explicitCurrency(`${c1} ${c2} ${c3} ${c4}`);
      const low = parseSearchNumber(lower);
      const high = parseSearchNumber(upper);
      if (!explicit && Math.min(low, high) < 250) return whole;
      const currency = explicit || assumedCurrency;
      addPrice(lower, currency, "min", !explicit);
      addPrice(upper, currency, "max", !explicit);
      return " ";
    });
    const priceLimitPattern = new RegExp(`(${priceOperator})\\s*(${currencyToken})?\\s*(${number})\\s*(${currencyToken})?`, "gu");
    remaining = remaining.replace(priceLimitPattern, (_whole, operator, prefixCurrency = "", raw, suffixCurrency = "") => {
      const currencyText = `${prefixCurrency} ${suffixCurrency}`;
      const currency = explicitCurrency(currencyText) || assumedCurrency;
      const value = parseSearchNumber(raw);
      if (!explicitCurrency(currencyText) && value <= 200) {
        addArea(raw, "", isMinimum(operator) ? "min" : "max");
      } else {
        addPrice(raw, currency, isMinimum(operator) ? "min" : "max", !explicitCurrency(currencyText));
      }
      return " ";
    });
    const moneyAmountPattern = new RegExp(`(${currencyToken})\\s*(${number})|(${number})\\s*(${currencyToken})`, "gu");
    remaining = remaining.replace(moneyAmountPattern, (_whole, prefixCurrency, prefixAmount, suffixAmount, suffixCurrency) => {
      const currency = explicitCurrency(prefixCurrency || suffixCurrency);
      addPrice(prefixAmount || suffixAmount, currency, "max");
      return " ";
    });

    const unitlessLimitPattern = new RegExp(`(${priceOperator})\\s*(${number})`, "gu");
    remaining = remaining.replace(unitlessLimitPattern, (_whole, operator, raw) => {
      const value = parseSearchNumber(raw);
      if (value <= 200) {
        addArea(raw, "", isMinimum(operator) ? "min" : "max");
      } else {
        addPrice(raw, assumedCurrency, isMinimum(operator) ? "min" : "max", true);
      }
      return " ";
    });

    const normalizedQuery = normalizeSearchQuery(query);
    const standaloneBudget = normalizedQuery
      .replace(new RegExp(`(${number})`, "gu"), " # ")
      .replace(/[^\p{L}#]+/gu, " ")
      .trim()
      .split(/\s+/u)
      .filter((word) => word && !["διαμερισμα", "διαμερισματα", "apartment", "apartments", "home", "homes", "house", "houses", "property", "properties"].includes(word));
    if (standaloneBudget.length === 1 && standaloneBudget[0] === "#") {
      const match = new RegExp(number, "u").exec(normalizedQuery);
      if (match) {
        addPrice(match[0], assumedCurrency, "max", true);
        remaining = remaining.replace(match[0], " ");
      }
    }

    const manualAliases = [
      { canonical: "Αθήνα", aliases: ["Athens", "Athina", "Αθήνα"] },
      { canonical: "Θεσσαλονίκη", aliases: ["Thessaloniki", "Θεσσαλονίκη"] },
      { canonical: "Πειραιάς", aliases: ["Piraeus", "Πειραιάς"] }
    ];
    const aliasGroups = [...manualAliases, ...locationAliases].map((group) => ({
      canonical: group.canonical || group.name,
      aliases: [group.canonical || group.name, group.name, ...(group.aliases || [])].filter(Boolean)
    }));
    const locationCandidates = [
      ...aliasGroups.flatMap((group) => group.aliases.map((alias) => ({ canonical: group.canonical, alias }))),
      ...locations.flatMap((location) => String(location ?? "").split(/[,;|]/u).map((part) => ({ canonical: part.trim(), alias: part.trim() })))
    ].filter((item) => item.alias);
    locationCandidates.sort((left, right) => normalizeSearchQuery(right.alias).length - normalizeSearchQuery(left.alias).length);
    for (const candidate of locationCandidates) {
      const normalizedCandidate = normalizeSearchQuery(candidate.alias);
      if (normalizedCandidate.length < 2) continue;
      const escaped = normalizedCandidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const locationPattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "u");
      if (locationPattern.test(normalizeSearchQuery(query))) {
        if (!searchState.areas.includes(candidate.canonical)) searchState.areas.push(candidate.canonical);
        remaining = remaining.replace(locationPattern, "$1 ");
      }
    }

    const preferenceMap = {
      κοντα: "κοντά",
      μετρο: "μετρό",
      θαλασσα: "θάλασσα",
      κηπο: "κήπος",
      κηπος: "κήπος",
      κηποι: "κήποι",
      μπαλκονι: "μπαλκόνι",
      μπαλκονια: "μπαλκόνια"
    };
    const restorePreference = (value) => value.split(/\s+/u).map((word) => preferenceMap[word] || word).join(" ");
    const preferencePattern = /(?:κοντα\s+(?:στο|στη|στην|σε)|near(?:\s+to)?|close\s+to)\s+[\p{L}]+(?:\s+(?!(?:με|και|εωσ|μεχρι|κατω|πανω)(?:\s|$|[,.]))[\p{L}]+){0,2}/gu;
    const capturedPreferences = [];
    remaining = remaining.replace(preferencePattern, (phrase) => {
      capturedPreferences.push(restorePreference(phrase));
      return " ";
    });

    // Distances/durations are not prices
    remaining = remaining.replace(new RegExp(`(${number})\\s*(?:μετρα|μετρων|meters?|metres?|km|χλμ|χιλιομετρα|λεπτα|λεπτων|minutes?|mins?)(?![\\p{L}])`, "gu"), (whole) => {
      unrecognized.push(whole.replace(/\s+/gu, " ").trim());
      return " ";
    });
    // A leftover number >= 250 is a budget in the selected currency
    remaining = remaining.replace(new RegExp(`(?<![\\p{L}\\p{N}])(${number})(?![\\p{L}\\p{N}])`, "gu"), (whole, raw) => {
      if (parseSearchNumber(raw) < 250 || searchState.minPrice !== null || searchState.maxPrice !== null) return whole;
      addPrice(raw, assumedCurrency, "max", true);
      return " ";
    });

    const numberTokenPattern = new RegExp(`(?:${number})(?:\\s*-\\s*(?:${number}))?`, "gu");
    remaining = remaining.replace(numberTokenPattern, (raw) => {
      const normalized = raw.replace(/\s+/gu, "");
      if (!unrecognized.includes(normalized)) unrecognized.push(normalized);
      return " ";
    });
    remaining = remaining
      .replace(new RegExp(currencySource, "gu"), " ")
      .replace(new RegExp(areaUnitPattern, "gu"), " ")
      .replace(/[€$£]/gu, " ")
      .replace(/[^\p{L}\p{N}' -]/gu, " ");
    const residualPreferences = remaining.split(/\s+/u)
      .filter((word) => word && !stopWords.has(word) && !/^\d+$/u.test(word))
      .map((word) => restorePreference(word));
    searchState.preferences = [...new Set([...capturedPreferences, ...residualPreferences])];
    const textTerms = [...new Set(searchState.preferences.flatMap((preference) =>
      normalizeSearchQuery(preference).split(/\s+/u).filter((word) => word && !stopWords.has(word))))];

    return { searchState, textTerms, assumptions, unrecognized };
  }

  root.parseQuery = parseQuery;
  root.parseSearchQuery = parseSearchQuery;
  root.searchTextMatches = searchTextMatches;
  if (typeof module !== "undefined" && module.exports) module.exports = { parseQuery, parseSearchQuery, searchTextMatches };
})(typeof globalThis !== "undefined" ? globalThis : this);
