/* GSTR-9 (annual return) and GSTR-9C (reconciliation statement): every table, prepared from the Tally books and the
   portal's auto-drafted GSTR-9, edited here, checked, and exported as the GSTN GSTR-9 JSON + a table-wise Excel. */
(function (root) {
  'use strict';
  const r2 = (n) => Math.round((+n || 0) * 100) / 100;
  const T5 = ['txval', 'iamt', 'camt', 'samt', 'csamt'], TX = ['iamt', 'camt', 'samt', 'csamt'], TV = ['txval'], AMT = ['amt'];
  const COL = { txval: 'Taxable value', iamt: 'IGST', camt: 'CGST', samt: 'SGST/UTGST', csamt: 'Cess', txpyble: 'Tax payable', paid: 'Paid (3B)', txpaid: 'Paid', amt: 'Amount', intr: 'Interest', fee: 'Late fee', pen: 'Penalty', itc: 'ITC' };
  const HEADS = [['iamt', 'Integrated tax'], ['camt', 'Central tax'], ['samt', 'State/UT tax'], ['csamt', 'Cess'], ['intr', 'Interest'], ['fee', 'Late fee'], ['pen', 'Penalty'], ['other', 'Others']];

  // [id, json path ('table6.supp_non_rchrg#ip' = item of that array), particulars, columns, options]
  const I = (id, path, label, cols, o = {}) => ({ id, path, label, cols, ...o });
  const D = (id, label, cols, calc, o = {}) => ({ id, label, cols, calc, ...o });
  const sum = (g, ids, c) => ids.reduce((a, id) => a + (id[0] === '-' ? -g(id.slice(1), c) : g(id, c)), 0);
  const S = (ids) => (g, c) => sum(g, ids, c);
  const itc3 = (tb, key, lab) => ['ip', 'cg', 'is'].map(t => I(`${tb}-${t}`, `table6.${key}#${t}`, `${lab} – ${{ ip: 'Inputs', cg: 'Capital goods', is: 'Input services' }[t]}`, TX));
  const ALL6B = ['6B-ip', '6B-cg', '6B-is'];

  const G9 = [
    { t: '4', title: 'Pt II · 4 – Outward supplies, advances and inward supplies on which tax is payable', rows: [
      I('4A', 'table4.b2c', 'Supplies made to un-registered persons (B2C)', T5), I('4B', 'table4.b2b', 'Supplies made to registered persons (B2B)', T5),
      I('4C', 'table4.exp', 'Zero-rated supply (export) on payment of tax (except to SEZ)', ['txval', 'iamt', 'csamt']), I('4D', 'table4.sez', 'Supply to SEZs on payment of tax', ['txval', 'iamt', 'csamt']),
      I('4E', 'table4.deemed', 'Deemed exports', T5), I('4F', 'table4.at', 'Advances on which tax has been paid but invoice not issued', T5),
      I('4G', 'table4.rchrg', 'Inward supplies on which tax is to be paid on reverse charge', T5), I('4G1', 'table4.ecom', 'Supplies on which e-commerce operator pays tax u/s 9(5)', T5),
      D('4H', 'Sub-total (A to G1)', T5, S(['4A', '4B', '4C', '4D', '4E', '4F', '4G', '4G1'])),
      I('4I', 'table4.cr_nt', 'Credit notes issued (–)', T5), I('4J', 'table4.dr_nt', 'Debit notes issued (+)', T5),
      I('4K', 'table4.amd_pos', 'Supplies / tax declared through amendments (+)', T5), I('4L', 'table4.amd_neg', 'Supplies / tax reduced through amendments (–)', T5),
      D('4M', 'Sub-total (I to L)', T5, S(['-4I', '4J', '4K', '-4L'])), D('4N', 'Supplies and advances on which tax is to be paid (H + M)', T5, S(['4H', '4M']))] },
    { t: '5', title: '5 – Outward supplies on which tax is not payable', rows: [
      I('5A', 'table5.zero_rtd', 'Zero-rated supply (export) without payment of tax', TV), I('5B', 'table5.sez', 'Supply to SEZs without payment of tax', TV),
      I('5C', 'table5.rchrg', 'Supplies on which tax is to be paid by the recipient on reverse charge', TV), I('5C1', 'table5.ecom_14', 'Supplies on which e-commerce operator pays tax u/s 9(5) (supplier side)', TV),
      I('5D', 'table5.exmt', 'Exempted', TV), I('5E', 'table5.nil', 'Nil rated', TV), I('5F', 'table5.non_gst', 'Non-GST supply (incl. no supply)', TV),
      D('5G', 'Sub-total (A to F)', TV, S(['5A', '5B', '5C', '5C1', '5D', '5E', '5F'])),
      I('5H', 'table5.cr_nt', 'Credit notes issued (–)', TV), I('5I', 'table5.dr_nt', 'Debit notes issued (+)', TV),
      I('5J', 'table5.amd_pos', 'Supplies declared through amendments (+)', TV), I('5K', 'table5.amd_neg', 'Supplies reduced through amendments (–)', TV),
      D('5L', 'Sub-total (H to K)', TV, S(['-5H', '5I', '5J', '-5K'])), D('5M', 'Turnover on which tax is not to be paid (G + L)', TV, S(['5G', '5L'])),
      D('5N', 'Total turnover, including advances (4N + 5M – 4G)', TV, S(['4N', '5M', '-4G']))] },
    { t: '6', title: 'Pt III · 6 – ITC availed during the financial year', rows: [
      I('6A', '', 'Total ITC availed through GSTR-3B (auto-filled by the portal)', TX, { auto: true }),
      ...itc3('6B', 'supp_non_rchrg', 'Inward supplies (other than imports and RCM)'),
      ...itc3('6C', 'supp_rchrg_unreg', 'Inward supplies from unregistered persons (RCM)'),
      ...itc3('6D', 'supp_rchrg_reg', 'Inward supplies from registered persons (RCM)'),
      I('6E-ip', 'table6.iog#ip', 'Import of goods (incl. from SEZ) – Inputs', ['iamt', 'csamt']), I('6E-cg', 'table6.iog#cg', 'Import of goods (incl. from SEZ) – Capital goods', ['iamt', 'csamt']),
      I('6F', 'table6.ios', 'Import of services (excluding from SEZ)', ['iamt', 'csamt']), I('6G', 'table6.isd', 'Input tax credit received from ISD', TX),
      I('6H', 'table6.itc_clmd', 'ITC reclaimed (other than B to G above)', TX),
      D('6I', 'Sub-total (B to H)', TX, S([...ALL6B, '6C-ip', '6C-cg', '6C-is', '6D-ip', '6D-cg', '6D-is', '6E-ip', '6E-cg', '6F', '6G', '6H'])),
      D('6J', 'Difference (I – A)', TX, S(['6I', '-6A'])),
      I('6K', 'table6.tran1', 'Transition credit through TRAN-I', ['camt', 'samt']), I('6L', 'table6.tran2', 'Transition credit through TRAN-II', ['camt', 'samt']),
      I('6M', 'table6.other', 'Any other ITC availed but not specified above', TX),
      D('6N', 'Sub-total (K to M)', TX, S(['6K', '6L', '6M'])), D('6O', 'Total ITC availed (I + N)', TX, S(['6I', '6N']))] },
    { t: '7', title: '7 – ITC reversed and ineligible ITC', rows: [
      I('7A', 'table7.rule37', 'As per Rule 37', TX), I('7A1', 'table7.rule37A', 'As per Rule 37A', TX), I('7B', 'table7.rule39', 'As per Rule 39', TX),
      I('7C', 'table7.rule42', 'As per Rule 42', TX), I('7D', 'table7.rule43', 'As per Rule 43', TX), I('7E', 'table7.sec17', 'As per section 17(5)', TX),
      I('7F', 'table7.revsl_tran1', 'Reversal of TRAN-I credit', ['camt', 'samt']), I('7G', 'table7.revsl_tran2', 'Reversal of TRAN-II credit', ['camt', 'samt']),
      I('7H', 'table7.other', 'Other reversals (describe)', TX, { desc: true }),
      D('7I', 'Total ITC reversed (A to H)', TX, S(['7A', '7A1', '7B', '7C', '7D', '7E', '7F', '7G', '7H'])),
      D('7J', 'Net ITC available for utilisation (6O – 7I)', TX, S(['6O', '-7I']))] },
    { t: '8', title: '8 – Other ITC related information', rows: [
      I('8A', '', 'ITC as per GSTR-2B (auto-filled by the portal)', TX, { auto: true }),
      D('8B', 'ITC as per sum total of 6B and 6H', TX, S([...ALL6B, '6H'])),
      I('8C', 'table8.itc_inwd_supp', 'ITC on inward supplies of this year availed in the next year (up to 30 Nov)', TX),
      D('8D', 'Difference [A – (B + C)]', TX, S(['8A', '-8B', '-8C'])),
      I('8E', 'table8.itc_nt_availd', 'ITC available but not availed', TX), I('8F', 'table8.itc_nt_eleg', 'ITC available but ineligible', TX),
      I('8G', 'table8.iog_taxpaid', 'IGST paid on import of goods (incl. from SEZ)', TX),
      D('8H', 'IGST credit availed on import of goods (6E)', TX, S(['6E-ip', '6E-cg'])), D('8I', 'Difference (G – H)', TX, S(['8G', '-8H'])),
      I('8J', 'table8.iog_nxt_yr', 'ITC available but not availed on import of goods', TX),
      D('8K', 'Total ITC to be lapsed in current year (E + F + J)', TX, S(['8E', '8F', '8J']))] },
    { t: '9', title: 'Pt IV · 9 – Tax paid as declared in returns filed during the year', heads: true, rows: HEADS.map(([h, l]) => I('9-' + h, 'table9.' + h, l, ['txpyble', 'paid'], { autoCols: ['paid'] })) },
    { t: '10', title: 'Pt V · 10–13 – Transactions of this year declared in the next year (up to 30 Nov)', rows: [
      I('10', 'table10.dbn_amd', 'Supplies / tax declared through amendments (+) (net of debit notes)', T5), I('11', 'table10.cdn_amd', 'Supplies / tax reduced through amendments (–) (net of credit notes)', T5),
      I('12', 'table10.itc_rvsl', 'Reversal of ITC availed during previous financial year', TX), I('13', 'table10.itc_availd', 'ITC availed for the previous financial year', TX)] },
    { t: '14', title: '14 – Differential tax paid on account of declaration in 10 and 11', heads: true, rows: HEADS.slice(0, 5).map(([h, l]) => I('14-' + h, 'table14.' + h, l, ['txpyble', 'txpaid'])) },
    { t: '15', title: 'Pt VI · 15 – Demands and refunds', rows: [
      I('15A', 'table15.rfd_clmd', 'Total refund claimed', TX), I('15B', 'table15.rfd_sanc', 'Total refund sanctioned', TX), I('15C', 'table15.rfd_rejt', 'Total refund rejected', TX),
      I('15D', 'table15.rfd_pend', 'Total refund pending', TX), I('15E', 'table15.tax_dmnd', 'Total demand of taxes', [...TX, 'intr', 'pen', 'fee']),
      I('15F', 'table15.tax_paid', 'Total taxes paid in respect of E above', [...TX, 'intr', 'pen', 'fee']), I('15G', 'table15.dmnd_pend', 'Total demands pending out of E above', [...TX, 'intr', 'pen', 'fee'])] },
    { t: '16', title: '16 – Supplies from composition taxpayers, deemed supply u/s 143 and goods sent on approval', rows: [
      I('16A', 'table16.comp_supp', 'Supplies received from composition taxpayers', TV), I('16B', 'table16.deemed_supp', 'Deemed supply u/s 143 (job work)', T5),
      I('16C', 'table16.not_returned', 'Goods sent on approval basis but not returned', T5)] }
  ];

  // GSTR-9C (self-certified reconciliation statement)
  const C5 = [['5B', 'Unbilled revenue at the beginning of the year', 1], ['5C', 'Unadjusted advances at the end of the year', 1], ['5D', 'Deemed supply under Schedule I', 1],
    ['5E', 'Credit notes issued after the end of the year but reflected in the annual return', 1], ['5F', 'Trade discounts accounted for in the audited FS but not permissible under GST', 1],
    ['5G', 'Turnover from April 2017 to June 2017 (–)', -1], ['5H', 'Unbilled revenue at the end of the year (–)', -1], ['5I', 'Unadjusted advances at the beginning of the year (–)', -1],
    ['5J', 'Credit notes accounted for in the audited FS but not permissible under GST (–)', -1], ['5K', 'Adjustments on account of supply of goods by SEZ units to DTA (–)', -1],
    ['5L', 'Turnover for the period under composition scheme (–)', -1], ['5M', 'Adjustments in turnover under section 15 and rules (+/–)', 1],
    ['5N', 'Adjustments in turnover due to foreign exchange fluctuations (+/–)', 1], ['5O', 'Adjustments in turnover due to reasons not listed above (+/–)', 1]];
  const RATES = [['9A', 5, 0], ['9B', 5, 1], ['9C', 12, 0], ['9D', 12, 1], ['9E', 18, 0], ['9F', 18, 1], ['9G', 28, 0], ['9H', 28, 1], ['9I', 3, 0], ['9J', 0.25, 0], ['9K', 0.1, 0], ['9K1', 40, 0], ['9K2', 0, 0]];
  const EXP = ['Purchases', 'Freight / carriage', 'Power and fuel', 'Imported goods (including from SEZ)', 'Rent and insurance', 'Goods lost, stolen, destroyed, written off or disposed of by gift or free samples',
    'Royalties', 'Employees’ cost (salaries, wages, bonus etc.)', 'Conveyance charges', 'Bank charges', 'Entertainment charges', 'Stationery expenses (including postage etc.)',
    'Repair and maintenance', 'Other miscellaneous expenses', 'Capital goods', 'Any other expense 1', 'Any other expense 2'];
  const C9 = [
    { t: 'c5', title: '9C Pt II · 5 – Reconciliation of turnover declared in audited financial statements with GSTR-9', rows: [
      I('c5A', '', 'Turnover (including exports) as per audited financial statements', AMT),
      ...C5.map(([id, l]) => I('c' + id, '', l, AMT)),
      D('c5P', 'Annual turnover after adjustments (A to O)', AMT, (g) => g('c5A', 'amt') + C5.reduce((a, [id, , s]) => a + s * g('c' + id, 'amt'), 0)),
      D('c5Q', 'Turnover as declared in the annual return (GSTR-9 5N)', AMT, (g) => g('5N', 'txval')),
      D('c5R', 'Un-reconciled turnover (P – Q)', AMT, S(['c5P', '-c5Q']).bind(null), { reason: 'c6' })] },
    { t: 'c7', title: '7 – Reconciliation of taxable turnover', rows: [
      D('c7A', 'Annual turnover after adjustments (5P)', AMT, (g) => g('c5P', 'amt')),
      I('c7B', '', 'Value of exempted, nil rated, non-GST supplies, no-supply turnover', AMT), I('c7C', '', 'Zero rated supplies without payment of tax', AMT),
      I('c7D', '', 'Supplies on which tax is to be paid by the recipient on reverse charge', AMT),
      D('c7E', 'Taxable turnover as per adjustments above (A – B – C – D)', AMT, (g) => g('c7A', 'amt') - g('c7B', 'amt') - g('c7C', 'amt') - g('c7D', 'amt')),
      D('c7F', 'Taxable turnover as per liability declared in GSTR-9 (4N – 4G)', AMT, (g) => g('4N', 'txval') - g('4G', 'txval')),
      D('c7G', 'Un-reconciled taxable turnover (E – F)', AMT, (g) => g('c7E', 'amt') - g('c7F', 'amt'), { reason: 'c8' })] },
    { t: 'c9', title: 'Pt III · 9 – Reconciliation of rate-wise liability and amount payable', rows: [
      ...RATES.map(([id, rt, rc]) => I('c' + id, '', rt ? `${rt}%${rc ? ' (reverse charge)' : ''}` : 'Other rates (enter the rate in the note)', T5)),
      I('c9L', '', 'Interest', TX), I('c9M', '', 'Late fee', TX), I('c9N', '', 'Penalty', TX), I('c9O', '', 'Others', TX),
      D('c9P', 'Total amount to be paid as per tables above', TX, S([...RATES.map(r => 'c' + r[0]), 'c9L', 'c9M', 'c9N', 'c9O'])),
      D('c9Q', 'Total amount paid as declared in the annual return (GSTR-9 table 9)', TX, (g, c) => g('9-' + c, 'paid')),
      D('c9R', 'Un-reconciled payment of amount (P – Q)', TX, S(['c9P', '-c9Q']), { reason: 'c10' })] },
    { t: 'c11', title: '11 – Additional amount payable but not paid (due to reasons in table 6, 8 and 10)', rows: [
      I('c11', '', 'Tax payable (rate-wise detail in the Excel; pay through DRC-03)', T5)] },
    { t: 'c12', title: 'Pt IV · 12 – Reconciliation of Net Input Tax Credit (ITC)', rows: [
      I('c12A', '', 'ITC availed as per audited annual financial statements (or books of account)', AMT),
      I('c12B', '', 'ITC booked in earlier financial years claimed in the current year (+)', AMT), I('c12C', '', 'ITC booked in the current year to be claimed in subsequent years (–)', AMT),
      D('c12D', 'ITC availed as per audited financial statements or books (A + B – C)', AMT, (g) => g('c12A', 'amt') + g('c12B', 'amt') - g('c12C', 'amt')),
      D('c12E', 'ITC claimed in the annual return (GSTR-9 7J)', AMT, (g) => TX.reduce((a, c) => a + g('7J', c), 0)),
      D('c12F', 'Un-reconciled ITC (D – E)', AMT, (g) => g('c12D', 'amt') - g('c12E', 'amt'), { reason: 'c13' })] },
    { t: 'c14', title: '14 – Reconciliation of ITC declared in GSTR-9 with ITC availed on expenses (optional)', rows: [
      ...EXP.map((l, i) => I('c14' + 'ABCDEFGHIJKLMNOPQ'[i], '', l, ['txval', 'itc'])),
      D('c14R', 'Total ITC eligible (A to Q)', ['txval', 'itc'], S(EXP.map((_, i) => 'c14' + 'ABCDEFGHIJKLMNOPQ'[i]))),
      D('c14S', 'ITC claimed in the annual return (GSTR-9 7J)', ['itc'], (g) => g('c12E', 'amt')),
      D('c14T', 'Un-reconciled ITC (R – S)', ['itc'], (g) => g('c14R', 'itc') - g('c14S', 'itc'), { reason: 'c15' })] },
    { t: 'c16', title: '16 – Tax payable on un-reconciled difference in ITC (from 13 and 15)', rows: [I('c16', '', 'Tax payable (pay through DRC-03)', TX)] }
  ];
  const REASONS = { c6: '6 – Reasons for un-reconciled turnover (5R)', c8: '8 – Reasons for un-reconciled taxable turnover (7G)', c10: '10 – Reasons for un-reconciled payment (9R)', c13: '13 – Reasons for un-reconciled ITC (12F)', c15: '15 – Reasons for un-reconciled ITC on expenses (14T)' };

  const SPECS = [...G9, ...C9];
  const ROWS = SPECS.flatMap(s => s.rows);
  const BY = Object.fromEntries(ROWS.map(r => [r.id, r]));
  const z = (cols) => Object.fromEntries(cols.map(c => [c, 0]));
  const pick = (o, cols) => Object.fromEntries(cols.map(c => [c, r2(o && o[c])]));

  // ---- the three sources -------------------------------------------------------------------
  function fromBooks(w) {
    const B = {}, t = (id, o) => { if (o) B[id] = pick(o, BY[id].cols); };
    const cgN = (o) => o ? { ...o, iamt: o.igst, camt: o.cgst, samt: o.sgst, csamt: o.cess } : null;
    t('4A', cgN(w.t4.b2c)); t('4B', cgN(w.t4.b2b)); t('4C', cgN(w.t4.exp_wp)); t('4D', cgN(w.t4.sez_wp)); t('4E', cgN(w.t4.deemed));
    t('4G', cgN(w.t4.rcm)); t('4I', cgN(w.t4.cn)); t('4J', cgN(w.t4.dn));
    t('5A', w.t5.exp_wop); t('5B', w.t5.sez_wop); t('5D', w.t5.exempt); t('5E', w.t5.nil); t('5F', w.t5.nongst); t('5H', w.t5.cn);
    t('6B-ip', cgN(w.t6.inputs)); t('6C-ip', cgN(w.t6.rcmUnreg)); t('6D-ip', cgN(w.t6.rcmReg)); t('6E-ip', cgN(w.t6.imports));
    if (w.t8A) t('8A', cgN(w.t8A));
    const pay = cgN({ txval: 0, igst: r2(w.out9.igst + w.t4.rcm.igst), cgst: r2(w.out9.cgst + w.t4.rcm.cgst), sgst: r2(w.out9.sgst + w.t4.rcm.sgst), cess: r2(w.out9.cess + w.t4.rcm.cess) });
    for (const h of TX) B['9-' + h] = { txpyble: pay[h], paid: 0 };
    // 9C defaults from the books
    B.c5A = { amt: w.turnover };
    B.c7B = { amt: r2(w.t5.exempt.txval + w.t5.nil.txval + w.t5.nongst.txval) }; B.c7C = { amt: r2(w.t5.exp_wop.txval + w.t5.sez_wop.txval) };
    const rateRows = (src, rc) => { for (const [k, v] of Object.entries(src || {})) { const rt = parseFloat(k); const hit = RATES.find(r => r[1] === rt && r[2] === rc) || RATES.find(r => r[0] === '9K2');
      const id = 'c' + hit[0], o = B[id] ||= z(T5); o.txval = r2(o.txval + v.txval); o.iamt = r2(o.iamt + v.igst); o.camt = r2(o.camt + v.cgst); o.samt = r2(o.samt + v.sgst); o.csamt = r2(o.csamt + v.cess); } };
    rateRows(w.rates, 0); rateRows(w.rcmRates, 1);
    B.c12A = { amt: r2(w.t6Books.igst + w.t6Books.cgst + w.t6Books.sgst + w.t6Books.cess) };
    const hs = (L) => (L || []).filter(h => h.txval).map(h => ({ hsn_sc: String(h.hsn || ''), desc: '', uqc: h.uqc || 'NA', qty: r2(h.qty), rt: +h.rt || 0, txval: r2(h.txval), iamt: r2(h.igst), camt: r2(h.cgst), samt: r2(h.sgst), csamt: r2(h.cess) }));
    return { vals: B, hsn17: hs(w.hsnOut), hsn18: hs(w.hsnIn) };
  }

  // Auto-drafted GSTR-9 from the portal (GSTR-9 → Prepare offline → Download → JSON), or a saved/filed GSTR-9 JSON
  function findRet(j, depth = 0) {
    if (!j || typeof j !== 'object' || depth > 6) return null;
    if (j.table4 || j.table6 || j.table9 || j.table5) return j;
    for (const k of Object.keys(j)) { const r = findRet(j[k], depth + 1); if (r) return r; }
    return null;
  }
  const trimKeys = (o) => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.trim(), trimKeys(v)])) : o;
  function fromPortal(json) {
    const t = trimKeys(findRet(json));
    if (!t) throw new Error('This is not a GSTR-9 JSON – download it from GSTR-9 → Prepare offline → Download (auto-drafted details), or a saved GSTR-9.');
    const P = {}; let n = 0;
    for (const r of ROWS) {
      if (!r.path) continue;
      const [p, typ] = r.path.split('#'), [tb, key] = p.split('.');
      let o = t[tb] && t[tb][key];
      if (Array.isArray(o)) o = typ ? o.find(x => x.itc_typ === typ) : o[0];
      if (!o || typeof o !== 'object') continue;
      if (tb === 'table9') {
        const paid = o.total_tax_paid != null ? +o.total_tax_paid : (+o.txpaid_cash || 0) + ['iamt', 'camt', 'samt', 'csamt'].reduce((a, h) => a + (+o['tax_paid_itc_' + h] || 0), 0);
        P[r.id] = { txpyble: r2(o.txpyble), paid: r2(paid) }; n++; continue;
      }
      P[r.id] = pick(o, r.cols); if (r.desc && o.desc) P[r.id].desc = o.desc; n++;
    }
    const t6 = t.table6 || {}, t8 = t.table8 || {};
    const a6 = t6.itc_3b || t6.total_itc_availed; if (a6) { P['6A'] = pick(a6, TX); n++; }
    const a8 = t8.itc_2b || t8.itc_2a; if (a8) { P['8A'] = pick(a8, TX); n++; }
    if (Array.isArray(t.table7 && t.table7.other) && t.table7.other.length) { const o = t.table7.other.reduce((a, x) => { for (const c of TX) a[c] = r2(a[c] + (+x[c] || 0)); return a; }, z(TX)); o.desc = t.table7.other.map(x => x.desc).filter(Boolean).join('; '); P['7H'] = o; }
    const items = (x) => (x && Array.isArray(x.items) ? x.items : []).map(i => ({ hsn_sc: String(i.hsn_sc || ''), desc: i.desc || '', uqc: i.uqc || 'NA', qty: r2(i.qty), rt: +i.rt || 0, txval: r2(i.txval), iamt: r2(i.iamt), camt: r2(i.camt), samt: r2(i.samt), csamt: r2(i.csamt) }));
    if (!n) throw new Error('No GSTR-9 figures were found in this file.');
    return { vals: P, gstin: t.gstin || '', fp: t.fp || '', hsn17: items(t.table17), hsn18: items(t.table18), fields: n };
  }

  // ---- the working: final values (F) + derived values ---------------------------------------
  function newModel(books, saved) {
    const F = {};
    for (const r of ROWS) if (!r.calc) F[r.id] = { ...z(r.cols), ...((books && books.vals[r.id]) || {}) };
    const m = { F, hsn17: books ? books.hsn17 : [], hsn18: books ? books.hsn18 : [], reasons: {}, notes: {} };
    if (saved && saved.F) { for (const [id, v] of Object.entries(saved.F)) if (F[id]) Object.assign(F[id], v); m.hsn17 = saved.hsn17 || m.hsn17; m.hsn18 = saved.hsn18 || m.hsn18; m.reasons = saved.reasons || {}; m.notes = saved.notes || {}; }
    return m;
  }
  // put the portal figures in: the auto-filled cells always, the rest when asked (one table or all)
  function applyPortal(m, portal, tables) {
    for (const r of ROWS) {
      const v = portal.vals[r.id]; if (!v || r.calc) continue;
      if (r.auto) { m.F[r.id] = { ...m.F[r.id], ...pick(v, r.cols) }; continue; }
      if (r.autoCols) for (const c of r.autoCols) m.F[r.id][c] = r2(v[c]);
      const tb = SPECS.find(s => s.rows.includes(r)).t;
      if (tables && (tables === '*' || tables.includes(tb))) { for (const c of r.cols) if (!(r.autoCols || []).includes(c)) m.F[r.id][c] = r2(v[c]); if (v.desc) m.F[r.id].desc = v.desc; }
    }
    if (tables && (tables === '*' || tables.includes('17')) && portal.hsn17.length) m.hsn17 = portal.hsn17.map(x => ({ ...x }));
    if (tables && (tables === '*' || tables.includes('18')) && portal.hsn18.length) m.hsn18 = portal.hsn18.map(x => ({ ...x }));
  }
  function applyBooks(m, books, tables) {
    for (const r of ROWS) {
      if (r.calc || r.auto) continue;
      const tb = SPECS.find(s => s.rows.includes(r)).t; if (tables !== '*' && !tables.includes(tb)) continue;
      const v = books.vals[r.id] || {};
      for (const c of r.cols) if (!(r.autoCols || []).includes(c)) m.F[r.id][c] = r2(v[c]);
    }
    if (tables === '*' || tables.includes('17')) m.hsn17 = books.hsn17.map(x => ({ ...x }));
    if (tables === '*' || tables.includes('18')) m.hsn18 = books.hsn18.map(x => ({ ...x }));
  }
  function compute(m) {
    const V = {};
    const g = (id, c) => { if (V[id]) return +V[id][c] || 0; return +((m.F[id] || {})[c]) || 0; };
    for (const r of ROWS) if (r.calc) { V[r.id] = {}; for (const c of r.cols) V[r.id][c] = r2(r.calc(g, c)); }
    // 11: what 9R says is still to be paid (positive only), unless entered
    return { V, g };
  }
  const val = (m, V, id, c) => r2(V[id] ? V[id][c] : (m.F[id] || {})[c]);

  // ---- checks ----------------------------------------------------------------------------------
  function checks(m, ctx = {}) {
    const { V, g } = compute(m), out = [], add = (lvl, tb, msg) => out.push({ lvl, tb, msg });
    const inr = (n) => (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    const heads = (id) => TX.map(c => [c, g(id, c)]).filter(([, v]) => Math.abs(v) >= 1);
    const nm = { iamt: 'IGST', camt: 'CGST', samt: 'SGST', csamt: 'Cess' };
    if (!ctx.gstin) add('err', '', 'The client has no GSTIN – add it on the Clients tab before exporting the JSON.');
    if (!ctx.portal) add('info', '', 'Portal figures not loaded – load the auto-drafted GSTR-9 JSON to fill 6A, 8A and the tax paid in table 9, and to compare 4 and 5 with GSTR-1.');
    const tt = g('5N', 'txval');
    if (ctx.aato != null) {
      if (ctx.aato <= 2e7) add('info', '', `Aggregate turnover ₹${inr(ctx.aato)} – GSTR-9 is optional up to ₹2 crore.`);
      if (ctx.aato > 5e7) add('info', 'c5', `Aggregate turnover above ₹5 crore – GSTR-9C (self-certified) has to be filed with GSTR-9.`);
      else add('info', 'c5', 'GSTR-9C is required only when aggregate turnover is above ₹5 crore.');
    }
    // 4N tax vs table 9 tax payable
    for (const c of TX) { const d = r2(g('4N', c) - g('9-' + c, 'txpyble')); if (Math.abs(d) >= 1) add('warn', '9', `${nm[c]}: tax in 4N (₹${inr(g('4N', c))}) differs from tax payable in table 9 (₹${inr(g('9-' + c, 'txpyble'))}) by ₹${inr(d)}.`); }
    // table 9 payable vs paid
    for (const [h, l] of HEADS) { const d = r2(g('9-' + h, 'txpyble') - g('9-' + h, 'paid')); if (d >= 1 && ctx.portal) add('err', '9', `${l}: ₹${inr(d)} payable but not paid – pay it through DRC-03 (with interest) before filing GSTR-9.`); }
    // 6J
    for (const [c, v] of heads('6J')) add('warn', '6', `6J ${nm[c]}: ITC in 6B–6H is ₹${inr(Math.abs(v))} ${v > 0 ? 'more' : 'less'} than GSTR-3B (6A). ${v > 0 ? 'Extra ITC cannot be claimed through GSTR-9.' : 'Check the split of 6B–6H.'}`);
    if (g('6A', 'iamt') + g('6A', 'camt') + g('6A', 'samt') === 0 && g('6I', 'iamt') + g('6I', 'camt') + g('6I', 'samt') > 0) add('warn', '6', '6A (ITC availed in GSTR-3B) is blank – load the portal JSON or type it from the system-computed summary.');
    const split = ['6B-cg', '6B-is'].some(id => TX.some(c => g(id, c)));
    if (!split && TX.some(c => g('6B-ip', c))) add('info', '6', '6B is all under “Inputs” – split it into inputs, capital goods and input services as per your ledgers.');
    // 8D
    for (const [c, v] of heads('8D')) add(v < 0 ? 'warn' : 'info', '8', v < 0 ? `8D ${nm[c]}: ITC taken (₹${inr(-v)}) is more than GSTR-2B – this is the usual notice point; keep the invoice-wise reasons ready.` : `8D ${nm[c]}: ₹${inr(v)} in GSTR-2B not taken – explain it in 8E / 8F (not availed / ineligible) as applicable.`);
    if (!TX.some(c => g('8A', c))) add('warn', '8', '8A (ITC as per GSTR-2B) is blank – load the portal JSON, or the year’s GSTR-2B files in step 3.');
    // HSN
    const hsTot = (L) => r2(L.reduce((a, h) => a + (+h.txval || 0), 0));
    const out17 = r2(g('5N', 'txval'));
    if (m.hsn17.length && Math.abs(hsTot(m.hsn17) - out17) > Math.max(1, out17 * 0.01)) add('warn', '17', `HSN outward (17) totals ₹${inr(hsTot(m.hsn17))}, turnover 5N is ₹${inr(out17)} – they should match.`);
    if (!m.hsn17.length && out17) add('warn', '17', 'Table 17 (HSN outward) is empty.');
    const minLen = ctx.aato > 5e7 ? 6 : 4;
    const shortH = [...m.hsn17, ...m.hsn18].filter(h => String(h.hsn_sc || '').replace(/\D/g, '').length < minLen);
    if (shortH.length) add('warn', '17', `${shortH.length} HSN line(s) have fewer than ${minLen} digits or no HSN (${shortH.slice(0, 4).map(h => h.hsn_sc || 'blank').join(', ')}).`);
    // 9C
    if (Math.abs(g('c5R', 'amt')) >= 1) add(m.reasons.c6 ? 'info' : 'warn', 'c5', `9C 5R: un-reconciled turnover ₹${inr(g('c5R', 'amt'))} (${g('c5R', 'amt') > 0 ? 'audited more than GSTR-9' : 'GSTR-9 more than audited'})${m.reasons.c6 ? '' : ' – give the reasons in table 6'}.`);
    if (Math.abs(g('c7G', 'amt')) >= 1) add(m.reasons.c8 ? 'info' : 'warn', 'c7', `9C 7G: un-reconciled taxable turnover ₹${inr(g('c7G', 'amt'))}${m.reasons.c8 ? '' : ' – give the reasons in table 8'}.`);
    for (const c of TX) { const v = g('c9R', c); if (Math.abs(v) >= 1) add(v > 0 ? 'warn' : 'info', 'c9', `9C 9R ${nm[c]}: ${v > 0 ? `₹${inr(v)} less paid than rate-wise liability – show in table 11 and pay through DRC-03` : `₹${inr(-v)} paid more than rate-wise liability`}.`); }
    if (Math.abs(g('c12F', 'amt')) >= 1) add(m.reasons.c13 ? 'info' : 'warn', 'c12', `9C 12F: un-reconciled ITC ₹${inr(g('c12F', 'amt'))}${m.reasons.c13 ? '' : ' – give the reasons in table 13'}.`);
    if (g('c5A', 'amt') === r2(ctx.booksTurnover) && ctx.booksTurnover) add('info', 'c5', '9C 5A is the turnover from Tally – replace it with the audited figure if different.');
    if (m.F['7H'] && TX.some(c => m.F['7H'][c]) && !m.F['7H'].desc) add('warn', '7', '7H has an amount but no description.');
    return out;
  }

  // ---- export: GSTR-9 JSON in GSTN's format ------------------------------------------------------
  function toJson(m, { gstin, fy }) {
    const { V } = compute(m);
    const fp = '03' + (+String(fy).slice(0, 4) + 1);
    const out = { gstin, fp };
    const nz = (o) => Object.values(o).some(v => typeof v === 'number' && v !== 0);
    for (const s of G9) {
      const tbObj = {};
      for (const r of s.rows) {
        if (!r.path || r.calc) continue;
        const [p, typ] = r.path.split('#'), key = p.split('.')[1], v = m.F[r.id];
        if (s.t === '9') { tbObj[key] = { txpyble: r2(v.txpyble) }; continue; }
        const o = pick(v, r.cols);
        if (typ) { const arr = tbObj[key] ||= []; arr.push({ itc_typ: typ, ...o }); continue; }
        if (r.desc) { if (nz(o)) tbObj[key] = [{ desc: v.desc || 'Other reversal', ...o }]; continue; }
        if (s.t === '14') { if (nz(o)) tbObj[key] = o; continue; }
        tbObj[key] = o;
      }
      const name = 'table' + ({ 10: 10, 14: 14, 15: 15, 16: 16 }[s.t] || s.t);
      const any = Object.values(tbObj).some(x => Array.isArray(x) ? x.some(nz) : nz(x));
      if (['4', '5', '6', '9'].includes(s.t) || any) out[name] = tbObj;
    }
    // arrays the schema wants with at least one row
    for (const k of ['supp_rchrg_unreg', 'supp_rchrg_reg']) if (out.table6 && !out.table6[k]) out.table6[k] = ['ip', 'cg', 'is'].map(t => ({ itc_typ: t, iamt: 0, camt: 0, samt: 0, csamt: 0 }));
    const items = (L) => L.filter(h => h.hsn_sc && (+h.txval || +h.qty)).map(h => {
      const it = { hsn_sc: String(h.hsn_sc).replace(/\D/g, '').slice(0, 8), uqc: /^99/.test(h.hsn_sc) ? 'NA' : (h.uqc || 'OTH'), qty: /^99/.test(h.hsn_sc) ? 0 : r2(h.qty), isconcesstional: 'N', rt: +h.rt || 0, txval: r2(h.txval), iamt: r2(h.iamt), camt: r2(h.camt), samt: r2(h.samt), csamt: r2(h.csamt) };
      if (h.desc) it.desc = String(h.desc).slice(0, 1000);
      return it; });
    if (items(m.hsn17).length) out.table17 = { items: items(m.hsn17) };
    if (items(m.hsn18).length) out.table18 = { items: items(m.hsn18) };
    void V;
    return out;
  }

  // ---- Excel ------------------------------------------------------------------------------------------
  function sheets(m, { gstin, fy, name, books, portal }) {
    const { V } = compute(m);
    const one = (specs, title) => {
      const rows = [[title + ' – ' + (name || '') + ' – ' + (gstin || '') + ' – FY ' + fy], ['Prepared in GST Desk from Tally books' + (portal ? ' and the portal’s auto-drafted GSTR-9' : '') + '. Check before filing.'], []];
      for (const s of specs) {
        const cols = [...new Set(s.rows.flatMap(r => r.cols))];
        rows.push([s.title], ['Table', 'Particulars', ...cols.map(c => COL[c] || c), 'Note']);
        for (const r of s.rows) {
          const v = r.calc ? V[r.id] : m.F[r.id];
          rows.push([r.id.replace(/^c/, '').replace(/^9-/, '9 '), r.label + (r.desc && m.F[r.id].desc ? ` (${m.F[r.id].desc})` : ''), ...cols.map(c => r.cols.includes(c) ? r2(v[c]) : ''), m.notes[r.id] || (r.calc ? 'computed' : r.auto ? 'portal' : '')]);
          if (r.reason) rows.push(['', 'Reasons: ' + (m.reasons[r.reason] || '—')]);
        }
        rows.push([]);
      }
      return rows;
    };
    const hs = (title, L) => [[title], ['HSN/SAC', 'Description', 'UQC', 'Quantity', 'Rate %', 'Taxable value', 'IGST', 'CGST', 'SGST/UTGST', 'Cess'], ...L.map(h => [h.hsn_sc, h.desc || '', h.uqc, h.qty, h.rt, h.txval, h.iamt, h.camt, h.samt, h.csamt])];
    const ch = checks(m, { gstin, portal, booksTurnover: books && books.vals.c5A && books.vals.c5A.amt, aato: compute(m).g('5N', 'txval') });
    const cmp = [['Books vs portal (auto-drafted) vs final – FY ' + fy], [], ['Table', 'Particulars', 'Column', 'Books', 'Portal', 'Final']];
    for (const s of G9) for (const r of s.rows) { if (r.calc) continue; for (const c of r.cols) { const b = books && books.vals[r.id] ? r2(books.vals[r.id][c]) : '', p = portal && portal.vals[r.id] ? r2(portal.vals[r.id][c]) : '', f = r2(m.F[r.id][c]); if (b || p || f) cmp.push([r.id, r.label, COL[c] || c, b, p, f]); } }
    return [
      { name: 'GSTR-9', rows: one(G9, 'GSTR-9'), money: [2, 3, 4, 5, 6, 7, 8, 9], widths: [8, 64, 16, 14, 14, 14, 12, 12, 12, 30] },
      { name: 'Table 17 HSN outward', rows: hs('Table 17 – HSN-wise summary of outward supplies', m.hsn17), money: [5, 6, 7, 8, 9], widths: [12, 30, 8, 12, 8, 16, 14, 14, 14, 12] },
      { name: 'Table 18 HSN inward', rows: hs('Table 18 – HSN-wise summary of inward supplies', m.hsn18), money: [5, 6, 7, 8, 9], widths: [12, 30, 8, 12, 8, 16, 14, 14, 14, 12] },
      { name: 'GSTR-9C', rows: one(C9, 'GSTR-9C (self-certified)'), money: [2, 3, 4, 5, 6], widths: [8, 70, 16, 14, 14, 14, 12, 30] },
      { name: 'Books vs portal', rows: cmp, money: [3, 4, 5], widths: [8, 60, 14, 16, 16, 16] },
      { name: 'Checks', rows: [['Level', 'Table', 'Check'], ...ch.map(c => [c.lvl === 'err' ? 'Must fix' : c.lvl === 'warn' ? 'Check' : 'Note', c.tb.replace(/^c/, '9C '), c.msg])], widths: [10, 8, 120] }
    ];
  }

  // ---- editor ------------------------------------------------------------------------------------------
  const fmt = (n) => (+n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (s) => { const v = parseFloat(String(s).replace(/,/g, '').replace(/[^0-9.\-]/g, '')); return isNaN(v) ? 0 : r2(v); };

  function render(el, ctx) {
    // ctx: { m, books, portal, tab, gstin, fy, onChange(), onAction(kind, arg) }
    const { m, books, portal } = ctx;
    const { V } = compute(m);
    const ch = checks(m, { gstin: ctx.gstin, portal, booksTurnover: books && books.vals.c5A && books.vals.c5A.amt, aato: V['5N'] ? V['5N'].txval : 0 });
    const tab = ctx.tab || '9';
    const nErr = ch.filter(c => c.lvl === 'err').length, nWarn = ch.filter(c => c.lvl === 'warn').length;
    const srcLine = (r, c) => {
      if (r.calc) return '';
      const b = books && books.vals[r.id] ? r2(books.vals[r.id][c]) : null, p = portal && portal.vals[r.id] ? r2(portal.vals[r.id][c]) : null, f = r2(m.F[r.id][c]);
      const bits = [];
      if (b != null && b !== f) bits.push(`<span title="Tally books">B ${fmt(b)}</span>`);
      if (p != null && p !== f) bits.push(`<span title="Portal (auto-drafted)">P ${fmt(p)}</span>`);
      return bits.length ? `<div class="g9src">${bits.join(' · ')}</div>` : '';
    };
    const table = (s) => {
      const cols = [...new Set(s.rows.flatMap(r => r.cols))];
      const isG9 = !s.t.startsWith('c');
      const flag = ch.filter(c => c.tb === s.t);
      return `<details class="g9tb" ${ctx.open && ctx.open.has(s.t) ? 'open' : ''} data-t="${s.t}"><summary><b>${esc(s.title)}</b>${flag.length ? ` <span class="g9badge ${flag.some(f => f.lvl === 'err') ? 'err' : flag.some(f => f.lvl === 'warn') ? 'warn' : ''}">${flag.length}</span>` : ''}</summary>
        ${isG9 && s.t !== '9' && s.t !== '14' ? `<div class="row g9btns">${books ? `<button class="link" data-g9a="books" data-t="${s.t}">Fill this table from books</button>` : ''}${portal ? `<button class="link" data-g9a="portal" data-t="${s.t}">Fill this table from portal</button>` : ''}</div>` : ''}
        <div class="tbl-wrap" style="max-height:none"><table class="tbl g9t"><thead><tr><th>Table</th><th>Particulars</th>${cols.map(c => `<th class="n">${COL[c] || c}</th>`).join('')}</tr></thead><tbody>
        ${s.rows.map(r => `<tr class="${r.calc ? 'sum' : ''}"><td>${esc(r.id.replace(/^c/, '').replace(/^9-/, '9 ').replace(/^14-/, '14 '))}</td><td class="g9lab">${esc(r.label)}${r.auto ? ' <span class="small muted">(portal)</span>' : ''}${r.desc ? `<br><input class="g9desc" data-id="${r.id}" data-c="desc" value="${esc(m.F[r.id].desc || '')}" placeholder="Description">` : ''}</td>
          ${cols.map(c => !r.cols.includes(c) ? '<td></td>' : r.calc ? `<td class="n" data-d="${r.id}|${c}">${fmt(V[r.id][c])}</td>`
            : `<td class="n"><input class="g9in" data-id="${r.id}" data-c="${c}" value="${fmt(m.F[r.id][c])}" inputmode="decimal"${(r.autoCols || []).includes(c) && portal ? ' readonly title="From the portal"' : ''}>${srcLine(r, c)}</td>`).join('')}</tr>
          ${r.reason ? `<tr><td></td><td colspan="${cols.length + 1}"><label class="small">${esc(REASONS[r.reason])}<textarea class="g9rs" data-r="${r.reason}" rows="2" style="width:100%">${esc(m.reasons[r.reason] || '')}</textarea></label></td></tr>` : ''}`).join('')}
        </tbody></table></div></details>`;
    };
    const hsnTable = (k, title) => `<details class="g9tb" ${ctx.open && ctx.open.has(k === 'hsn17' ? '17' : '18') ? 'open' : ''} data-t="${k === 'hsn17' ? '17' : '18'}"><summary><b>${title}</b> <span class="small muted">${m[k].length} line(s) · ₹${fmt(m[k].reduce((a, h) => a + (+h.txval || 0), 0))}</span></summary>
      <div class="row g9btns">${books ? `<button class="link" data-g9a="books" data-t="${k === 'hsn17' ? '17' : '18'}">Fill from books</button>` : ''}${portal && portal[k].length ? `<button class="link" data-g9a="portal" data-t="${k === 'hsn17' ? '17' : '18'}">Fill from portal</button>` : ''}<button class="link" data-g9a="hsnadd" data-k="${k}">+ Add a line</button></div>
      <div class="tbl-wrap"><table class="tbl g9t"><thead><tr><th>HSN/SAC</th><th>Description</th><th>UQC</th><th class="n">Qty</th><th class="n">Rate %</th><th class="n">Taxable value</th><th class="n">IGST</th><th class="n">CGST</th><th class="n">SGST</th><th class="n">Cess</th><th></th></tr></thead><tbody>
      ${m[k].map((h, i) => `<tr>${['hsn_sc', 'desc', 'uqc', 'qty', 'rt', 'txval', 'iamt', 'camt', 'samt', 'csamt'].map(f => `<td${['hsn_sc', 'desc', 'uqc'].includes(f) ? '' : ' class="n"'}><input class="g9h${f === 'desc' ? ' g9hd' : ['hsn_sc', 'uqc'].includes(f) ? ' g9hs' : ''}" data-k="${k}" data-i="${i}" data-f="${f}" value="${['hsn_sc', 'desc', 'uqc'].includes(f) ? esc(h[f] || '') : f === 'qty' || f === 'rt' ? (+h[f] || 0) : fmt(h[f])}"></td>`).join('')}<td><button class="link" data-g9a="hsndel" data-k="${k}" data-i="${i}" title="Remove">✕</button></td></tr>`).join('')}
      </tbody></table></div></details>`;
    if (ctx.open) el.querySelectorAll('details.g9tb').forEach(d => { if (d.open) ctx.open.add(d.dataset.t); else ctx.open.delete(d.dataset.t); });
    el.innerHTML = `<div class="g9ed">
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0">
        <div class="tabs" role="tablist">${[['9', 'GSTR-9'], ['9c', 'GSTR-9C'], ['chk', `Checks${nErr + nWarn ? ` (${nErr ? nErr + ' to fix, ' : ''}${nWarn} to check)` : ' ✓'}`]].map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" data-g9tab="${k}">${l}</button>`).join('')}</div>
        <span style="flex:1"></span>
        <button class="primary" data-g9a="json"${ctx.gstin ? '' : ' disabled title="Add the client GSTIN first"'}>Download GSTR-9 JSON</button>
        <button data-g9a="xlsx">Download GSTR-9 &amp; 9C (Excel)</button>
        <button class="link" data-g9a="expand">${ctx.open && ctx.open.size > 3 ? 'Collapse all' : 'Expand all'}</button>
      </div>
      <p class="small muted" style="margin:0 0 8px">Every white cell can be edited. Under a cell, <b>B</b> is the figure in the Tally books and <b>P</b> the portal's auto-drafted figure, shown when they differ from what is entered. Your entries are saved for this client and year on this computer.</p>
      ${tab === '9' ? G9.map(table).join('') + hsnTable('hsn17', 'Pt VI · 17 – HSN-wise summary of outward supplies') + hsnTable('hsn18', '18 – HSN-wise summary of inward supplies') : ''}
      ${tab === '9c' ? C9.map(table).join('') : ''}
      ${tab === 'chk' ? (ch.length ? `<ul class="g9chk">${ch.map(c => `<li class="${c.lvl}"><b>${c.lvl === 'err' ? 'Fix' : c.lvl === 'warn' ? 'Check' : 'Note'}</b>${c.tb ? ` · ${c.tb.startsWith('c') ? '9C table ' + c.tb.slice(1) : 'table ' + c.tb}` : ''} – ${esc(c.msg)}</li>`).join('')}</ul>` : '<p>No problems found.</p>') : ''}
    </div>`;
  }

  function wire(el, ctx) {
    const recalc = () => {
      const { V } = compute(ctx.m);
      el.querySelectorAll('[data-d]').forEach(td => { const [id, c] = td.dataset.d.split('|'); td.textContent = fmt(V[id][c]); });
      ctx.onChange(false);
    };
    el.addEventListener('change', (e) => {
      const t = e.target, m = ctx.m;
      if (t.classList.contains('g9in')) { m.F[t.dataset.id][t.dataset.c] = num(t.value); t.value = fmt(m.F[t.dataset.id][t.dataset.c]); recalc(); }
      else if (t.classList.contains('g9desc')) { m.F[t.dataset.id].desc = t.value.trim(); ctx.onChange(false); }
      else if (t.classList.contains('g9rs')) { m.reasons[t.dataset.r] = t.value.trim(); ctx.onChange(false); }
      else if (t.classList.contains('g9h')) { const h = m[t.dataset.k][+t.dataset.i], f = t.dataset.f; h[f] = ['hsn_sc', 'desc', 'uqc'].includes(f) ? t.value.trim().toUpperCase().slice(0, f === 'desc' ? 1000 : 8) : num(t.value); if (f === 'desc') h.desc = t.value.trim(); if (!['hsn_sc', 'desc', 'uqc', 'qty', 'rt'].includes(f)) t.value = fmt(h[f]); ctx.onChange(false); }
    });
    el.addEventListener('toggle', (e) => { const d = e.target; if (d.classList && d.classList.contains('g9tb')) { if (d.open) ctx.open.add(d.dataset.t); else ctx.open.delete(d.dataset.t); } }, true);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-g9tab],[data-g9a]'); if (!b) return;
      if (b.dataset.g9tab) { ctx.tab = b.dataset.g9tab; ctx.onChange(true); return; }
      const a = b.dataset.g9a, m = ctx.m;
      if (a === 'books') { applyBooks(m, ctx.books, [b.dataset.t]); ctx.onChange(true); }
      else if (a === 'portal') { applyPortal(m, ctx.portal, [b.dataset.t]); ctx.onChange(true); }
      else if (a === 'hsnadd') { m[b.dataset.k].push({ hsn_sc: '', desc: '', uqc: 'NOS', qty: 0, rt: 18, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 }); ctx.onChange(true); }
      else if (a === 'hsndel') { m[b.dataset.k].splice(+b.dataset.i, 1); ctx.onChange(true); }
      else if (a === 'expand') { const all = el.querySelectorAll('details.g9tb'); const openAll = !(ctx.open.size > 3); all.forEach(d => { d.open = openAll; if (openAll) ctx.open.add(d.dataset.t); else ctx.open.delete(d.dataset.t); }); ctx.onChange(true); }
      else ctx.onAction(a);
    });
  }

  root.GSTAnnual = { G9, C9, ROWS, fromBooks, fromPortal, newModel, applyPortal, applyBooks, compute, checks, toJson, sheets, render, wire, val };
})(typeof window !== 'undefined' ? window : globalThis);
