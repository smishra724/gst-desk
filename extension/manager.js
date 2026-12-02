/* Client manager page */
(function () {
  'use strict';
  const G = window.GSTR;
  const K = G.KEYS;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let profiles = [];
  let mappings = {};
  let currentId = null;
  let saveTimer = null;

  /* ---------- storage ---------- */
  const store = {
    async load() {
      const r = await chrome.storage.local.get([K.profiles, K.mappings, K.settings]);
      profiles = (r[K.profiles] || []).map(G.normalizeProfile);
      mappings = r[K.mappings] || {};
      const s = r[K.settings] || {};
      currentId = s.lastProfile && profiles.some(p => p.id === s.lastProfile) ? s.lastProfile : (profiles[0] && profiles[0].id) || null;
    },
    async save() {
      await chrome.storage.local.set({ [K.profiles]: profiles });
    },
    async saveSettings(patch) {
      const r = await chrome.storage.local.get(K.settings);
      await chrome.storage.local.set({ [K.settings]: { ...(r[K.settings] || {}), ...patch } });
    }
  };

  let openRegFor = null;
  const current = () => profiles.find(p => p.id === currentId) || null;
  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  const setPath = (obj, path, v) => {
    const ks = path.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = v;
  };

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function queueSave() {
    const p = current();
    if (p) p.updated = new Date().toISOString();
    const s = $('#saved');
    if (s) s.textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      await store.save();
      const s2 = $('#saved');
      if (s2) s2.textContent = 'Saved';
      renderList();
    }, 350);
  }

  const displayName = (p) => G.displayName(p);

  /* ---------- sidebar ---------- */
  function renderList() {
    const q = ($('#search').value || '').trim().toLowerCase();
    const list = $('#client-list');
    const items = profiles
      .filter(p => !q || [displayName(p), p.partA.legalName, p.partA.pan, p.business.tradeName, p.gstin].join(' ').toLowerCase().includes(q))
      .sort((a, b) => displayName(a).localeCompare(displayName(b)));
    list.innerHTML = items.map(p => {
      const errs = G.validate(p).filter(e => e.level === 'error').length;
      const badge = errs ? `<span class="badge err">${errs} to fix</span>` : '<span class="badge ok">Ready</span>';
      return `<li><button data-open="${p.id}" aria-current="${p.id === currentId}">
        <span class="nm">${esc(displayName(p))}</span>
        <span class="meta">${p.gstin ? `<span class="badge mono">${esc(p.gstin)}</span>` : `<span class="badge">${p.status === 'new' ? 'New registration' : esc(G.CONSTITUTIONS[p.constitution].label)}</span>`}${badge}</span>
      </button></li>`;
    }).join('');
    $('#empty-list').hidden = profiles.length > 0;
  }

  /* ---------- field builders ---------- */
  function fld(path, label, o = {}) {
    const p = current();
    const v = getPath(p, path) ?? '';
    const span = o.span ? ` s${o.span}` : '';
    const id = 'f_' + path.replace(/\./g, '_');
    const req = o.req ? ' class="req"' : '';
    let control;
    if (o.type === 'select') {
      const opts = (o.options || []).map(x => {
        const [val, txt] = Array.isArray(x) ? x : [x, x];
        return `<option value="${esc(val)}"${String(val) === String(v) ? ' selected' : ''}>${esc(txt)}</option>`;
      }).join('');
      control = `<select id="${id}" data-path="${path}"><option value="">Select…</option>${opts}</select>`;
    } else if (o.type === 'seg') {
      control = `<div class="seg" role="radiogroup" aria-label="${esc(label)}">${(o.options || []).map(x => {
        const [val, txt] = Array.isArray(x) ? x : [x, x];
        return `<label><input type="radio" name="${id}" data-path="${path}" value="${esc(val)}"${String(val) === String(v) ? ' checked' : ''}>${esc(txt)}</label>`;
      }).join('')}</div>`;
      return `<div class="f${span}" data-wrap="${path}"><span class="lbl${o.req ? ' req' : ''}">${esc(label)}</span>${control}<span class="msg"></span>${o.help ? `<span class="help">${esc(o.help)}</span>` : ''}</div>`;
    } else if (o.type === 'textarea') {
      control = `<textarea id="${id}" data-path="${path}" placeholder="${esc(o.placeholder || '')}">${esc(v)}</textarea>`;
    } else {
      const t = o.type || 'text';
      const extra = [
        o.upper ? 'class="upper" data-upper="1"' : '',
        o.digits ? 'inputmode="numeric" data-digits="1"' : '',
        o.maxlength ? `maxlength="${o.maxlength}"` : '',
        o.placeholder ? `placeholder="${esc(o.placeholder)}"` : '',
        o.list ? `list="${o.list}"` : ''
      ].join(' ');
      control = `<input id="${id}" type="${t}" data-path="${path}" value="${esc(v)}" ${extra} autocomplete="off">`;
    }
    return `<div class="f${span}" data-wrap="${path}"><label for="${id}"${req}>${esc(label)}</label>${control}<span class="msg"></span>${o.help ? `<span class="help">${esc(o.help)}</span>` : ''}</div>`;
  }

  /* ---------- portal lists (districts, jurisdiction) ---------- */
  let lists = { districts: {}, juris: {} };
  const loadLists = async () => { lists = await GSTLists.all(); lists.districts = lists.districts || {}; lists.juris = lists.juris || {}; };
  function selectHtml(path, label, options, o = {}) {
    const p = current();
    const v = getPath(p, path) ?? '';
    const id = 'f_' + path.replace(/\./g, '_');
    const opts = options.slice();
    if (v && !opts.includes(v)) opts.unshift(v);
    return `<div class="f s${o.span || 4}" data-wrap="${path}"><label for="${id}"${o.req ? ' class="req"' : ''}>${esc(label)}</label>
      <select id="${id}" data-path="${path}"${o.disabled ? ' disabled' : ''}><option value="">${esc(o.empty || 'Select…')}</option>${opts.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <span class="msg"></span>${o.help ? `<span class="help">${o.help}</span>` : ''}</div>`;
  }
  function districtField(path, state, o = {}) {
    const fromPortal = state && lists.districts[state] && lists.districts[state].length ? lists.districts[state] : null;
    const list = state ? (fromPortal || (window.GST_DISTRICTS || {})[state] || []) : [];
    const help = !state ? '' : fromPortal ? '<span class="muted">List from the GST portal</span>'
      : `<button class="link" data-act="load-districts" title="Reads the exact district names the GST portal uses">Use the GST portal's exact list</button>`;
    const html = selectHtml(path, 'District', list, { ...o, disabled: !state, empty: !state ? 'Choose the state first' : 'Select district…', help });
    return state ? html.replace('</select>', '<option value="__other">Other – type the name…</option></select>') : html;
  }
  function jurisdictionBlock(p) {
    const state = p.ppob.address.state || p.partA.state;
    const b = p.business;
    const j = (state && lists.juris[state]) || (b.stateWard || b.commissionerate ? { ward: [], comm: {} } : null);
    const rec = 'Let the GST portal recommend (from the location)';
    if (!j) {
      return `<div class="sub-h"><span>Jurisdiction</span></div>
        <div class="f s12"><div class="note">${state ? `The GST portal's ward, commissionerate, division and range lists for <b>${esc(state)}</b> load here after GST Desk visits the <b>Principal Place of Business</b> tab on the portal once (it reads them automatically, or press <b>Learn jurisdiction lists</b> in the panel there).` : 'Choose the state of the business address first.'}
          Until then the portal's own recommendation (from the business location) is kept.</div></div>`;
    }
    const comms = Object.keys(j.comm || {});
    const divs = b.commissionerate && j.comm[b.commissionerate] ? Object.keys(j.comm[b.commissionerate]) : [];
    const ranges = b.commissionerate && b.division && j.comm[b.commissionerate] ? (j.comm[b.commissionerate][b.division] || []) : [];
    return `<div class="sub-h"><span>Jurisdiction – lists from the GST portal for ${esc(state)}</span></div>
      ${selectHtml('business.stateWard', 'State: sector / circle / ward / charge / unit', j.ward || [], { span: 6, empty: rec })}
      ${selectHtml('business.commissionerate', 'Centre: commissionerate', comms, { span: 6, empty: rec })}
      ${selectHtml('business.division', 'Centre: division', divs, { span: 6, empty: b.commissionerate ? (divs.length ? 'Select division…' : 'Not loaded – press “Learn jurisdiction lists” on the portal') : 'Choose the commissionerate first', disabled: !b.commissionerate })}
      ${selectHtml('business.range', 'Centre: range', ranges, { span: 6, empty: b.division ? (ranges.length ? 'Select range…' : 'Not loaded yet') : 'Choose the division first', disabled: !b.division })}`;
  }

  function hsnRow(path, label, max, ph) {
    const v = getPath(current(), path) || '';
    const id = 'f_' + path.replace(/\./g, '_');
    return `<div class="hsn-row" data-wrap="${path}"><label for="${id}">${esc(label)}</label>
      <input id="${id}" type="text" data-path="${path}" value="${esc(v)}" inputmode="numeric" data-digits="1" maxlength="${max}" placeholder="${esc(ph)}" autocomplete="off">
      <span class="hsn-desc muted" data-hsn-desc="${path}">${v ? 'Looking up…' : ''}</span><span class="msg"></span></div>`;
  }
  async function showHsnDesc(path) {
    const el = $(`[data-hsn-desc="${CSS.escape(path)}"]`);
    if (!el) return;
    const code = getPath(current(), path) || '';
    if (!code) { el.textContent = ''; el.className = 'hsn-desc muted'; return; }
    if (code.length < 2) { el.textContent = ''; return; }
    el.textContent = 'Looking up…';
    const d = await GSTHsn.describe(code);
    if ((getPath(current(), path) || '') !== code) return;
    if (!d) { el.textContent = ''; return; }
    el.className = 'hsn-desc' + (d.bad ? ' bad' : d.source === 'chapter' ? ' muted' : '');
    el.textContent = d.desc + (d.source === 'chapter' && !d.bad ? ' (chapter only – load the HSN list for exact text)' : !d.exact && !d.bad ? ` (heading ${d.code})` : '');
  }
  async function hsnSourceNote() {
    const el = $('#hsn-src');
    if (!el) return;
    const info = await GSTHsn.dirInfo();
    el.innerHTML = info
      ? `Descriptions from the GST portal's HSN directory (${info.count.toLocaleString('en-IN')} codes, loaded ${new Date(info.date).toLocaleDateString('en-IN')}). <button class="link" data-act="hsn-import">Load a newer file</button>`
      : `Descriptions come from the GST portal's HSN search when online, otherwise the chapter name. For exact descriptions offline: <a href="${GSTHsn.PORTAL_SEARCH_PAGE}" target="_blank" rel="noopener">open the portal's HSN search</a>, click <b>Download HSN Directory in Excel Format</b>, then <button class="link" data-act="hsn-import">load that file here</button>.`;
  }
  let hsnSearchT = null;
  async function runHsnSearch() {
    const q = ($('#hsn-q') || {}).value || '';
    const box = $('#hsn-res');
    if (!box) return;
    if (q.trim().length < 2) { box.innerHTML = ''; return; }
    box.innerHTML = '<p class="small muted">Searching…</p>';
    const kind = $('#hsn-kind').value;
    const res = await GSTHsn.search(q, kind);
    if (($('#hsn-q') || {}).value !== q) return;
    box.innerHTML = res.length ? res.map(r => `<button type="button" class="hsn-hit" data-hsn-pick="${esc(r.code)}" data-kind="${kind}"><b>${esc(r.code)}</b> ${esc(r.desc)}${r.chapter ? ' <span class="muted">(chapter)</span>' : ''}</button>`).join('')
      : '<p class="small muted">Nothing found. Try another word, or load the HSN directory below.</p>';
  }

  function addressBlock(base, o = {}) {
    return [
      fld(`${base}.building`, 'Building / Flat no.', { span: 3, req: true }),
      fld(`${base}.floor`, 'Floor no.', { span: 2 }),
      fld(`${base}.premises`, 'Name of premises / building', { span: 4 }),
      fld(`${base}.road`, 'Road / Street', { span: 3 }),
      fld(`${base}.locality`, 'Locality / Sub-locality', { span: 4 }),
      fld(`${base}.city`, 'City / Town / Village', { span: 4, req: true }),
      fld(`${base}.landmark`, 'Nearby landmark', { span: 4 }),
      districtField(`${base}.district`, getPath(current(), `${base}.state`) || (base === 'ppob.address' ? current().partA.state : ''), { span: 4, req: o.districtReq }),
      fld(`${base}.state`, 'State', { span: 4, type: 'select', options: G.STATES }),
      fld(`${base}.pin`, 'PIN code', { span: 2, req: true, digits: true, maxlength: 6 })
    ].join('');
  }

  /* ---------- editor ---------- */
  function renderEditor() {
    const p = current();
    const ed = $('#editor');
    if (!p) {
      ed.innerHTML = `<div class="welcome"><h2>Add a client to get started</h2>
        <p>Fill in an entity once — Part A, business details, promoters, address, HSN/SAC. Then open the GST portal, pick the client in the panel and press <b>Fill this page</b> on each tab. You type every CAPTCHA and OTP and click Save &amp; Continue yourself.</p>
        <p style="margin-top:14px"><button class="primary" data-act="new">+ New client</button></p></div>`;
      return;
    }
    const C = G.CONSTITUTIONS[p.constitution];
    const constOpts = Object.entries(G.CONSTITUTIONS).map(([k, c]) => [k, c.label]);
    const slotKeys = new Set(GSTDocs.slots(p).map(s => s.key));
    const dz = (key, cls = 'f s12') => slotKeys.has(key) ? `<div class="doc-in ${cls}" data-doc-slot="${esc(key)}"></div>` : '';
    const pos = p.ppob.possession;
    const yesno = [['yes', 'Yes'], ['no', 'No']];

    const people = p.persons.map((x, i) => {
      const b = `persons.${i}`;
      const isCo = p.constitution.endsWith('company') || p.constitution === 'llp';
      return `<div class="person" data-person="${i}">
        <div class="ph">
          <h4>${esc(C.person)} ${p.persons.length > 1 ? i + 1 : ''}${G.fullName(x) ? ' · ' + esc(G.fullName(x)) : ''}</h4>
          <div class="acts">
            <label class="sig"><input type="radio" name="signatory" data-act="signatory" data-i="${i}"${x.isSignatory ? ' checked' : ''}> Authorised signatory</label>
            ${p.persons.length > C.min ? `<button class="danger small" data-act="remove-person" data-i="${i}">Remove</button>` : ''}
          </div>
        </div>
        <div class="pb"><div class="grid">
          ${fld(`${b}.firstName`, 'First name', { span: 4, req: true })}
          ${fld(`${b}.middleName`, 'Middle name', { span: 4 })}
          ${fld(`${b}.lastName`, 'Last name', { span: 4 })}
          ${fld(`${b}.fatherFirst`, "Father's first name", { span: 4, req: true })}
          ${fld(`${b}.fatherMiddle`, "Father's middle name", { span: 4 })}
          ${fld(`${b}.fatherLast`, "Father's last name", { span: 4 })}
          ${fld(`${b}.dob`, 'Date of birth', { span: 3, type: 'date', req: true })}
          ${fld(`${b}.gender`, 'Gender', { span: 5, type: 'seg', options: G.GENDERS, req: true })}
          ${fld(`${b}.designation`, 'Designation / Status', { span: 4, type: 'select', options: C.designations })}
          ${fld(`${b}.mobile`, 'Mobile', { span: 3, type: 'tel', req: true, digits: true, maxlength: 10 })}
          ${fld(`${b}.email`, 'Email', { span: 5, type: 'email', req: true })}
          ${fld(`${b}.telephone`, 'Telephone with STD', { span: 4 })}
          ${fld(`${b}.pan`, 'PAN', { span: 3, req: true, upper: true, maxlength: 10 })}
          ${fld(`${b}.aadhaar`, 'Aadhaar number', { span: 3, digits: true, maxlength: 12, help: 'Needed for Aadhaar authentication' })}
          ${isCo ? fld(`${b}.din`, p.constitution === 'llp' ? 'DPIN / DIN' : 'DIN', { span: 3, digits: true, maxlength: 8 }) : ''}
          ${fld(`${b}.citizen`, 'Citizen of India', { span: 3, type: 'seg', options: yesno })}
          <div class="f s12 doc-trio"><span class="lbl">Documents – details are filled in automatically</span><div class="trio">
            ${dz(`person:${x.id}:pan`, '')}${dz(`person:${x.id}:photo`, '')}${dz(`person:${x.id}:aadhaar`, '')}${dz(`person:${x.id}:aadhaarBack`, '')}</div></div>
          <div class="sub-h"><span>Residential address</span><button class="link" data-act="copy-ppob" data-i="${i}">Copy business address</button></div>
          ${addressBlock(`${b}.address`)}
        </div></div>
      </div>`;
    }).join('');

    const docs = G.documents(p).map(d => `<li>${esc(d)}</li>`).join('');

    ed.innerHTML = `
      <div class="ed-head">
        <div>
          <h2>${esc(displayName(p))}</h2>
          <div class="sub"><span class="badge">${esc(C.label)}</span><span id="saved" class="saved">Saved</span></div>
        </div>
        <div class="ed-actions">
          ${p.status === 'new' ? `<button class="primary" data-act="file-reg" title="Opens the GST portal and types all these details into the registration form">▶ ${p.trn ? 'Continue filing (TRN ' + esc(p.trn) + ')' : 'File registration on GST portal'}</button>` : ''}
          <button data-act="duplicate">Duplicate</button>
          <button class="danger" data-act="delete">Delete</button>
        </div>
      </div>

      <details class="issues" id="issues" open></details>

      <section class="card"><header><h3><span class="step">1</span>Client</h3></header><div class="body"><div class="grid">
        ${fld('nickname', 'Short name for your list', { span: 6, placeholder: 'e.g. Sharma Traders – Pune' })}
        ${fld('constitution', 'Constitution of business', { span: 6, type: 'select', options: constOpts, req: true })}
        ${fld('status', 'This client is', { span: 6, type: 'seg', options: [['registered', 'Already registered (has GSTIN)'], ['new', 'Applying for new registration']] })}
      </div></div></section>

      <section class="card"><header><h3><span class="step">2</span>GST ID, password &amp; Tally</h3><span class="hint">${p.caDesk && p.caDesk.cid ? '<span class="pill ok" title="Kept in step with the client master in CA Desk">🔗 Linked to CA Desk</span>' : '<a href="https://smishra724.github.io/ca-desk/#gstdesk" target="_blank" title="Open CA Desk → GST Desk to add or link this client">Not linked to CA Desk</a>'}</span></header><div class="body"><div class="grid">
        ${fld('gstin', 'GSTIN', { span: 4, upper: true, maxlength: 15, req: p.status === 'registered', placeholder: '27AABCS1234K1Z5' })}
        ${fld('portal.username', 'GST ID (portal username)', { span: 4, req: p.status === 'registered', placeholder: 'User ID used on gst.gov.in' })}
        <div class="f s4" data-wrap="portal.password"><label for="pw">GST password</label>
          <div class="pw-row"><input type="password" id="pw" autocomplete="new-password" placeholder="${p.portal.passwordEnc ? '•••••••• saved' : 'not saved'}">
          <button type="button" data-act="save-pw">Save</button>${p.portal.passwordEnc ? '<button type="button" data-act="show-pw" title="Show saved password">Show</button>' : ''}</div>
          <span class="msg"></span><span class="help">${p.portal.passwordEnc ? 'Saved (encrypted) – fills in automatically on the GST portal' : 'Type it once – saved automatically (encrypted). Or type it on the GST login page; GST Desk saves it after you log in.'}</span></div>
        ${fld('tally.company', 'Company name in Tally', { span: 8, placeholder: 'Exactly as shown in TallyPrime', help: 'Used by “Tally & GST work”' })}
        <div class="f s12 import-row"><button type="button" class="primary" data-act="import-portal">⬇ Import all details from GST portal</button>
          <span class="help">Logs in with this GST ID and password (you type the CAPTCHA), reads the client's registration profile – names, address, partners/directors, business activities, HSN/SAC, jurisdiction – and fills this client master.${p.importedAt ? ` Last imported ${esc(new Date(p.importedAt).toLocaleString())}.` : ''}</span></div>
      </div></div></section>

      <details class="reg-wrap" ${p.status === 'new' || openRegFor === p.id ? 'open' : ''}><summary>Registration details${p.status === 'new' ? '' : p.importedAt ? ' – imported from the GST portal' : ' (only needed for a new GST registration, or import them from the GST portal)'}</summary>

      <section class="card"><header><h3><span class="step">A</span>Part A – New registration</h3><span class="hint">OTPs go to this mobile and email</span></header><div class="body"><div class="grid">
        ${fld('partA.legalName', 'Legal name of business (exactly as per PAN)', { span: 8, req: true })}
        ${fld('partA.pan', 'PAN of business', { span: 4, req: true, upper: true, maxlength: 10, help: `4th letter should be ${C.panChar}` })}
        ${dz('entity:pan')}
        ${p.constitution === 'proprietorship' && p.persons[0] ? `<div class="f s12"><span class="lbl">Proprietor's PAN card – fills the legal name, PAN and the proprietor's details</span>${dz(`person:${p.persons[0].id}:pan`, '')}</div>` : ''}
        ${fld('partA.state', 'State / UT', { span: 4, type: 'select', options: G.STATES, req: true })}
        ${districtField('partA.district', p.partA.state, { span: 4, req: true })}
        ${fld('partA.mobile', 'Mobile of authorised signatory', { span: 4, type: 'tel', req: true, digits: true, maxlength: 10 })}
        ${fld('partA.email', 'Email of authorised signatory', { span: 6, type: 'email', req: true })}
      </div></div></section>

      <section class="card"><header><h3><span class="step">B</span>Business details</h3></header><div class="body"><div class="grid">
        ${fld('business.tradeName', 'Trade name', { span: 6 })}
        ${fld('business.reason', 'Reason to obtain registration', { span: 6, type: 'select', options: G.REASONS, req: true })}
        ${fld('business.commencementDate', 'Date of commencement of business', { span: 4, type: 'date', req: true })}
        ${fld('business.liabilityDate', 'Date liability to register arises', { span: 4, type: 'date', help: 'Leave blank to use commencement date' })}
        ${fld('business.composition', 'Opt for composition', { span: 2, type: 'seg', options: yesno })}
        ${fld('business.casual', 'Casual taxable person', { span: 2, type: 'seg', options: yesno })}
        ${fld('business.rule14A', 'Opt for registration under Rule 14A (simplified registration)', { span: 6, type: 'seg', options: yesno, help: 'Only if output tax on supplies to registered persons is up to ₹2.5 lakh a month. Needs Aadhaar authentication of the signatory and a promoter; approval in 3 working days.' })}
        ${C.idLabel ? fld('business.regNo', C.idLabel, { span: 6, upper: true, help: C.idHint || '' }) : ''}
        ${C.idLabel ? fld('business.regDate', p.constitution === 'partnership' ? 'Date of registration' : 'Date of incorporation', { span: 3, type: 'date' }) : ''}
        ${dz('entity:constitution')}
        ${jurisdictionBlock(p)}
      </div></div></section>

      <section class="card"><header><h3><span class="step">C</span>${esc(C.people)}</h3>
        <span class="hint">${C.min > 1 ? `At least ${C.min}. ` : ''}Mark one as authorised signatory.</span></header>
        <div class="body">${people}
          ${p.persons.length < C.max ? `<button data-act="add-person">+ Add ${esc(C.person.toLowerCase())}</button>` : ''}
          ${slotKeys.has('entity:authorisation') ? `<div class="grid" style="margin-top:12px">${dz('entity:authorisation')}</div>` : ''}
        </div></section>

      <section class="card"><header><h3><span class="step">D</span>Principal place of business</h3>
        <button class="link" data-act="copy-sig-addr">Copy signatory’s residential address</button></header><div class="body"><div class="grid">
        ${addressBlock('ppob.address', { districtReq: true })}
        ${fld('ppob.latitude', 'Latitude', { span: 3, placeholder: 'optional' })}
        ${fld('ppob.longitude', 'Longitude', { span: 3, placeholder: 'optional' })}
        ${fld('ppob.officeEmail', 'Office email', { span: 6, type: 'email' })}
        ${fld('ppob.officeMobile', 'Office mobile', { span: 3, type: 'tel', digits: true, maxlength: 10 })}
        ${fld('ppob.officePhone', 'Office telephone with STD', { span: 3 })}
        ${fld('ppob.possession', 'Nature of possession of premises', { span: 6, type: 'select', options: G.POSSESSION, req: true })}
        ${dz('entity:address')}
        ${!pos || pos === 'Rented' || pos === 'Leased' ? dz('entity:rent') : ''}
        ${!pos || pos === 'Consent' || pos === 'Shared' ? dz('entity:consent') : ''}
        <div class="f s12" data-wrap="ppob.activities"><span class="lbl req">Nature of business activity at this premises</span>
          <div class="checks">${G.ACTIVITIES.map(a => `<label><input type="checkbox" data-multi="ppob.activities" value="${esc(a)}"${p.ppob.activities.includes(a) ? ' checked' : ''}>${esc(a)}</label>`).join('')}</div>
          <span class="msg"></span></div>
      </div></div></section>

      <section class="card"><header><h3><span class="step">E</span>Goods and services</h3><span class="hint">Top 5 each · description shown under each code</span></header><div class="body">
        <div class="hsn-find"><input type="search" id="hsn-q" placeholder="Find a code by product or service name, e.g. laptop, transport, accounting" aria-label="Find HSN or SAC by name">
          <select id="hsn-kind" aria-label="Goods or services"><option value="goods">Goods (HSN)</option><option value="sac">Services (SAC)</option></select></div>
        <div id="hsn-res" class="hsn-res"></div>
        <div class="hsn-rows">${p.goods.hsn.map((_, i) => hsnRow(`goods.hsn.${i}`, `HSN ${i + 1}`, 8, i ? '' : 'e.g. 8471')).join('')}</div>
        <div class="hsn-rows" style="margin-top:10px">${p.goods.sac.map((_, i) => hsnRow(`goods.sac.${i}`, `SAC ${i + 1}`, 6, i ? '' : 'e.g. 998314')).join('')}</div>
        <div class="f s12" data-wrap="goods"><span class="msg"></span></div>
        <p class="small muted" id="hsn-src" style="margin:10px 0 0"></p>
        <input type="file" id="hsn-file" accept=".xlsx" hidden>
      </div></section>

      <section class="card"><header><h3><span class="step">F</span>Other details</h3><span class="hint">Optional</span></header><div class="body"><div class="grid">
        ${fld('aadhaarAuth', 'Opt for Aadhaar authentication', { span: 4, type: 'seg', options: yesno, help: 'Usually Yes – avoids physical verification' })}
        <div class="sub-h"><span>Bank account</span></div>
        ${fld('bank.accountNo', 'Account number', { span: 4, digits: true })}
        ${fld('bank.ifsc', 'IFSC', { span: 4, upper: true, maxlength: 11 })}
        ${fld('bank.accountType', 'Account type', { span: 4, type: 'select', options: G.ACCOUNT_TYPES })}
        ${dz('entity:bank')}
        <div class="sub-h"><span>State specific information</span></div>
        ${fld('stateInfo.ptEC', 'Professional tax EC no.', { span: 3 })}
        ${fld('stateInfo.ptRC', 'Professional tax RC no.', { span: 3 })}
        ${fld('stateInfo.exciseLicense', 'State excise licence no.', { span: 3 })}
        ${fld('stateInfo.exciseHolder', 'Excise licence holder name', { span: 3 })}
        ${fld('notes', 'Your notes', { span: 12, type: 'textarea', placeholder: 'Anything to remember for this client' })}
      </div></div></section>

      <details class="small muted doc-check"><summary>Documents needed for this constitution</summary><ul class="docs">${docs}</ul></details>
      <input type="file" id="doc-file" accept="application/pdf,image/jpeg,image/png" hidden>
      </details>`;
    refreshValidation();
    renderDocs();
    if (p.status === 'new' || true) {
      [...p.goods.hsn.map((_, i) => `goods.hsn.${i}`), ...p.goods.sac.map((_, i) => `goods.sac.${i}`)].forEach(showHsnDesc);
      hsnSourceNote();
    }
    autoLoadDistricts(p);
  }
  let districtsRequested = false;
  function autoLoadDistricts(p) {
    return; // built-in list is always available; the portal list is loaded on request
    // eslint-disable-next-line no-unreachable
    if (!chrome.tabs || districtsRequested || p.status !== 'new' || Object.keys(lists.districts).length) return;
    try { if (sessionStorage.getItem('gstf_dist_req')) return; sessionStorage.setItem('gstf_dist_req', '1'); } catch (_) { /* ignore */ }
    requestDistricts(true);
  }
  function requestDistricts(auto) {
    districtsRequested = true;
    chrome.tabs.create({ url: 'https://reg.gst.gov.in/registration/', active: false }, (tab) => {
      chrome.storage.local.set({ gstf_harvest: { tabId: tab.id, what: 'districts', at: Date.now() } });
    });
    toast(auto ? 'Loading the district lists from the GST portal in a background tab…' : 'Reading district lists from the GST portal… (a background tab opens and closes by itself)');
  }

  /* ---------- documents ---------- */
  let docUploadSlot = null;
  const kb = (n) => n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  async function renderDocs() {
    const p = current();
    if (!p) return;
    const boxes = $$('[data-doc-slot]');
    if (!boxes.length) return;
    const have = await GSTDocs.Store.all(p.id);
    const slots = Object.fromEntries(GSTDocs.slots(p).map(s => [s.key, s]));
    boxes.forEach(box => {
      const s = slots[box.dataset.docSlot];
      if (!s) return;
      const d = have[s.key];
      const lim = GSTDocs.LIMIT[s.kind];
      const icon = s.kind === 'photo' ? '🖼' : '📄';
      box.innerHTML = d
        ? `<div class="doc-chip has"><span class="doc-ic">${icon}</span><span class="doc-t"><b>${esc(s.short || s.label)}</b>
             <span class="small doc-name" title="${esc(d.name)}">${esc(d.name)} · ${kb(d.size)}</span>${d.size > lim ? ' <span class="badge err">over limit</span>' : ''}</span>
             ${s.subtypes ? `<select class="doc-sub" data-doc-sub="${esc(s.key)}" aria-label="Type of proof">${s.subtypes.map(t => `<option${d.subtype === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}
             <span class="doc-status small" aria-live="polite"></span>
             <span class="doc-btns"><button data-doc-view="${esc(s.key)}">View</button>${s.read ? `<button data-doc-read="${esc(s.key)}" title="Fill details from this document again">Fill again</button>` : ''}<button data-doc-up="${esc(s.key)}">Replace</button><button class="danger" data-doc-del="${esc(s.key)}" aria-label="Remove ${esc(s.short || s.label)}">✕</button></span></div>`
        : `<div class="doc-chip"><button class="doc-upload" data-doc-up="${esc(s.key)}"><span class="doc-ic">⬆</span> Upload ${esc(s.short || s.label)}</button>
             <span class="small muted">${s.kind === 'photo' ? 'JPEG/PNG – resized to 100 KB' : 'PDF, JPG or photo'}${s.read ? ' · fills the details above' : ''}${s.optional ? ' · optional' : ''}</span>
             <span class="doc-status small" aria-live="polite"></span></div>`;
    });
  }
  const docStatus = (key, text) => { const el = $(`[data-doc-slot="${CSS.escape(key)}"] .doc-status`); if (el) el.textContent = text || ''; };

  let pwHint = '';
  function askPassword(again) {
    return new Promise((resolve) => {
      let dlg = $('#pw-dlg');
      if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'pw-dlg'; dlg.className = 'dlg'; document.body.appendChild(dlg); }
      dlg.innerHTML = `<form method="dialog"><h3>This PDF is password-protected</h3>
        <p class="small muted">${pwHint || 'e-Aadhaar: first 4 letters of the name in CAPITALS + year of birth, e.g. <b>ANIT1987</b>. e-PAN: date of birth as DDMMYYYY, e.g. <b>14031985</b>.'}</p>
        ${again ? '<p class="err-text">That password did not open the file. Try again.</p>' : ''}
        <label class="f"><span class="lbl">PDF password</span><input type="password" id="pdf-pw" autocomplete="off" required></label>
        <div class="dlg-actions"><button type="button" id="pdf-pw-x">Skip</button><button type="submit" class="primary">Open</button></div></form>`;
      dlg.querySelector('#pdf-pw-x').onclick = () => { dlg.close(); resolve(null); };
      dlg.querySelector('form').onsubmit = (e) => { e.preventDefault(); const v = dlg.querySelector('#pdf-pw').value; dlg.close(); resolve(v || null); };
      dlg.showModal(); dlg.querySelector('#pdf-pw').focus();
    });
  }

  function toastAction(msg, label, fn) {
    let t = $('#toast-act');
    if (!t) { t = document.createElement('div'); t.id = 'toast-act'; t.className = 'toast act'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button type="button">${esc(label)}</button>` : ''}`;
    t.classList.add('show');
    const b = t.querySelector('button');
    if (b) b.onclick = () => { t.classList.remove('show'); fn(); };
    clearTimeout(toastAction.t);
    toastAction.t = setTimeout(() => t.classList.remove('show'), 9000);
  }

  function flash(paths) {
    paths.forEach(path => {
      const el = $(`[data-path="${CSS.escape(path)}"]`);
      const w = el && (el.closest('.f') || el);
      if (w) { w.classList.remove('flash'); void w.offsetWidth; w.classList.add('flash'); }
    });
    const first = paths.map(pth => $(`[data-path="${CSS.escape(pth)}"]`)).find(Boolean);
    if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // Fill empty fields straight away; ask only about fields that already hold something different
  async function applyFound(p, sugs, label) {
    const fix = (s) => /(^|\.)pan$|ifsc|regNo/.test(s.path) ? s.value.toUpperCase() : s.value;
    const empty = sugs.filter(s => !s.current), conflicts = sugs.filter(s => s.current);
    const before = empty.map(s => [s.path, getPath(p, s.path)]);
    empty.forEach(s => { try { setPath(p, s.path, fix(s)); } catch (_) { /* path missing */ } });
    if (empty.length) {
      if (empty.some(s => s.path === 'ppob.possession')) { /* possession changes which uploads show */ }
      queueSave(); renderEditor();
      setTimeout(() => flash(empty.map(s => s.path)), 50);
      toastAction(`Filled ${empty.length} field${empty.length > 1 ? 's' : ''} from ${label} (highlighted)`, 'Undo', () => {
        before.forEach(([k, v]) => { try { setPath(p, k, v ?? ''); } catch (_) { /* ignore */ } });
        queueSave(); renderEditor(); toast('Undone');
      });
    }
    if (conflicts.length) {
      conflicts.forEach(c => { c.checked = false; });
      await showSuggestions(p, conflicts, label, 'These fields already have a value. Tick the ones to replace with what the document says.');
    } else if (!empty.length) toast('Everything in this document is already filled in.');
  }

  async function showSuggestions(p, sugs, title, note) {
    let dlg = $('#extract-dlg');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'extract-dlg'; dlg.className = 'dlg wide'; document.body.appendChild(dlg); }
    if (!sugs.length) { if (note) toast(note); return; }
    dlg.innerHTML = `<form method="dialog"><h3>${esc(title)}: different details</h3>
      ${note ? `<p class="small">${esc(note)}</p>` : ''}
      <div class="sug">${sugs.map((s, i) => `<label class="sug-row"><input type="checkbox" data-i="${i}"${s.checked ? ' checked' : ''}>
        <span class="sug-l">${esc(s.label)}</span><input type="text" data-v="${i}" value="${esc(s.value)}">
        ${s.current ? `<span class="muted small">now: ${esc(s.current)}</span>` : '<span></span>'}</label>`).join('')}</div>
      <div class="dlg-actions"><button type="button" id="sug-cancel">Keep mine</button><button type="submit" class="primary" id="sug-ok">Replace ticked</button></div></form>`;
    dlg.querySelector('#sug-cancel').onclick = () => dlg.close();
    dlg.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      let n = 0;
      dlg.querySelectorAll('input[type=checkbox]').forEach(cb => {
        if (!cb.checked) return;
        const s = sugs[+cb.dataset.i];
        let v = dlg.querySelector(`[data-v="${cb.dataset.i}"]`).value.trim();
        if (/(^|\.)pan$|ifsc|regNo/.test(s.path)) v = v.toUpperCase();
        try { setPath(p, s.path, v); n++; } catch (_) { /* path missing */ }
      });
      dlg.close();
      if (n) { const paths = sugs.filter((_, i) => dlg.querySelector(`[data-i="${i}"]`) && dlg.querySelector(`[data-i="${i}"]`).checked).map(x => x.path); queueSave(); renderEditor(); setTimeout(() => flash(paths), 50); toast(`Replaced ${n} field${n > 1 ? 's' : ''}`); }
    };
    dlg.showModal();
  }

  async function readSlot(p, slot, blob) {
    pwHint = slot.read === 'aadhaar' ? 'e-Aadhaar password: first 4 letters of the name in CAPITALS + year of birth, e.g. <b>ANIT1987</b>.'
      : /pan/i.test(slot.read || '') ? 'e-PAN password: date of birth (or incorporation) as DDMMYYYY, e.g. <b>14031985</b>.' : '';
    docStatus(slot.key, 'Reading…');
    try {
      const r = await GSTDocs.readDetails(blob, slot, p, { askPassword, onProgress: (n) => docStatus(slot.key, n) });
      docStatus(slot.key, '');
      if (r.suggestions.length) await applyFound(p, r.suggestions, slot.short || slot.label);
      else if (r.note) { docStatus(slot.key, r.note); toast(r.note); }
    } catch (e) { docStatus(slot.key, ''); toast('Could not read this file: ' + e.message); }
  }

  document.addEventListener('change', async (ev) => {
    const p = current();
    if (!p) return;
    if (ev.target.id === 'pw' && ev.target.value) { await savePw(p, ev.target, true); return; }
    if (ev.target.id === 'doc-file') {
      const file = ev.target.files[0];
      ev.target.value = '';
      if (!file || !docUploadSlot) return;
      const slot = GSTDocs.slots(p).find(s => s.key === docUploadSlot);
      if (!slot) return;
      try {
        const prep = await GSTDocs.prepare(file, slot.kind);
        const dataUrl = await GSTDocs.readAsDataURL(prep.blob);
        const old = (await GSTDocs.Store.all(p.id))[slot.key];
        await GSTDocs.Store.put(p.id, slot.key, { name: prep.name, type: prep.type, size: prep.blob.size, dataUrl, added: new Date().toISOString(),
          subtype: old && old.subtype || (slot.subtypes ? (p.ppob.possession === 'Rented' || p.ppob.possession === 'Leased' ? 'Rent / Lease Agreement' : p.ppob.possession === 'Consent' ? 'Consent Letter' : 'Electricity Bill') : undefined) });
        renderDocs();
        if (prep.notes.length) toast(prep.notes.join(' '));
        if (slot.read) await readSlot(p, slot, prep.blob);
      } catch (e) { toast(e.message); }
      return;
    }
    if (ev.target.dataset && ev.target.dataset.docSub) {
      await GSTDocs.Store.patch(p.id, ev.target.dataset.docSub, { subtype: ev.target.value });
    }
  });
  document.addEventListener('click', async (ev) => {
    const p = current();
    const b = ev.target.closest('[data-doc-up],[data-doc-view],[data-doc-read],[data-doc-del]');
    if (!b || !p) return;
    if (b.dataset.docUp) { docUploadSlot = b.dataset.docUp; $('#doc-file').click(); return; }
    const key = b.dataset.docView || b.dataset.docRead || b.dataset.docDel;
    const d = (await GSTDocs.Store.all(p.id))[key];
    if (!d) return;
    if (b.dataset.docView) { window.open(URL.createObjectURL(GSTDocs.dataURLtoBlob(d.dataUrl)), '_blank'); return; }
    if (b.dataset.docRead) { const slot = GSTDocs.slots(p).find(s => s.key === key); await readSlot(p, slot, GSTDocs.dataURLtoBlob(d.dataUrl)); return; }
    if (b.dataset.docDel && confirm(`Remove “${d.name}”?`)) { await GSTDocs.Store.remove(p.id, key); renderDocs(); }
  });

  function refreshValidation() {
    const p = current();
    if (!p) return;
    const errs = G.validate(p);
    const docs = $('.docs');
    if (docs) docs.innerHTML = G.documents(p).map(d => `<li>${esc(d)}</li>`).join('');
    $$('[data-wrap]').forEach(w => { w.classList.remove('bad'); const m = $('.msg', w); if (m) { m.textContent = ''; m.className = 'msg'; } });
    for (const e of errs) {
      let w = $(`[data-wrap="${CSS.escape(e.path)}"]`);
      if (!w && e.path === 'goods') w = $('[data-wrap="goods"]');
      if (!w) continue;
      const m = $('.msg', w);
      // Empty required fields are listed in the summary only; inline red is for wrong values.
      if (m && !m.textContent && !/ is required$/.test(e.msg)) {
        m.textContent = e.msg.replace(/^[^:]+: /, '');
        if (e.level === 'warn') m.className = 'msg w'; else w.classList.add('bad');
      }
    }
    const box = $('#issues');
    const ne = errs.filter(e => e.level === 'error').length;
    const nw = errs.length - ne;
    if (!errs.length) {
      box.innerHTML = '<summary><span class="badge ok">Ready</span> Everything required is filled in.</summary>';
      box.open = false;
    } else {
      // One line per section so the list stays short
      const C = G.CONSTITUTIONS[p.constitution];
      const groupOf = (path) => {
        if (path.startsWith('partA')) return 'Part A';
        if (path.startsWith('business')) return 'Business details';
        const m = /^persons\.(\d+)/.exec(path);
        if (m) return `${C.person} ${+m[1] + 1}`;
        if (path === 'persons') return C.people;
        if (path.startsWith('ppob')) return 'Place of business';
        if (path.startsWith('goods')) return 'HSN / SAC';
        return 'Other';
      };
      const groups = new Map();
      for (const e of errs) {
        const g = groupOf(e.path);
        if (!groups.has(g)) groups.set(g, { path: e.path, level: 'warn', items: [] });
        const gr = groups.get(g);
        if (e.level === 'error') gr.level = 'error';
        gr.items.push(e.msg.replace(/^[^:]+: /, '').replace(/ is required$/, ''));
      }
      box.innerHTML = `<summary>${ne ? `<span class="badge err">${ne} to fix</span>` : ''}${nw ? `<span class="badge warn">${nw} to check</span>` : ''} Before you go to the portal</summary>
        <ul>${Array.from(groups).map(([g, gr]) => `<li class="${gr.level === 'error' ? 'e' : 'w'}"><button class="link" data-goto="${esc(gr.path)}"><b>${esc(g)}</b></button> – ${esc(gr.items.slice(0, 6).join(', '))}${gr.items.length > 6 ? ` and ${gr.items.length - 6} more` : ''}</li>`).join('')}</ul>`;
    }
  }

  /* ---------- actions ---------- */
  async function createProfile() {
    const p = G.newProfile('proprietorship');
    profiles.push(p);
    currentId = p.id;
    await store.save();
    store.saveSettings({ lastProfile: p.id });
    renderList();
    renderEditor();
    const n = $('#f_nickname');
    if (n) n.focus();
  }

  function adjustForConstitution(p, oldC) {
    const C = G.CONSTITUTIONS[p.constitution];
    while (p.persons.length < C.min) p.persons.push(G.newPerson());
    if (p.persons.length > C.max) p.persons = p.persons.slice(0, C.max);
    if (!p.persons.some(x => x.isSignatory)) p.persons[0].isSignatory = true;
    p.persons.forEach(x => { if (!C.designations.includes(x.designation)) x.designation = C.designations[0]; });
    if (!C.idLabel) { p.business.regNo = ''; p.business.regDate = ''; }
    else if (oldC && G.CONSTITUTIONS[oldC].idType !== C.idType) p.business.regNo = '';
  }

  // The GST password is saved as it is typed (encrypted) – no Save button needed.
  async function savePw(p, el, final) {
    const v = el.value;
    if (!v || !(await App.ensureUnlocked())) return;
    p.portal.passwordEnc = await GSTVault.encrypt(v);
    p.portal.changedAt = new Date().toISOString();
    queueSave();
    el.placeholder = '•••••••• saved';
    const help = el.closest('.f') && el.closest('.f').querySelector('.help');
    if (help) help.textContent = 'Saved (encrypted) – fills in automatically on the GST portal';
    if (final) { el.value = ''; toast('GST password saved'); }
  }
  let pwTimer = null;
  document.addEventListener('input', (ev) => {
    if (ev.target.id === 'pw') { const p = current(); clearTimeout(pwTimer); if (p) pwTimer = setTimeout(() => savePw(p, ev.target, false), 700); return; }
    if (ev.target.id === 'hsn-q') { clearTimeout(hsnSearchT); hsnSearchT = setTimeout(runHsnSearch, 400); }
  });
  document.addEventListener('change', async (ev) => {
    if (ev.target.id === 'hsn-kind') runHsnSearch();
    if (ev.target.id === 'hsn-file') {
      const f = ev.target.files[0]; ev.target.value = '';
      if (!f) return;
      toast('Reading the HSN directory…');
      try { const n = await GSTHsn.importDirectory(f); toast(`Loaded ${n.toLocaleString('en-IN')} HSN/SAC codes`); renderEditor(); }
      catch (e) { toast(e.message); }
    }
  });
  document.addEventListener('click', (ev) => {
    const hit = ev.target.closest('[data-hsn-pick]');
    if (!hit) return;
    const p = current();
    const arr = hit.dataset.kind === 'sac' ? p.goods.sac : p.goods.hsn;
    const code = hit.dataset.hsnPick;
    if (arr.includes(code)) { toast(`${code} is already added`); return; }
    const i = arr.findIndex(x => !x);
    if (i < 0) { toast('All 5 places are used – clear one first'); return; }
    arr[i] = code;
    queueSave(); renderEditor();
    const prefix = hit.dataset.kind === 'sac' ? 'goods.sac.' : 'goods.hsn.';
    setTimeout(() => flash([prefix + i]), 50);
  });

  /* ---------- import a registered client's details from the GST portal ---------- */
  async function startImport(p) {
    const typed = $('#pw') && $('#pw').value;
    if (typed) { if (!(await App.ensureUnlocked())) return; p.portal.passwordEnc = await GSTVault.encrypt(typed); p.portal.changedAt = new Date().toISOString(); $('#pw').value = ''; queueSave(); }
    if (!p.portal.username) { toast('Enter the GST ID (portal username) first'); const i = $('[data-path="portal.username"]'); if (i) i.focus(); return; }
    if (p.portal.passwordEnc && !(await App.ensureUnlocked())) return;
    clearTimeout(saveTimer); await store.save();
    await chrome.storage.local.set({ gstf_import: { clientId: p.id, name: displayName(p), gstin: p.gstin || '', status: 'running', stage: 'fresh', started: new Date().toISOString() } });
    chrome.tabs.create({ url: 'https://services.gst.gov.in/services/login' });
    toast(p.portal.passwordEnc ? 'GST portal opened – type the CAPTCHA and click LOGIN' : 'GST portal opened – type the password and CAPTCHA, then LOGIN');
  }

  function mergePersons(p, list) {
    const key = (x) => [x.firstName, x.lastName].join(' ').trim().toUpperCase();
    const touched = [];
    for (const x of list) {
      let t = p.persons.find(y => key(y) && key(y) === key(x)) || p.persons.find(y => !y.firstName && !y.lastName && !touched.includes(y));
      if (!t) { t = G.newPerson(); t.designation = G.CONSTITUTIONS[p.constitution].designations[0]; p.persons.push(t); }
      for (const [k, v] of Object.entries(x)) {
        if (k === 'isSignatory' || k === 'address') continue;
        if (v && !t[k]) t[k] = k === 'designation' ? (G.CONSTITUTIONS[p.constitution].designations.find(d => d.toLowerCase() === String(v).toLowerCase()) || v) : v;
      }
      if (x.address) for (const [k, v] of Object.entries(x.address)) if (v && !t.address[k]) t.address[k] = v;
      touched.push(t);
    }
    const sign = list.findIndex(x => x.isSignatory);
    if (sign >= 0 && touched[sign]) p.persons.forEach(y => { y.isSignatory = y === touched[sign]; });
    return touched.length;
  }

  // Show everything read from the portal; the user ticks what goes into the client master.
  async function applyImport(res) {
    if (!res || !res.clientId || !res.data) return;
    const p = profiles.find(x => x.id === res.clientId);
    if (!p || p.importedAt === res.at) return;
    if (applyImport.busy === res.at) return;
    applyImport.busy = res.at;
    if (currentId !== p.id) { currentId = p.id; renderList(); renderEditor(); }
    const m = GSTImport.mapImport(res.data, p);
    const people = m.persons;
    const pname = (x) => [x.firstName, x.middleName, x.lastName].filter(Boolean).join(' ');
    const ORDER = ['gstin', 'partA.legalName', 'business.tradeName', 'constitution', 'partA.pan', 'partA', 'business', 'ppob.address', 'ppob', 'goods', 'bank', 'stateInfo'];
    const rank = (pth) => { const i = ORDER.findIndex(o => pth === o || pth.startsWith(o + '.')); return i < 0 ? 99 : i; };
    const fields = m.suggestions.map(s => ({ ...s, checked: !s.current })).sort((x, y) => rank(x.path) - rank(y.path));
    const raw = (res.data.pairs || []).map(x => `<tr><td>${esc(x.section)}</td><td>${esc(x.label)}</td><td>${esc(x.value)}</td></tr>`).join('') +
      (res.data.tables || []).map(t => t.rows.map(r => `<tr><td>${esc(t.section)}</td><td>${esc(t.headers.join(' | '))}</td><td>${esc(r.join(' | '))}</td></tr>`).join('')).join('');
    const existingNamed = p.persons.filter(x => x.firstName || x.lastName);
    let dlg = $('#import-dlg');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'import-dlg'; dlg.className = 'dlg wide'; document.body.appendChild(dlg); }
    dlg.innerHTML = `<form method="dialog"><h3>Details read from the GST portal – ${esc(displayName(p))}</h3>
      <p class="small">Tick what should go into the client master. You can correct any value before saving. Ticked by default: fields that are empty now.</p>
      ${fields.length ? `<div class="sug">${fields.map((f, i) => `<label class="sug-row"><input type="checkbox" data-fi="${i}"${f.checked ? ' checked' : ''}>
        <span class="sug-l">${esc(f.label)}</span><input type="text" data-fv="${i}" value="${esc(f.value)}">
        ${f.current ? `<span class="muted small">now: ${esc(f.current)}</span>` : '<span></span>'}</label>`).join('')}</div>` : '<p class="muted">No new business details on the page(s) read.</p>'}
      ${people.length ? `<h4>Proprietor / partners / directors found</h4><div class="sug">${people.map((x, i) => `<label class="sug-row"><input type="checkbox" data-pi="${i}" checked>
        <span class="sug-l">${esc(x.designation || 'Person')}</span><span>${esc(pname(x))}${x.din ? ` · DIN ${esc(x.din)}` : ''}${x.isSignatory ? ' · <b>authorised signatory</b>' : ''}</span><span></span></label>`).join('')}</div>
        ${existingNamed.length ? `<label class="small"><input type="checkbox" id="imp-replace-people"> Replace the existing list (${esc(existingNamed.map(pname).join(', '))}) with these</label>` : ''}` : ''}
      <details class="small"><summary>Everything GST Desk read on the portal (${(res.data.pairs || []).length} items)</summary>
        <div style="max-height:260px;overflow:auto"><table class="tbl"><thead><tr><th>Section</th><th>Label</th><th>Value</th></tr></thead><tbody>${raw}</tbody></table></div></details>
      <div class="dlg-actions"><button type="button" id="imp-cancel">Cancel</button><button type="submit" class="primary">Save ticked details</button></div></form>`;
    const done = () => { applyImport.busy = null; };
    dlg.querySelector('#imp-cancel').onclick = () => { dlg.close(); p.importedAt = res.at; queueSave(); done(); };
    dlg.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const paths = [];
      dlg.querySelectorAll('[data-fi]').forEach(cb => {
        if (!cb.checked) return;
        const f = fields[+cb.dataset.fi];
        let v = dlg.querySelector(`[data-fv="${cb.dataset.fi}"]`).value.trim();
        if (f.path === 'ppob.activities') { p.ppob.activities = Array.from(new Set([...(p.ppob.activities || []), ...(f.list || v.split(/\s*,\s*/))])); paths.push(f.path); return; }
        if (/(^|\.)pan$|ifsc|regNo|gstin/i.test(f.path)) v = v.toUpperCase();
        try { setPath(p, f.path, v); paths.push(f.path); } catch (_) { /* path missing */ }
      });
      const chosen = people.filter((_, i) => { const c = dlg.querySelector(`[data-pi="${i}"]`); return c && c.checked; });
      if (chosen.length && dlg.querySelector('#imp-replace-people') && dlg.querySelector('#imp-replace-people').checked) p.persons = p.persons.filter(x => !x.firstName && !x.lastName);
      const nPeople = chosen.length ? mergePersons(p, chosen) : 0;
      if (!p.persons.length) p.persons.push(G.newPerson());
      p.importedAt = res.at; p.status = 'registered'; openRegFor = p.id;
      dlg.close(); done();
      queueSave(); renderEditor(); setTimeout(() => flash(paths), 50);
      toast(`Saved ${paths.length} detail${paths.length === 1 ? '' : 's'}${nPeople ? ` and ${nPeople} person${nPeople > 1 ? 's' : ''}` : ''} from the GST portal`);
    };
    dlg.addEventListener('close', done, { once: true });
    dlg.showModal();
  }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === 'local' && ch.gstf_import_result && ch.gstf_import_result.newValue) applyImport(ch.gstf_import_result.newValue);
  });

  /* ---------- file registration on the portal ---------- */
  async function startFiling(p) {
    const errs = G.validate(p).filter(e => e.level === 'error');
    if (errs.length && !confirm(`${errs.length} required detail${errs.length > 1 ? 's are' : ' is'} still missing (see the list at the top). The portal will stop at those fields and GST Desk will pause there.\n\nStart filing anyway?`)) return;
    const have = await GSTDocs.Store.all(p.id);
    const need = GSTDocs.slots(p).filter(s => !s.optional && !have[s.key]);
    if (need.length && !confirm(`These documents are not uploaded in GST Desk yet:\n• ${need.map(s => s.label).join('\n• ')}\n\nGST Desk will pause on the portal so you can upload them there. Continue?`)) return;
    const run = { clientId: p.id, name: displayName(p), status: 'running', stage: 'start', person: 0, done: {}, trn: p.trn || '', started: new Date().toISOString() };
    await chrome.storage.local.set({ gstf_regrun: run });
    chrome.tabs.create({ url: 'https://reg.gst.gov.in/registration/' });
    toast('Filing started on the GST portal – type each CAPTCHA and OTP when asked');
  }

  document.addEventListener('click', async (ev) => {
    const open = ev.target.closest('[data-open]');
    if (open) {
      currentId = open.dataset.open;
      store.saveSettings({ lastProfile: currentId });
      renderList(); renderEditor();
      window.scrollTo({ top: 0 });
      return;
    }
    const go = ev.target.closest('[data-goto]');
    if (go) {
      const path = go.dataset.goto;
      const w = $(`[data-wrap="${CSS.escape(path)}"]`) || (path.startsWith('goods') && $('[data-wrap="goods"]')) ||
        (path.startsWith('persons') && $('[data-person]'));
      if (w) { w.scrollIntoView({ behavior: 'smooth', block: 'center' }); const i = $('input,select', w); if (i) setTimeout(() => i.focus({ preventScroll: true }), 300); }
      return;
    }
    const a = ev.target.closest('[data-act]');
    if (!a) return;
    const p = current();
    const act = a.dataset.act;
    if (act === 'new') return createProfile();
    if (!p) return;
    if (act === 'load-districts') { requestDistricts(false); return; }
    if (act === 'hsn-import') { $('#hsn-file').click(); return; }
    if (act === 'file-reg') { startFiling(p); return; }
    if (act === 'import-portal') { startImport(p); return; }
    if (act === 'save-pw') {
      const val = $('#pw').value;
      if (!val) { if (!p.portal.passwordEnc) toast('Type the password first'); return; }
      if (!(await App.ensureUnlocked())) return;
      p.portal.passwordEnc = await GSTVault.encrypt(val);
      p.portal.changedAt = new Date().toISOString();
      queueSave(); renderEditor(); toast('Password saved (encrypted)');
      return;
    }
    if (act === 'show-pw') {
      if (!(await App.ensureUnlocked())) return;
      const pw = await GSTVault.decrypt(p.portal.passwordEnc);
      const i = $('#pw'); i.type = 'text'; i.value = pw;
      setTimeout(() => { if (i.isConnected) { i.value = ''; i.type = 'password'; } }, 8000);
      return;
    }
    if (act === 'add-person') {
      const x = G.newPerson();
      x.designation = G.CONSTITUTIONS[p.constitution].designations[0];
      p.persons.push(x); queueSave(); renderEditor();
      const last = $$('[data-person]').pop(); if (last) last.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (act === 'remove-person') {
      const i = +a.dataset.i;
      const x = p.persons[i];
      if (!confirm(`Remove ${G.fullName(x) || 'this person'}?`)) return;
      p.persons.splice(i, 1);
      if (!p.persons.some(y => y.isSignatory)) p.persons[0].isSignatory = true;
      queueSave(); renderEditor();
    } else if (act === 'signatory') {
      p.persons.forEach((x, i) => { x.isSignatory = i === +a.dataset.i; });
      queueSave(); refreshValidation();
    } else if (act === 'copy-ppob') {
      const i = +a.dataset.i;
      p.persons[i].address = { ...p.ppob.address };
      queueSave(); renderEditor(); toast('Business address copied');
    } else if (act === 'copy-sig-addr') {
      p.ppob.address = { ...G.signatory(p).address };
      queueSave(); renderEditor(); toast('Signatory address copied');
    } else if (act === 'duplicate') {
      const copy = JSON.parse(JSON.stringify(p));
      copy.id = G.uid(); copy.nickname = displayName(p) + ' (copy)';
      copy.persons.forEach(x => { x.id = G.uid(); });
      profiles.push(copy); currentId = copy.id;
      await store.save(); renderList(); renderEditor(); toast('Duplicated');
    } else if (act === 'delete') {
      if (!confirm(`Delete "${displayName(p)}"? This cannot be undone (export a backup first if unsure).`)) return;
      profiles = profiles.filter(x => x.id !== p.id);
      GSTDocs.Store.drop(p.id);
      currentId = profiles[0] ? profiles[0].id : null;
      await store.save(); renderList(); renderEditor(); toast('Client deleted');
    }
  });

  function onEdit(ev) {
    const el = ev.target;
    const p = current();
    if (!p) return;
    if (el.dataset.multi) {
      const path = el.dataset.multi;
      const set = new Set(getPath(p, path));
      el.checked ? set.add(el.value) : set.delete(el.value);
      setPath(p, path, G.ACTIVITIES.filter(x => set.has(x)));
      queueSave(); refreshValidation();
      return;
    }
    const path = el.dataset.path;
    if (!path) return;
    let v = el.value;
    if (el.dataset.upper) { v = v.toUpperCase().replace(/\s+/g, ''); if (el.value !== v) el.value = v; }
    if (el.dataset.digits) { const d = v.replace(/\D/g, ''); if (d !== v) { v = d; el.value = d; } }
    if (path === 'status') {
      p.status = v; queueSave(); renderEditor(); renderList(); return;
    }
    if (path === 'constitution') {
      const old = p.constitution;
      p.constitution = v || 'proprietorship';
      adjustForConstitution(p, old);
      queueSave(); renderEditor(); renderList();
      return;
    }
    if (v === '__other') {
      const typed = (prompt('Type the district name exactly as on the GST portal:') || '').trim();
      v = typed;
      if (!typed) { renderEditor(); return; }
      setPath(p, path, v); queueSave(); renderEditor(); return;
    }
    setPath(p, path, v);
    if (path === 'portal.username') p.portal.changedAt = new Date().toISOString();
    if (path === 'business.commissionerate') { p.business.division = ''; p.business.range = ''; }
    if (path === 'business.division') p.business.range = '';
    queueSave();
    if (/(^|\.)state$/.test(path) || /^business\.(commissionerate|division)$/.test(path)) {
      if (/address\.state$|partA\.state$/.test(path)) {
        const dpath = path.replace(/state$/, 'district');
        const list = (lists.districts[v] && lists.districts[v].length ? lists.districts[v] : (window.GST_DISTRICTS || {})[v]) || [];
        if (getPath(p, dpath) && !list.includes(getPath(p, dpath))) setPath(p, dpath, '');
      }
      renderEditor();
      const again = $(`[data-path="${CSS.escape(path)}"]`); if (again) again.focus();
      return;
    }
    if (path.startsWith('goods.')) { clearTimeout(onEdit.ht); onEdit.ht = setTimeout(() => showHsnDesc(path), 350); }
    clearTimeout(onEdit.vt);
    onEdit.vt = setTimeout(refreshValidation, el.tagName === 'INPUT' && /text|email|tel/.test(el.type) ? 450 : 0);
    {
      if (/Name$/.test(path) && path.startsWith('persons')) {
        const i = +path.split('.')[1];
        const h = $(`[data-person="${i}"] h4`);
        const C = G.CONSTITUTIONS[p.constitution];
        if (h) h.textContent = `${C.person} ${p.persons.length > 1 ? i + 1 : ''}${G.fullName(p.persons[i]) ? ' · ' + G.fullName(p.persons[i]) : ''}`;
      }
      if (/nickname|tradeName|legalName/.test(path)) { const h2 = $('.ed-head h2'); if (h2) h2.textContent = displayName(p); }
    }
  }
  document.addEventListener('input', onEdit);
  document.addEventListener('change', () => refreshValidation());

  $('#btn-new').addEventListener('click', createProfile);

  { const v = $('#app-ver'); if (v) { v.textContent = 'v' + chrome.runtime.getManifest().version; v.title = 'GST Desk / CA Desk Suite version – Check for updates to get the latest'; } }

  /* ---------- the blue GST Desk icon: quick menu ---------- */
  (function homeMenu() {
    const btn = $('#btn-home'), menu = $('#home-menu');
    if (!btn || !menu) return;
    $('#home-ver').textContent = 'GST Desk v' + chrome.runtime.getManifest().version;
    const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = menu.hidden;
      menu.hidden = !open; btn.setAttribute('aria-expanded', String(open));
      const p = current();
      menu.querySelector('[data-home="import-portal"]').hidden = !(p && p.status !== 'new');
      if (open) menu.querySelector('button:not([hidden])').focus();
    });
    document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { close(); btn.focus(); } });
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-home]'); if (!b) return;
      close();
      const a = b.dataset.home;
      if (a === 'new') { showView('clients'); createProfile(); }
      else if (a === 'import-portal') { const p = current(); if (p) { showView('clients'); startImport(p); } }
      else if (a === 'downloads' || a === 'work') showView(a);
      else if (a === 'portal') chrome.tabs.create({ url: 'https://services.gst.gov.in/services/login' });
      else if (a === 'cadesk') chrome.tabs.create({ url: 'https://smishra724.github.io/ca-desk/' });
      else if (a === 'site') chrome.tabs.create({ url: 'https://smishra724.github.io/gst-desk/' });
      else if (a === 'backup') $('#btn-export').click();
      else if (a === 'update') $('#btn-update').click();
    });
  })();
  $('#search').addEventListener('input', renderList);

  /* ---------- backup ---------- */
  $('#btn-export').addEventListener('click', async () => {
    const r = await chrome.storage.local.get(K.mappings);
    const v = await chrome.storage.local.get(['gstf_vault', K.recipes]);
    const docKeys = profiles.map(p => GSTDocs.Store.key(p.id));
    const dv = await chrome.storage.local.get(docKeys);
    const data = { app: 'gst-desk', version: 3, exported: new Date().toISOString(), profiles, mappings: r[K.mappings] || {}, recipes: v[K.recipes] || {}, vault: v.gstf_vault || null, documents: dv };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gst-clients-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`Exported ${profiles.length} client${profiles.length === 1 ? '' : 's'}`);
  });
  $('#btn-import').addEventListener('click', () => $('#file-import').click());
  $('#file-import').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      let incoming = (Array.isArray(data) ? data : data.profiles || []).map(G.normalizeProfile);
      const lv = (await chrome.storage.local.get('gstf_vault')).gstf_vault;
      if (data.vault && !lv) await chrome.storage.local.set({ gstf_vault: data.vault });
      else if (data.vault && lv && lv.salt !== data.vault.salt) {
        incoming = incoming.map(p => ({ ...p, portal: { ...p.portal, passwordEnc: null } }));
        alert('This backup was made with a different master password, so its saved portal passwords were not imported. Re-enter them per client.');
      }
      if (data.recipes) await chrome.storage.local.set({ [K.recipes]: data.recipes });
      if (data.documents) await chrome.storage.local.set(data.documents);
      let added = 0, replaced = 0;
      for (const p of incoming) {
        const i = profiles.findIndex(x => x.id === p.id);
        if (i >= 0) { profiles[i] = p; replaced++; } else { profiles.push(p); added++; }
      }
      const r = await chrome.storage.local.get(K.mappings);
      const merged = r[K.mappings] || {};
      for (const [ctx, m] of Object.entries(data.mappings || {})) merged[ctx] = { ...(merged[ctx] || {}), ...m };
      await chrome.storage.local.set({ [K.profiles]: profiles, [K.mappings]: merged });
      if (!currentId && profiles[0]) currentId = profiles[0].id;
      renderList(); renderEditor();
      toast(`Imported: ${added} new, ${replaced} updated`);
    } catch (e) {
      alert('That file could not be read as a backup: ' + e.message);
    }
  });

  /* ---------- shared helpers for the other tabs ---------- */
  async function vaultButton() {
    const st = await GSTVault.state();
    const auto = await GSTVault.isAuto();
    const b = $('#btn-vault');
    b.textContent = st === 'unlocked' ? (auto ? '🔓 Passwords saved' : '🔓 Passwords unlocked') : st === 'locked' ? '🔒 Unlock passwords' : '🔑 Passwords';
    b.title = auto ? 'GST passwords are saved encrypted on this computer – nothing to type. Click to protect them with a master password instead.' : 'Portal passwords';
    b.classList.toggle('on', st === 'unlocked');
  }
  // mode: 'unlock' (master password, with "remember" option) or 'protect' (add a master password to passwords saved on this computer)
  function vaultDialog(mode) {
    return new Promise((resolve) => {
      const dlg = $('#vault-dlg');
      const protect = mode === 'protect' || mode === 'create';
      $('#vault-title').textContent = protect ? 'Protect passwords with a master password' : 'Unlock saved passwords';
      $('#vault-text').textContent = protect
        ? 'You will type this once each time Chrome starts. It cannot be recovered – keep it safe.'
        : 'Type your master password. Tick "Remember" so you are not asked again on this computer.';
      $('#vault-pw2-wrap').hidden = !protect;
      $('#vault-rem-wrap').hidden = protect;
      $('#vault-ok').textContent = protect ? 'Protect' : 'Unlock';
      $('#vault-err').textContent = '';
      $('#vault-pw').value = ''; $('#vault-pw2').value = '';
      const done = (ok) => { dlg.close(); $('#vault-form').onsubmit = null; $('#vault-cancel').onclick = null; resolve(ok); };
      $('#vault-cancel').onclick = () => done(false);
      $('#vault-form').onsubmit = async (e) => {
        e.preventDefault();
        const a = $('#vault-pw').value;
        try {
          if (protect) {
            if (a !== $('#vault-pw2').value) throw new Error('The two passwords do not match');
            if ((await GSTVault.state()) === 'unlocked') { await GSTVault.change(a, profiles); await store.save(); }
            else await GSTVault.create(a);
          } else {
            await GSTVault.unlock(a);
            if ($('#vault-rem').checked) await GSTVault.remember();
          }
          await vaultButton();
          done(true);
        } catch (err) { $('#vault-err').textContent = err.message; }
      };
      dlg.showModal();
      $('#vault-pw').focus();
    });
  }
  const App = window.GSTApp = {
    get profiles() { return profiles; },
    toast, esc,
    async ensureUnlocked() {
      if (App._unlocking) return App._unlocking;
      const st = await GSTVault.state();
      if (st === 'unlocked') return true;
      if (App._unlocking) return App._unlocking;
      // First password ever: save it straight away (encrypted on this computer) – no master password needed.
      App._unlocking = (st === 'none' ? GSTVault.setupAuto().then(() => { vaultButton(); return true; }) : vaultDialog('unlock')).finally(() => { App._unlocking = null; });
      return App._unlocking;
    },
    async saveProfiles() { await store.save(); renderList(); },
    openClient(id) { currentId = id; showView('clients'); renderList(); renderEditor(); }
  };
  $('#btn-vault').addEventListener('click', async () => {
    const st = await GSTVault.state();
    if (st === 'unlocked' && await GSTVault.isAuto()) {
      if (confirm('GST passwords are saved (encrypted) on this computer, so they fill in automatically.\n\nProtect them with a master password instead? You will then type it each time Chrome starts.')) { if (await vaultDialog('protect')) toast('Passwords now protected by your master password'); }
    } else if (st === 'unlocked') { if (confirm('Lock saved passwords now?')) { await GSTVault.lock(); await vaultButton(); toast('Passwords locked'); } }
    else if (st === 'locked') await vaultDialog('unlock');
    else { await GSTVault.setupAuto(); await vaultButton(); toast('Passwords will be saved on this computer as you type them'); }
  });

  function showView(v) {
    $$('.tabs [role=tab]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.view === v)));
    $$('.view').forEach(s => { s.hidden = s.id !== 'view-' + v; });
    if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
    document.dispatchEvent(new CustomEvent('gstf-view', { detail: v }));
  }
  $$('.tabs [role=tab]').forEach(t => t.addEventListener('click', () => showView(t.dataset.view)));
  chrome.storage.onChanged.addListener((ch, area) => {
    // GST Desk on the portal saved a password / GST ID typed there – take it in without losing anything typed here.
    if (area === 'local' && ch[K.profiles] && ch[K.profiles].newValue) {
      let hit = false;
      for (const np of ch[K.profiles].newValue) {
        if (!profiles.some(x => x.id === np.id) && !(ch[K.profiles].oldValue || []).some(x => x.id === np.id)) { profiles.push(G.normalizeProfile(np)); continue; }   // e.g. sent from CA Desk
        const op = profiles.find(x => x.id === np.id);
        if (!op || !np.portal) continue;
        if (np.caDesk && JSON.stringify(np.caDesk) !== JSON.stringify(op.caDesk)) { Object.assign(op, G.normalizeProfile(np)); if (op.id === currentId) hit = true; continue; }
        if (JSON.stringify(np.portal.passwordEnc) !== JSON.stringify(op.portal.passwordEnc) || (!op.portal.username && np.portal.username)) {
          op.portal.passwordEnc = np.portal.passwordEnc;
          if (!op.portal.username) op.portal.username = np.portal.username;
          op.portal.changedAt = np.portal.changedAt;
          if (op.id === currentId) hit = true;
        }
        if (np.trn && !op.trn) op.trn = np.trn;
      }
      renderList();
      if (hit && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#editor input, #editor select, #editor textarea'))) renderEditor();
    }
  });

  /* ---------- update banner ---------- */
  async function showUpdate(force) {
    const b = $('#upd-banner');
    let u;
    try { u = await GSTUpdates.check(force); } catch (_) { return; }
    if (!u.update) { b.hidden = true; if (force) toast(u.latest ? `You have the latest version (${u.current})` : 'Could not reach the GST Desk website to check'); return; }
    b.hidden = false;
    b.innerHTML = u.storeUrl
      ? `<div><b>GST Desk ${esc(u.latest)} is available</b> (you have ${esc(u.current)}). ${esc(u.notes)}<br><span class="small">Chrome installs Web Store updates automatically – or update now from the store page.</span></div>
         <div class="row"><a class="primary-link" href="${esc(u.storeUrl)}" target="_blank" rel="noopener">Open in Chrome Web Store</a></div>`
      : `<div><b>Update available: GST Desk ${esc(u.latest)}</b> (you have ${esc(u.current)}). ${esc(u.notes)}
           <ol class="small"><li>Click <b>Download update</b> and unzip it.</li><li>Copy everything from the new <b>gst-desk</b> folder into your existing GST Desk folder, replacing the files.</li><li>Click <b>Reload GST Desk</b>. Your clients and passwords are kept.</li></ol>
           <span class="small"><b>Don't remove the extension</b> – removing it deletes the clients saved in it.</span></div>
         <div class="row"><button class="primary" id="upd-dl">Download update</button><button id="upd-reload">Reload GST Desk</button></div>`;
    const dl = $('#upd-dl');
    if (dl) dl.onclick = () => chrome.downloads.download({ url: u.zip, filename: `gst-desk-${u.latest}.zip`, saveAs: false });
    const rl = $('#upd-reload');
    if (rl) rl.onclick = () => chrome.runtime.reload();
  }
  $('#btn-update').addEventListener('click', () => showUpdate(true));

  chrome.storage.onChanged.addListener(async (ch, area) => {
    if (area !== 'local') return;
    if (ch.gstf_lists) { await loadLists(); if (current() && !$('#view-clients').hidden) renderEditor(); }
    if (ch.gstf_harvest_result && ch.gstf_harvest_result.newValue) {
      const r = ch.gstf_harvest_result.newValue;
      toast(r.ok ? `District lists loaded from the GST portal (${r.count} states)` : `Could not read district lists: ${r.error}`);
    }
    if (ch[K.profiles] && ch[K.profiles].newValue) {
      // TRN saved by the portal autopilot
      const fresh = ch[K.profiles].newValue.map(G.normalizeProfile);
      let changed = false;
      for (const f of fresh) { const mine = profiles.find(x => x.id === f.id); if (mine && f.trn && mine.trn !== f.trn) { mine.trn = f.trn; mine.trnDate = f.trnDate; changed = true; } }
      if (changed) renderEditor();
    }
  });

  (async function init() {
    showUpdate(false);
    await loadLists();
    await store.load();
    renderList();
    renderEditor();
    await vaultButton();
    if ((await GSTVault.state()) === 'locked' && profiles.some(p => p.portal && p.portal.passwordEnc)) vaultDialog('unlock');   // ask once, with "remember"
    const v = (location.hash || '').slice(1);
    const hp = new URLSearchParams(v.includes('=') ? v : '');
    const wm = /^\d{4}-\d{2}$/.test(hp.get('work') || '') ? hp.get('work') : '';   // from CA Desk: a pending GST return → Tally & GST work (for one client, one month)
    const wg = (hp.get('gstin') || '').toUpperCase();
    showView(['downloads', 'work'].includes(v) || wm ? (wm ? 'work' : v) : 'clients');
    if (wm) document.dispatchEvent(new CustomEvent('gstf-work-month', { detail: wm, }));
    if (wm && wg) document.dispatchEvent(new CustomEvent('gstf-work-client', { detail: { gstin: wg, month: wm } }));
    if (v === 'clients-new') createProfile();
    if (wg) { const p = profiles.find(x => x.gstin === wg); if (p) { currentId = p.id; if (!wm) { renderList(); renderEditor(); } } }
    const pending = (await chrome.storage.local.get('gstf_import_result')).gstf_import_result;
    if (pending) applyImport(pending);
  })();
})();
