/* Cardinal / Agency Ignite 360 quote engine
   One carrier panel and one rating table shared by the workbench and both portals.
   Every line the agency writes: personal (auto, home, renters, landlord, umbrella, collector)
   and commercial (commercial auto, general liability, workers comp, BOP). */
(function () {
  var LINES = ['Auto', 'Home', 'Renters', 'Landlord / Dwelling Fire', 'Umbrella', 'Collector Vehicle',
    'Commercial Auto', 'General Liability', 'Workers Comp', 'BOP'];

  /* carrier, Epic code, path, appetite, what it writes in the book, price level */
  var MARKETS = {
    'Auto': [
      ['National General', 'NATGEN', 'portal', 'Non-standard, prior lapse and SR-22 welcome', '5 policies · $31,273', 1.18],
      ['Foremost', 'FOREM1', 'portal', 'Standard and non-standard, SR-22 with filing', '26 policies · $28,602', 1.12],
      ['Bristol West', 'BRWGRP', 'portal', 'Non-standard, prior cancellation', '4 policies · $23,620', 1.30],
      ['Progressive', 'PROGRE', 'api', 'Standard and non-standard, one violation', '11 policies · $19,695', 1.00],
      ['Safeco', 'SAFECO', 'download', 'Preferred, clean record and continuous prior', 'writes auto in the book', 0.96],
      ['Liberty Mutual', 'LIBMU1', 'portal', 'Preferred, multi-policy discount', '6 policies · $11,104', 1.07],
      ['Travelers', 'TRAVEL', 'api', 'Preferred, multi-policy and safe driver', 'writes auto in the book', 1.03],
      ['GEICO', 'GEICO1', 'api', 'Preferred, clean record, continuous prior', '4 policies · $8,684', 0.92],
      ['Farmers', 'FARMER', 'portal', 'Farmers appointment, standard personal lines and multi-policy', 'writes auto on the site', 1.16],
      ['Auto-Owners', 'AUTOWN', 'download', 'Preferred, independent agency with strong claims reputation', 'writes auto on the site', 1.09],
      ['Mutual of Enumclaw', 'MUTENU', 'portal', 'Regional mutual, preferred personal auto', 'writes auto on the site', 1.13],
      ['Sanborns', 'SANBOR', 'portal', 'Mexico auto and tourist coverage for US-plated vehicles', 'Mexico travel add-on', 0.82],
    ],
    'Home': [
      ['Foremost', 'FOREM1', 'portal', 'Manufactured and specialty dwelling', '26 policies · $28,602', 1.08],
      ['Openly', 'OPEIN1', 'api', 'Preferred, roof under 15 years', '10 policies · $19,964', 0.95],
      ['Pacific Specialty', 'PACSP1', 'portal', 'High value and coastal', '13 policies · $26,614', 1.32],
      ['American Strategic', 'AMERSI', 'portal', 'Standard, wind mitigation credit', '6 policies · $11,594', 1.10],
      ['Liberty Mutual', 'LIBMU1', 'portal', 'Preferred, multi-policy discount', '6 policies · $11,104', 1.05],
      ['Travelers', 'TRAVEL', 'api', 'Preferred, newer roof', 'writes home in the book', 1.02],
      ['Safeco', 'SAFECO', 'download', 'Preferred, standard construction', 'writes home in the book', 0.98],
      ['Homebound', '', 'portal', 'New construction and custom build', 'in the book, code to confirm', 1.00],
      ['Farmers', 'FARMER', 'portal', 'Farmers appointment, standard and preferred homes', 'writes home on the site', 1.14],
      ['Auto-Owners', 'AUTOWN', 'download', 'Preferred, frame and masonry, roof under 20 years', 'writes home on the site', 1.06],
      ['Mutual of Enumclaw', 'MUTENU', 'portal', 'Regional mutual, preferred homes with wildfire review', 'writes home on the site', 1.11],
    ],
    'Renters': [
      ['Foremost', 'FOREM1', 'portal', 'Standard tenant, prior claims ok', '26 policies · $28,602', 1.00],
      ['American Strategic', 'AMERSI', 'portal', 'Preferred tenant', '6 policies · $11,594', 1.08],
      ['National General', 'NATGEN', 'portal', 'Standard, prior lapse ok', '5 policies · $31,273', 1.12],
      ['Safeco', 'SAFECO', 'download', 'Preferred tenant, auto bundle credit', 'writes renters in the book', 0.94],
      ['Farmers', 'FARMER', 'portal', 'Farmers appointment, tenant policies', 'writes renters on the site', 1.15],
      ['Auto-Owners', 'AUTOWN', 'download', 'Preferred, tenant policies with auto', 'writes renters on the site', 1.04],
    ],
    'Landlord / Dwelling Fire': [
      ['Steadily', 'STEAD1', 'api', 'Landlord, tenant occupied or vacant', '5 policies · $18,747', 1.00],
      ['Foremost', 'FOREM1', 'portal', 'Dwelling fire, manufactured', '26 policies · $28,602', 1.10],
      ['American Modern Home', '', 'portal', 'Specialty and vacant dwelling', 'in the book, code to confirm', 1.05],
      ['Pacific Specialty', 'PACSP1', 'portal', 'High value and coastal', '13 policies · $26,614', 1.28],
      ['Safeco', 'SAFECO', 'download', 'Standard rental dwelling', 'writes landlord in the book', 1.02],
      ['Farmers', 'FARMER', 'portal', 'Farmers appointment, tenant-occupied rentals', 'writes landlord on the site', 1.17],
      ['Auto-Owners', 'AUTOWN', 'download', 'Preferred, tenant-occupied 1 to 4 units', 'writes landlord on the site', 1.08],
    ],
    'Umbrella': [
      ['Foremost', 'FOREM1', 'portal', 'Personal umbrella, underlying not required', '26 policies · $28,602', 1.00],
      ['Markel', 'MARKEL', 'portal', 'Personal umbrella $1M to $5M via PersonalUmbrella.com', 'writes umbrella in the book', 0.95],
      ['Mount Vernon Fire / USLI', 'USLI', 'portal', 'Excess personal liability, non-admitted, $1M and up', 'writes excess in the book', 1.65],
      ['Safeco', 'SAFECO', 'download', 'Umbrella with auto and home with us', 'writes umbrella in the book', 1.05],
      ['Liberty Mutual', 'LIBMU1', 'portal', 'Preferred, underlying with us', '6 policies · $11,104', 1.10],
      ['American Strategic', 'AMERSI', 'portal', 'Standard, underlying with us', '6 policies · $11,594', 1.15],
      ['National General', 'NATGEN', 'portal', 'Standard', '5 policies · $31,273', 1.20],
      ['Auto-Owners', 'AUTOWN', 'download', 'Personal umbrella with the household underlying', 'writes umbrella on the site', 1.02],
      ['Farmers', 'FARMER', 'portal', 'Personal umbrella, 1M to 5M', 'writes umbrella on the site', 1.09],
    ],
    'Collector Vehicle': [
      ['Hagerty', 'HAG', 'portal', 'Collector and classic, agreed value', 'writes collector in the book', 1.00],
      ['American Modern Home', '', 'portal', 'Collector, daily driver and special interest', 'in the book, code to confirm', 1.15],
      ['Auto-Owners', 'AUTOWN', 'download', 'Classic and collector, agreed value, limited use', 'writes collector on the site', 1.05],
    ],
    'Commercial Auto': [
      ['Progressive', 'PROGRE', 'api', 'Fleet and commercial', '11 policies · $19,695', 1.00],
      ['The Hartford', 'THEHA1', 'portal', 'Local radius, small fleet', 'in the book', 1.08],
      ['National General', 'NATGEN', 'portal', 'Light commercial', '5 policies · $31,273', 1.16],
      ['Burns & Wilcox AZ', '', 'portal', 'Wholesale, hard-to-place', 'in the book, code to confirm', 1.42],
      ['Mutual of Enumclaw', 'MUTENU', 'portal', 'Small fleet, local radius, preferred', 'writes commercial on the site', 1.12],
    ],
    'General Liability': [
      ['The Hartford', 'THEHA1', 'portal', 'Contractors and services', 'in the book', 1.00],
      ['Colonial General', '', 'portal', 'Specialty programs', 'in the book, code to confirm', 1.12],
      ['American Summit', '', 'portal', 'National Lloyds specialty', 'in the book, code to confirm', 1.20],
      ['Burns & Wilcox AZ', '', 'portal', 'Wholesale and E&S', 'in the book, code to confirm', 1.45]
    ],
    'Workers Comp': [
      ['The Hartford', 'THEHA1', 'portal', 'All classes, Arizona', 'in the book', 1.00],
      ['Colonial General', '', 'portal', 'Specialty programs', 'in the book, code to confirm', 1.14],
      ['Burns & Wilcox AZ', '', 'portal', 'Wholesale, hard-to-place', 'in the book, code to confirm', 1.38]
    ],
    'BOP': [
      ['The Hartford', 'THEHA1', 'portal', 'Retail, office, salon', 'in the book', 1.00],
      ['Nationwide General', '', 'portal', 'Standard small business', 'in the book, code to confirm', 1.08],
      ['Colonial General', '', 'portal', 'Specialty programs', 'in the book, code to confirm', 1.15],
      ['Burns & Wilcox AZ', '', 'portal', 'Wholesale and E&S', 'in the book, code to confirm', 1.40],
      ['Mutual of Enumclaw', 'MUTENU', 'portal', 'Small business, retail office and service', 'writes commercial on the site', 1.1],
    ]
  };

  /* a typical applicant per line, used when the portal quotes without asking every question */
  var TYPICAL = {
    'Auto': { year: '2019', miles: '12000', prior: 'Yes, continuous', viol: 'None', sr22: 'No', cov: '100/300/100' },
    'Home': { built: '2004', sqft: '2100', constr: 'Stucco on frame', roof: '8', dwell: '450000', claims: 'None', occ: 'Primary', pool: 'No', wind: 'Yes' },
    'Renters': { pp: '40000', liab: '300,000', claims: 'None', bldg: 'Apartment' },
    'Landlord / Dwelling Fire': { built: '1998', dwell: '320000', roof: '11', rent: '1850', occ: 'Tenant occupied', claims: 'None', constr: 'Stucco on frame' },
    'Umbrella': { under: '250/500', limit: '1,000,000', assets: '500k to 1M', claims: 'None', homes: '2' },
    'Collector Vehicle': { year: '1980', agreed: '18000', use: 'Pleasure driving', storage: 'Garage', miles: '2500' },
    'Commercial Auto': { units: '4', gvw: '10,001 to 26,000', radius: 'Local under 50 miles', drivers: 'All clean' },
    'General Liability': { rev: '850000', payroll: '320000', sub: 'Insured subs only', limit: '1,000,000' },
    'Workers Comp': { payroll: '320000', mod: '1.00', state: 'Arizona' },
    'BOP': { sqft: '2400', rev: '600000', bldg: 'Leased', alarm: 'Yes' }
  };

  function rate(line, a) {
    a = a || TYPICAL[line] || {};
    var adj = [], base = 0;
    var add = function (l, v) { if (v) adj.push({ l: l, v: v }); };
    if (line === 'Auto') {
      base = a.cov === 'State minimum' ? 900 : a.cov === '250/500/100 with comp and collision' ? 1580 : 1240;
      var y = +a.year || 2018;
      if (y >= 2020) add('vehicle 2020 or newer', 0.06); else if (y < 2010) add('vehicle older than 2010', -0.09);
      var m = +a.miles || 12000;
      if (m > 15000) add('over 15,000 miles a year', 0.08); else if (m < 9000) add('under 9,000 miles a year', -0.05);
      if (a.prior === 'Yes, continuous') add('continuous prior insurance', -0.06);
      if (a.prior === 'Yes, lapse') add('prior lapse', 0.14);
      if (a.prior === 'No') add('no prior insurance', 0.22);
      if (a.viol === 'One') add('one violation in 3 years', 0.18);
      if (a.viol === 'Two or more') add('two or more violations', 0.45);
      if (a.sr22 === 'Yes') add('SR-22 filing', 0.25);
    } else if (line === 'Home') {
      var d = +a.dwell || 450000; base = Math.max(720, Math.round(d / 450000 * 1890));
      var by = +a.built || 2000;
      if (by >= 2010) add('built 2010 or later', -0.06); else if (by < 1970) add('built before 1970', 0.25); else if (by < 1990) add('built 1970 to 1989', 0.12);
      var r = +a.roof || 10;
      if (r <= 5) add('new roof', -0.08); else if (r > 25) add('roof over 25 years', 0.30); else if (r > 15) add('roof over 15 years', 0.15);
      if (a.constr === 'Frame') add('frame construction', 0.06);
      if (a.constr === 'Masonry') add('masonry construction', -0.04);
      if (a.constr === 'Manufactured') add('manufactured home', 0.35);
      if (a.claims === 'One') add('one claim in 5 years', 0.15);
      if (a.claims === 'Two or more') add('two or more claims', 0.40);
      if (a.occ === 'Secondary') add('secondary residence', 0.18);
      if (a.occ === 'Rental') add('rental occupancy', 0.25);
      if (a.pool === 'Yes') add('pool or trampoline', 0.08);
      if (a.wind === 'No') add('no wind mitigation report', 0.06);
    } else if (line === 'Renters') {
      var pp = +a.pp || 40000; base = Math.max(180, Math.round(pp / 40000 * 290));
      if (a.liab === '300,000') add('$300,000 liability', 0.04);
      if (a.liab === '500,000') add('$500,000 liability', 0.09);
      if (a.claims === 'One') add('one claim', 0.15);
      if (a.claims === 'Two or more') add('two or more claims', 0.40);
      if (a.bldg === 'House') add('renting a house', 0.08);
      if (a.bldg === 'Condo') add('condo, building covered by HOA', -0.05);
    } else if (line === 'Landlord / Dwelling Fire') {
      var ld = +a.dwell || 320000; base = Math.round(ld / 320000 * 1420);
      var lr = +a.roof || 11;
      if (lr <= 5) add('new roof', -0.07); else if (lr > 20) add('roof over 20 years', 0.22);
      if (a.occ === 'Vacant') add('vacant dwelling', 0.30);
      if (a.occ === 'Short term rental') add('short term rental', 0.20);
      if (a.claims === 'One') add('one claim', 0.15);
      if (a.claims === 'Two or more') add('two or more claims', 0.45);
      if (a.constr === 'Manufactured') add('manufactured home', 0.30);
      if (a.constr === 'Frame') add('frame construction', 0.05);
      if (+a.rent > 2500) add('rent over $2,500', 0.08);
    } else if (line === 'Umbrella') {
      base = a.limit === '5,000,000' ? 760 : a.limit === '2,000,000' ? 520 : 410;
      if (a.under === '100/300') add('underlying limits at 100/300', 0.12);
      if (a.under === '500/500') add('underlying limits at 500/500', -0.08);
      if (a.claims === 'One') add('one claim', 0.20);
      if (a.claims === 'Two or more') add('two or more claims', 0.50);
      if (a.assets === 'Over 5M') add('net worth over $5M', 0.15);
    } else if (line === 'Collector Vehicle') {
      base = 374;
      var cy = +a.year || 1980;
      if (cy < 1980) add('pre-1980 collector', -0.10); else if (cy >= 2000) add('vehicle 2000 or newer', 0.30);
      var v = +a.agreed || 18000; base = Math.round(base * Math.max(0.6, Math.min(2.4, v / 18000)));
      if (a.use === 'Shows and club events') add('shows and club events only', -0.05);
      if (a.use === 'Occasional errands') add('occasional errands', 0.15);
      if (a.storage === 'Carport') add('carport storage', 0.10);
      if (a.storage === 'Open driveway') add('open driveway storage', 0.25);
      if (+a.miles > 5000) add('over 5,000 miles a year', 0.12);
    } else if (line === 'Commercial Auto') {
      base = Math.max(950, (+a.units || 4) * 950);
      if (a.gvw === 'Over 26,000') add('GVW over 26,000', 0.25); else if (a.gvw === '10,001 to 26,000') add('GVW 10,001 to 26,000', 0.10);
      if (a.radius === 'Long haul') add('long haul radius', 0.30); else if (a.radius === 'Intermediate') add('intermediate radius', 0.12);
      if (a.drivers === 'Major violation') add('major violation on a driver', 0.40); else if (a.drivers === 'One minor') add('one minor violation', 0.12);
    } else if (line === 'General Liability') {
      base = Math.round((+a.rev || 850000) / 850000 * 1680);
      if (a.sub === 'Uninsured subs') add('uninsured sub-contractors', 0.25); else if (a.sub === 'Insured subs only') add('insured subs only', -0.04);
      if (a.limit === '2,000,000') add('$2M occurrence limit', 0.18);
    } else if (line === 'Workers Comp') {
      base = Math.round((+a.payroll || 320000) / 320000 * 2450);
      var mod = parseFloat(a.mod); if (!isNaN(mod) && mod !== 1) add('experience mod ' + (mod > 1 ? 'above' : 'below') + ' 1.00', (mod - 1));
      if (a.state === 'Multi-state') add('multi-state payroll', 0.12);
    } else if (line === 'BOP') {
      base = Math.round((+a.rev || 600000) / 600000 * 2140);
      if (+a.sqft > 4000) add('over 4,000 square feet', 0.12);
      if (a.bldg === 'Owned') add('building owned', 0.05);
      if (a.alarm === 'No') add('no central alarm', 0.08);
    }
    var net = Math.round(base * (1 + adj.reduce(function (s, x) { return s + x.v; }, 0)));
    return { base: base, adj: adj, net: Math.max(120, net) };
  }

  /* appetite: when a carrier will not write the risk, say why */
  var DECLINE = {
    'GEICO': { Auto: function (a) { return a.viol === 'Two or more' ? 'more than one violation' : a.prior !== 'Yes, continuous' ? 'no continuous prior insurance' : a.cov === 'State minimum' ? 'will not write state minimum' : null; } },
    'Safeco': {
      Auto: function (a) { return a.prior === 'No' ? 'no prior insurance' : a.prior === 'Yes, lapse' ? 'prior lapse' : a.viol === 'Two or more' ? 'more than one violation' : null; },
      Home: function (a) { return a.constr === 'Manufactured' ? 'manufactured home' : (+a.roof > 25) ? 'roof over 25 years' : a.claims === 'Two or more' ? 'two or more claims' : null; },
      Renters: function (a) { return a.claims === 'Two or more' ? 'two or more claims' : null; },
      Umbrella: function (a) { return a.under === '100/300' ? 'underlying limits too low' : null; }
    },
    'Travelers': {
      Auto: function (a) { return a.viol === 'Two or more' ? 'more than one violation' : a.sr22 === 'Yes' ? 'SR-22 filing' : null; },
      Home: function (a) { return a.claims === 'Two or more' ? 'two or more claims' : (+a.roof > 20) ? 'roof over 20 years' : null; }
    },
    'Liberty Mutual': {
      Auto: function (a) { return a.sr22 === 'Yes' ? 'SR-22 filing' : a.viol === 'Two or more' ? 'more than one violation' : null; },
      Home: function (a) { return a.claims === 'Two or more' ? 'two or more claims' : null; },
      Umbrella: function (a) { return a.under === '100/300' ? 'underlying limits too low' : null; }
    },
    'Openly': { Home: function (a) { return a.constr === 'Manufactured' ? 'manufactured home' : (+a.roof > 15) ? 'roof over 15 years' : a.claims === 'Two or more' ? 'two or more claims' : null; } },
    'Pacific Specialty': { Home: function (a) { return (+a.dwell < 300000) ? 'dwelling below $300,000' : null; } },
    'Foremost': {
      Auto: function (a) { return a.sr22 === 'Yes' && !a.viol ? 'SR-22 with no filing history' : null; },
      Umbrella: function (a) { return a.claims === 'Two or more' ? 'two or more claims' : null; }
    },
    'Markel': { Umbrella: function (a) { return a.assets === 'Over 5M' ? 'net worth over $5M, needs a broker market' : null; } },
    'Mount Vernon Fire / USLI': { Umbrella: function (a) { return a.under === '100/300' ? 'underlying limits too low' : null; } },
    'Hagerty': { 'Collector Vehicle': function (a) { return (+a.year >= 2000) ? 'vehicle newer than 2000, write it on standard auto' : a.storage === 'Open driveway' ? 'open driveway storage' : null; } },
    'American Modern Home': { 'Collector Vehicle': function (a) { return (+a.year >= 2000) ? 'vehicle newer than 2000' : null; } }
  };

  function declineFor(line, carrier, a) {
    var rules = DECLINE[carrier]; if (!rules) return null;
    var fn = rules[line]; if (!fn) return null;
    try { return fn(a || TYPICAL[line] || {}); } catch (e) { return null; }
  }

  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }

  /* markets for a line: every carrier that writes it, its price on a typical risk,
     or the reason it will not write it */
  function marketsFor(line, answers, who) {
    var a = answers || TYPICAL[line] || {};
    var r = rate(line, a);
    return (MARKETS[line] || []).map(function (m) {
      var dead = declineFor(line, m[0], a);
      var jitter = 1 + ((hash(String(who || 'typical') + m[0]) % 80) - 40) / 1000;
      var prem = dead ? 0 : Math.round(r.net * m[5] * jitter / 10) * 10;
      return { carrier: m[0], code: m[1], path: m[2], appetite: dead ? ('Will not write this: ' + dead) : m[3], book: m[4], premium: prem, declined: dead || null };
    });
  }

  function quote(line, answers, carrier, who) {
    var a = answers || TYPICAL[line] || {};
    var dead = declineFor(line, carrier, a);
    if (dead) return { declined: dead };
    var row = (MARKETS[line] || []).filter(function (m) { return m[0] === carrier; })[0];
    if (!row) return { declined: 'not appointed for ' + line };
    var r = rate(line, a);
    var jitter = 1 + ((hash(String(who || 'typical') + carrier) % 80) - 40) / 1000;
    return { premium: Math.round(r.net * row[5] * jitter / 10) * 10, code: row[1], path: row[2], rated: r.net, adj: r.adj, base: r.base };
  }

  window.QE = {
    LINES: LINES, MARKETS: MARKETS, TYPICAL: TYPICAL,
    rate: rate, marketsFor: marketsFor, quote: quote, declineFor: declineFor
  };
})();
