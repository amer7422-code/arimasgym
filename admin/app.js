'use strict';
// Arimas Gym staff console. Plain browser JS, no build step, same origin as the API.
// All text from the server is inserted with textContent (via h()), never as HTML.

(function () {
  const state = { access: null, me: null, branchId: null, branches: [], tab: null };
  const REFRESH_KEY = 'arimas.refresh';
  const BRANCH_KEY = 'arimas.branch';

  // ---------- DOM helpers ----------
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  const $ = (sel) => document.querySelector(sel);
  const money = (v) => h('span', { class: 'num' }, Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const fmtTime = (iso) => new Date(iso).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' });
  const today = () => new Date().toLocaleDateString('en-CA');
  // Phone numbers are left-to-right; isolate them so the RTL layout does not move the leading '+'.
  const phoneText = (phone) => h('bdi', { dir: 'ltr' }, phone || '—');
  const whoName = () => (state.me.fullName ? state.me.fullName : phoneText(state.me.phone));

  // Permissions are per branch: with a branch selected, only what is held in that branch (or in every branch).
  const can = (p) => {
    if (!state.me) return false;
    const perBranch = state.me.branchPermissions;
    if (!Array.isArray(perBranch) || !state.branchId) return state.me.permissions.includes(p);
    return perBranch.some((e) => (e.branchId === null || e.branchId === state.branchId) && e.permissions.includes(p));
  };

  function toast(msg, bad) {
    const el = h('div', { class: bad ? 'bad' : '' }, msg);
    $('#toast').append(el);
    setTimeout(() => el.remove(), bad ? 6000 : 3500);
  }

  function formData(form) {
    const out = {};
    for (const [k, v] of new FormData(form).entries()) if (String(v).trim() !== '') out[k] = String(v).trim();
    return out;
  }

  // Runs an async action with the button disabled, so double clicks cannot double-charge.
  async function busy(button, fn) {
    if (button) button.disabled = true;
    try {
      return await fn();
    } catch (e) {
      toast(e.message || 'خطأ', true);
      return undefined;
    } finally {
      if (button) button.disabled = false;
    }
  }

  // ---------- API ----------
  class ApiError extends Error {}

  async function api(method, path, body, opts) {
    const headers = { 'Content-Type': 'application/json' };
    if (state.access) headers.Authorization = `Bearer ${state.access}`;
    if (opts && opts.idempotent) headers['Idempotency-Key'] = opts.idempotent;
    let res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.status === 401 && !(opts && opts.noRetry) && (await refresh())) {
      headers.Authorization = `Bearer ${state.access}`;
      res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    }
    if (res.status === 401 && !(opts && opts.noRetry)) {
      showLogin();
      throw new ApiError('انتهت الجلسة، سجّل الدخول من جديد');
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const msg = data && data.message ? (Array.isArray(data.message) ? data.message.join('، ') : data.message) : res.statusText;
      throw new ApiError(`${res.status}: ${msg}`);
    }
    return data;
  }
  const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  async function refresh() {
    const token = sessionStorage.getItem(REFRESH_KEY);
    if (!token) return false;
    const res = await fetch('/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: token }) });
    if (!res.ok) {
      sessionStorage.removeItem(REFRESH_KEY);
      return false;
    }
    const pair = await res.json();
    state.access = pair.accessToken;
    sessionStorage.setItem(REFRESH_KEY, pair.refreshToken);
    return true;
  }

  // ---------- Session ----------
  function showLogin() {
    state.access = null;
    $('#app-view').hidden = true;
    $('#login-view').hidden = false;
    $('#branch-select').parentElement.hidden = false;
    $('#change-password').hidden = false;
    $('#tabs').replaceChildren();
  }

  $('#login-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    $('#login-error').textContent = '';
    await busy(form.querySelector('button'), async () => {
      try {
        const pair = await api('POST', '/auth/staff/login', formData(form), { noRetry: true });
        state.access = pair.accessToken;
        sessionStorage.setItem(REFRESH_KEY, pair.refreshToken);
        form.reset();
        await start();
      } catch (e) {
        const m = String(e.message);
        $('#login-error').textContent = m.startsWith('401') ? 'بيانات الدخول غير صحيحة'
          : m.startsWith('429') ? 'محاولات دخول كثيرة. انتظر دقيقة ثم حاول مجدداً.' : m;
      }
    });
  });

  // The server revokes every session after a password change.
  function renderPasswordChange(required = false) {
    state.tab = null;
    document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', 'false'));
    $('#tabs').replaceChildren();
    $('#branch-select').parentElement.hidden = required;
    $('#change-password').hidden = required;
    const err = h('p', { class: 'error', role: 'alert' });
    $('#view').replaceChildren(h('div', { class: 'card stack' },
      h('h2', {}, required ? 'يجب تغيير كلمة المرور المؤقتة' : 'تغيير كلمة المرور'),
      required ? h('p', { class: 'muted' }, 'تم تعيين كلمة مرور مؤقتة لحسابك. غيّرها للمتابعة إلى لوحة النظام.') : null,
      h('form', { class: 'stack', onsubmit: (ev) => {
        ev.preventDefault();
        const f = formData(ev.target);
        err.textContent = '';
        if (f.newPassword !== f.confirm) { err.textContent = 'كلمتا المرور الجديدتان غير متطابقتين'; return; }
        busy(ev.submitter, async () => {
          try {
            await api('POST', '/auth/password', { currentPassword: f.currentPassword, newPassword: f.newPassword }, { noRetry: true });
          } catch (e) {
            err.textContent = String(e.message).startsWith('401') ? 'كلمة المرور الحالية غير صحيحة' : e.message;
            return;
          }
          sessionStorage.removeItem(REFRESH_KEY);
          showLogin();
          $('#login-error').textContent = 'تم تغيير كلمة المرور. سجّل الدخول بالكلمة الجديدة.';
        });
      } },
      h('label', {}, 'كلمة المرور الحالية', h('input', { name: 'currentPassword', type: 'password', required: true, autocomplete: 'current-password' })),
      h('label', {}, 'كلمة المرور الجديدة (12 حرفاً على الأقل)', h('input', { name: 'newPassword', type: 'password', required: true, minlength: 12, autocomplete: 'new-password' })),
      h('label', {}, 'تأكيد كلمة المرور الجديدة', h('input', { name: 'confirm', type: 'password', required: true, minlength: 12, autocomplete: 'new-password' })),
      err,
      h('button', { type: 'submit' }, 'حفظ'))));
  }

  $('#change-password').addEventListener('click', () => renderPasswordChange(false));

  $('#logout').addEventListener('click', async () => {
    const token = sessionStorage.getItem(REFRESH_KEY);
    sessionStorage.removeItem(REFRESH_KEY);
    try {
      if (token) await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: token }) });
    } catch {
      // Local logout must still complete when the network is unavailable.
    } finally {
      showLogin();
    }
  });

  const TABS = [
    { id: 'reception', label: 'الاستقبال', perm: 'checkin.record', render: renderReception },
    { id: 'members', label: 'الأعضاء', perm: 'member.read', render: renderMembers },
    { id: 'leads', label: 'العملاء المحتملون', perm: 'lead.manage', render: renderLeads },
    { id: 'cash', label: 'الصندوق والمدفوعات', perm: 'payment.collect', render: renderCash },
    { id: 'invoices', label: 'الفواتير', perm: 'invoice.read', render: renderInvoices },
    { id: 'audit', label: 'سجل التدقيق', perm: 'audit.read', render: renderAuditLogs },
    { id: 'reports', label: 'التقارير', perm: 'report.view', render: renderReports },
    { id: 'import', label: 'استيراد', perm: 'import.run', render: renderImport },
    { id: 'admin', label: 'الإدارة', perm: 'staff.manage', render: renderAdmin },
  ];

  async function start() {
    state.me = await api('GET', '/auth/me');
    if (state.me.mustChangePassword) {
      $('#login-view').hidden = true;
      $('#app-view').hidden = false;
      $('#who').replaceChildren(whoName(), ' · تغيير كلمة المرور مطلوب');
      renderPasswordChange(true);
      return;
    }
    $('#branch-select').parentElement.hidden = false;
    $('#change-password').hidden = false;
    state.branches = await api('GET', '/branches');
    $('#who').replaceChildren(whoName(), ` · ${state.me.roles.join('، ')}`);
    const sel = $('#branch-select');
    sel.replaceChildren(...state.branches.map((b) => h('option', { value: b.id }, `${b.code} — ${b.name}`)));
    const saved = localStorage.getItem(BRANCH_KEY);
    state.branchId = state.branches.some((b) => b.id === saved) ? saved : state.branches[0] && state.branches[0].id;
    if (state.branchId) sel.value = state.branchId;
    const tabs = renderTabs();
    $('#login-view').hidden = true;
    $('#app-view').hidden = false;
    if (!state.branchId && !can('branch.manage')) {
      $('#view').replaceChildren(h('div', { class: 'card' }, 'لا يوجد فرع مفعّل لحسابك.'));
      return;
    }
    go(tabs.some((t) => t.id === state.tab) ? state.tab : tabs[0] && tabs[0].id);
  }

  // Tabs depend on the permissions held in the selected branch.
  function renderTabs() {
    const tabs = TABS.filter((t) => can(t.perm) || (t.id === 'admin' && (can('branch.manage') || can('plan.manage'))));
    $('#tabs').replaceChildren(
      ...tabs.map((t) => h('button', { type: 'button', role: 'tab', 'data-tab': t.id, onclick: () => go(t.id) }, t.label)),
    );
    return tabs;
  }

  $('#branch-select').addEventListener('change', (ev) => {
    state.branchId = ev.target.value;
    localStorage.setItem(BRANCH_KEY, state.branchId);
    const tabs = renderTabs();
    go(tabs.some((t) => t.id === state.tab) ? state.tab : tabs[0] && tabs[0].id);
  });

  async function go(tabId) {
    const tab = TABS.find((t) => t.id === tabId);
    if (!tab) return;
    state.tab = tabId;
    document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tabId)));
    const view = $('#view');
    // Every tab except administration works on the selected branch. With no branch yet,
    // point to the administration tab instead of sending an empty branchId.
    if (!state.branchId && tabId !== 'admin') {
      view.replaceChildren(
        h('div', { class: 'card' },
          h('p', {}, 'لا توجد فروع بعد. أضف الفرع الأول من تبويب «الإدارة» لتبدأ.'),
          can('branch.manage') ? h('button', { type: 'button', onclick: () => go('admin') }, 'اذهب إلى الإدارة') : null),
      );
      return;
    }
    view.replaceChildren(h('p', { class: 'muted' }, 'جارٍ التحميل…'));
    try {
      view.replaceChildren(await tab.render());
    } catch (e) {
      const message = e instanceof TypeError
        ? 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت ثم أعد المحاولة.'
        : e.message || 'حدث خطأ غير متوقع أثناء تحميل الشاشة.';
      view.replaceChildren(h('div', { class: 'card error stack', role: 'alert' },
        h('p', {}, message),
        h('button', { type: 'button', class: 'ghost', onclick: () => go(tabId) }, 'إعادة المحاولة')));
    }
  }

  const branch = () => state.branches.find((b) => b.id === state.branchId);
  const stateBadge = (s) => {
    const map = { ACTIVE: ['ساري', 'ok'], UPCOMING: ['لم يبدأ', 'warn'], FROZEN: ['مجمّد', 'warn'], EXPIRED: ['منتهي', 'bad'], CANCELLED: ['ملغى', 'bad'] };
    const [t, c] = map[s] || [s, ''];
    return h('span', { class: `badge ${c}` }, t);
  };

  // ---------- Reception ----------
  async function renderReception() {
    const result = h('div', { 'aria-live': 'assertive' });
    const list = h('div');
    let currentPage = 1;
    async function loadToday(page = currentPage) {
      const data = await api('GET', `/check-ins?branchId=${state.branchId}&page=${page}&pageSize=50`);
      currentPage = data.page;
      const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
      const table = data.items.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'الوقت'), h('th', {}, 'العضو'), h('th', {}, 'النتيجة'))),
        h('tbody', {}, data.items.map((r) => h('tr', {},
          h('td', {}, fmtTime(r.decidedAt)),
          h('td', {}, r.member ? `${r.member.memberNo} — ${r.member.fullName}` : '—'),
          h('td', {}, h('span', { class: `badge ${r.result === 'ALLOWED' ? 'ok' : 'bad'}` }, r.reasonText))))))
        : h('p', { class: 'muted' }, 'لا توجد حركات حضور لهذا الفرع اليوم');
      const pager = h('div', { class: 'row' },
        h('span', { class: 'muted' }, `صفحة ${data.page} من ${pages} · ${data.total} سجل`),
        data.page > 1 ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => loadToday(data.page - 1)) }, 'السابق') : null,
        data.page < pages ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => loadToday(data.page + 1)) }, 'التالي') : null);
      list.replaceChildren(table, pager);
    }
    async function checkIn(body, button) {
      await busy(button, async () => {
        const d = await api('POST', '/check-ins', { branchId: state.branchId, ...body });
        result.replaceChildren(
          h('div', { class: `door ${d.result === 'ALLOWED' ? 'ok' : 'bad'}` },
            d.result === 'ALLOWED' ? 'مسموح بالدخول' : 'الدخول مرفوض',
            h('small', {}, d.reasonText, d.member ? ` — ${d.member.memberNo} ${d.member.fullName}` : '',
              d.subscription ? ` · ينتهي ${d.subscription.endDate}` : '',
              d.subscription && d.subscription.remainingSessions !== null ? ` · جلسات متبقية ${d.subscription.remainingSessions}` : '',
              d.balance && Number(d.balance) > 0 ? ` · مستحق ${d.balance}` : '')));
        await loadToday(1);
      });
    }
    const form = h('form', { class: 'row', onsubmit: (ev) => {
      ev.preventDefault();
      const v = ev.target.elements.q.value.trim();
      if (!v) return;
      if (v.includes('.')) checkIn({ qrToken: v }, ev.submitter);
      else if (/^\d{1,9}$/.test(v)) checkIn({ memberNo: Number(v) }, ev.submitter);
      else toast('أدخل رقم العضوية أو امسح رمز QR', true);
      ev.target.reset();
    } },
      h('label', {}, 'رقم العضوية أو رمز QR', h('input', { name: 'q', autofocus: true, autocomplete: 'off', inputmode: 'text' })),
      h('button', { type: 'submit' }, 'تسجيل دخول'));
    await loadToday();
    return h('div', { class: 'grid' },
      h('div', { class: 'card stack' }, h('h2', {}, `تسجيل الحضور — ${branch().name}`), form, result),
      h('div', { class: 'card' }, h('h2', {}, 'حضور اليوم'), list));
  }

  // ---------- Members ----------
  async function renderMembers() {
    const results = h('div');
    const detail = h('div');
    let currentQuery = '';
    async function search(q, page = 1) {
      currentQuery = q || '';
      const data = await api('GET', `/members?branchId=${state.branchId}&page=${page}&pageSize=50&q=${encodeURIComponent(currentQuery)}`);
      const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
      const table = data.items.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'رقم'), h('th', {}, 'الاسم'), h('th', {}, 'الهاتف'), h('th', {}, 'الفرع'))),
        h('tbody', {}, data.items.map((m) => h('tr', { class: 'clickable', tabindex: 0, onclick: () => showMember(m.id), onkeydown: (e) => e.key === 'Enter' && showMember(m.id) },
          h('td', { class: 'num' }, m.memberNo), h('td', {}, m.fullName), h('td', { class: 'num' }, phoneText(m.phone)), h('td', {}, m.homeBranch.code)))))
        : h('p', { class: 'muted' }, currentQuery ? 'لا توجد نتائج مطابقة للبحث' : 'لا يوجد أعضاء مسجلون في هذا الفرع بعد');
      const pager = h('div', { class: 'row' },
        h('span', { class: 'muted' }, `صفحة ${data.page} من ${pages}`),
        data.page > 1 ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => search(currentQuery, data.page - 1)) }, 'السابق') : null,
        data.page < pages ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => search(currentQuery, data.page + 1)) }, 'التالي') : null);
      results.replaceChildren(h('p', { class: 'muted' }, `${data.total} عضو في هذا الفرع`), table, pager);
    }

    async function showMember(id) {
      const m = await api('GET', `/members/${id}`);
      const plans = can('subscription.sell') ? await api('GET', `/plans?branchId=${state.branchId}`) : [];
      const subRows = m.subscriptions.map((s) => h('tr', {},
        h('td', {}, s.planName), h('td', { class: 'num' }, `${s.startDate} ← ${s.endDate}`), h('td', {}, stateBadge(s.state)),
        h('td', {}, s.remainingSessions ?? '—'), h('td', {}, money(s.price)),
        h('td', {}, subActions(s, id))));
      const sell = can('subscription.sell') && plans.length ? h('form', { class: 'row', onsubmit: (ev) => {
        ev.preventDefault();
        const f = formData(ev.target);
        busy(ev.submitter, async () => {
          await api('POST', '/subscriptions', { memberId: id, branchId: state.branchId, planId: f.planId, ...(f.price ? { price: f.price } : {}), ...(f.startDate ? { startDate: f.startDate } : {}) }, { idempotent: newKey() });
          toast('تم بيع الاشتراك');
          await showMember(id);
        });
      } },
        // F-53: the price at this branch; plans with no price in the branch currency are not offered.
        h('label', {}, 'الخطة', h('select', { name: 'planId', required: true }, plans.filter((p) => p.priceAtBranch).map((p) => h('option', { value: p.id }, `${p.name} — ${p.priceAtBranch.price} ${p.priceAtBranch.currency}`)))),
        can('discount.apply') ? h('label', {}, 'سعر بعد الخصم (اختياري)', h('input', { name: 'price', inputmode: 'decimal', pattern: '\\d+(\\.\\d{1,2})?' })) : null,
        h('label', {}, 'تاريخ البدء (اختياري)', h('input', { name: 'startDate', type: 'date' })),
        h('button', { type: 'submit' }, 'بيع اشتراك')) : null;
      const pay = can('payment.collect') ? h('form', { class: 'row', onsubmit: (ev) => {
        ev.preventDefault();
        const f = formData(ev.target);
        busy(ev.submitter, async () => {
          const p = await api('POST', '/payments', { memberId: id, branchId: state.branchId, amount: f.amount, method: f.method, ...(f.reference ? { reference: f.reference } : {}) }, { idempotent: newKey() });
          toast(`تم الاستلام — إيصال ${p.receiptNo}`);
          await showMember(id);
        });
      } },
        h('label', {}, 'المبلغ', h('input', { name: 'amount', required: true, inputmode: 'decimal', pattern: '\\d+(\\.\\d{1,2})?' })),
        h('label', {}, 'الطريقة', h('select', { name: 'method' },
          h('option', { value: 'CASH' }, 'نقداً'), h('option', { value: 'CARD' }, 'بطاقة'), h('option', { value: 'BANK_TRANSFER' }, 'تحويل بنكي'), h('option', { value: 'MOBILE_WALLET' }, 'محفظة'))),
        h('label', {}, 'مرجع (اختياري)', h('input', { name: 'reference' })),
        h('button', { type: 'submit' }, 'استلام دفعة')) : null;
      const statement = h('div');
      detail.replaceChildren(h('div', { class: 'card stack' },
        h('h2', {}, `${m.memberNo} — ${m.fullName}`),
        h('p', {}, h('span', { class: 'num' }, phoneText(m.phone)), ' · ', m.homeBranch.name, ' · الرصيد المستحق: ', money(m.balance), ` ${m.balanceCurrency}`),
        h('div', { class: 'row' },
          can('member.write') ? h('button', { type: 'button', class: 'ghost', onclick: () => editMember(m) }, 'تعديل بيانات العضو') : null,
          can('member.write') && state.branches.length > 1 ? h('button', { type: 'button', class: 'ghost', onclick: () => transferMember(m) }, 'نقل إلى فرع آخر') : null),
        h('h3', {}, 'الاشتراكات'),
        h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'الخطة'), h('th', {}, 'المدة'), h('th', {}, 'الحالة'), h('th', {}, 'جلسات'), h('th', {}, 'السعر'), h('th', {}, ''))), h('tbody', {}, subRows)),
        sell, pay,
        h('button', { class: 'ghost', type: 'button', onclick: async (ev) => busy(ev.target, async () => {
          const lines = await api('GET', `/members/${id}/statement`);
          statement.replaceChildren(h('table', { class: 'member-statement' },
            h('thead', {}, h('tr', {}, h('th', {}, 'التاريخ'), h('th', {}, 'البيان'), h('th', {}, 'مدين'), h('th', {}, 'دائن'), h('th', {}, 'الرصيد'), h('th', {}, 'العملة'))),
            h('tbody', {}, lines.map((l) => h('tr', {}, h('td', {}, fmtTime(l.postedAt)), h('td', {}, l.memo || l.sourceType), h('td', {}, money(l.charge)), h('td', {}, money(l.credit)), h('td', {}, money(l.balance)), h('td', { class: 'num' }, l.currency))))));
        }) }, 'كشف الحساب'),
        statement));
      detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function editMember(m) {
      const form = h('form', { class: 'stack card', onsubmit: (ev) => {
        ev.preventDefault();
        const f = formData(ev.target);
        busy(ev.submitter, async () => {
          await api('PATCH', `/members/${m.id}`, f);
          toast('تم تحديث بيانات العضو');
          await showMember(m.id);
        });
      } },
        h('h3', {}, 'تعديل بيانات العضو'),
        h('label', {}, 'الاسم', h('input', { name: 'fullName', required: true, minlength: 2, value: m.fullName })),
        h('label', {}, 'الهاتف', h('input', { name: 'phone', required: true, value: m.phone, dir: 'ltr' })),
        h('label', {}, 'الجنس', h('select', { name: 'gender' },
          h('option', { value: '', selected: !m.gender }, '—'),
          h('option', { value: 'MALE', selected: m.gender === 'MALE' }, 'ذكر'),
          h('option', { value: 'FEMALE', selected: m.gender === 'FEMALE' }, 'أنثى'))),
        h('label', {}, 'تاريخ الميلاد', h('input', { name: 'birthDate', type: 'date', value: m.birthDate || '' })),
        h('label', {}, 'جهة اتصال الطوارئ', h('input', { name: 'emergencyContactName', value: m.emergencyContactName || '' })),
        h('label', {}, 'هاتف الطوارئ', h('input', { name: 'emergencyContactPhone', value: m.emergencyContactPhone || '', dir: 'ltr' })),
        h('label', {}, 'ملاحظات', h('textarea', { name: 'notes', rows: 3 }, m.notes || '')),
        h('label', {}, 'الحالة', h('select', { name: 'status' },
          h('option', { value: 'ACTIVE', selected: m.status === 'ACTIVE' }, 'نشط'),
          h('option', { value: 'INACTIVE', selected: m.status === 'INACTIVE' }, 'غير نشط'),
          h('option', { value: 'BLOCKED', selected: m.status === 'BLOCKED' }, 'محظور'))),
        h('div', { class: 'row' }, h('button', { type: 'submit' }, 'حفظ التعديلات'), h('button', { type: 'button', class: 'ghost', onclick: () => showMember(m.id) }, 'إلغاء')));
      detail.replaceChildren(form);
    }

    function transferMember(m) {
      const targets = state.branches.filter((b) => b.id !== m.homeBranchId);
      if (!targets.length) { toast('لا يوجد فرع آخر ضمن صلاحياتك', true); return; }
      const form = h('form', { class: 'stack card', onsubmit: (ev) => {
        ev.preventDefault();
        const f = formData(ev.target);
        const target = targets.find((b) => b.id === f.homeBranchId);
        if (!target || !confirm(`تأكيد نقل العضو إلى ${target.name}؟`)) return;
        busy(ev.submitter, async () => {
          await api('POST', `/members/${m.id}/transfer`, { homeBranchId: target.id });
          toast('تم نقل العضو إلى الفرع الجديد');
          await showMember(m.id);
        });
      } },
        h('h3', {}, 'نقل العضو إلى فرع آخر'),
        h('p', { class: 'muted' }, `الفرع الحالي: ${m.homeBranch.name}`),
        h('label', {}, 'الفرع الجديد', h('select', { name: 'homeBranchId', required: true }, targets.map((b) => h('option', { value: b.id }, `${b.code} — ${b.name}`)))),
        h('div', { class: 'row' }, h('button', { type: 'submit' }, 'تأكيد النقل'), h('button', { type: 'button', class: 'ghost', onclick: () => showMember(m.id) }, 'إلغاء')));
      detail.replaceChildren(form);
    }

    function subActions(s, memberId) {
      const out = [];
      const act = (label, path, body, cls) => h('button', { type: 'button', class: cls || 'ghost', onclick: (ev) => busy(ev.target, async () => {
        await api('POST', path, body);
        await showMember(memberId);
      }) }, label);
      if (can('subscription.freeze') && s.state === 'ACTIVE') out.push(act('تجميد', `/subscriptions/${s.id}/freeze`, {}));
      if (can('subscription.freeze') && s.state === 'FROZEN') out.push(act('إلغاء التجميد', `/subscriptions/${s.id}/unfreeze`, {}));
      if (can('subscription.cancel') && s.state !== 'CANCELLED') {
        out.push(h('button', { type: 'button', class: 'danger', onclick: (ev) => {
          const reason = prompt('سبب الإلغاء');
          if (!reason || reason.trim().length < 2) return;
          busy(ev.target, async () => {
            await api('POST', `/subscriptions/${s.id}/cancel`, { reason: reason.trim() });
            await showMember(memberId);
          });
        } }, 'إلغاء'));
      }
      return out;
    }

    const create = can('member.write') ? h('form', { class: 'stack card', onsubmit: (ev) => {
      ev.preventDefault();
      const f = formData(ev.target);
      busy(ev.submitter, async () => {
        const m = await api('POST', '/members', { ...f, homeBranchId: state.branchId });
        ev.target.reset();
        toast(`أُضيف العضو رقم ${m.memberNo}`);
        await search('');
        await showMember(m.id);
      });
    } },
      h('h2', {}, 'عضو جديد'),
      h('label', {}, 'الاسم الكامل', h('input', { name: 'fullName', required: true, minlength: 2 })),
      h('label', {}, 'الهاتف (بالصيغة الدولية)', h('input', { name: 'phone', required: true, placeholder: '+249912345678', inputmode: 'tel', dir: 'ltr' })),
      h('label', {}, 'الجنس', h('select', { name: 'gender' }, h('option', { value: '' }, '—'), h('option', { value: 'MALE' }, 'ذكر'), h('option', { value: 'FEMALE' }, 'أنثى'))),
      h('label', {}, 'جهة اتصال الطوارئ', h('input', { name: 'emergencyContactName' })),
      h('label', {}, 'هاتف الطوارئ', h('input', { name: 'emergencyContactPhone', inputmode: 'tel', dir: 'ltr' })),
      h('button', { type: 'submit' }, 'إضافة')) : null;

    const searchForm = h('form', { class: 'row', onsubmit: (ev) => {
      ev.preventDefault();
      busy(ev.submitter, () => search(ev.target.elements.q.value));
    } }, h('label', {}, 'بحث بالاسم أو الهاتف أو الرقم', h('input', { name: 'q' })), h('button', { type: 'submit' }, 'بحث'));
    await search('');
    return h('div', { class: 'stack' },
      h('div', { class: 'grid' }, h('div', { class: 'card stack' }, h('h2', {}, 'الأعضاء'), searchForm, results), create),
      detail);
  }

  // ---------- Leads ----------
  async function renderLeads() {
    const list = h('div');
    let currentPage = 1;
    async function load(due, page = 1) {
      const data = await api('GET', `/leads?branchId=${state.branchId}${due ? '&due=true' : ''}&page=${page}&pageSize=50`);
      currentPage = data.page;
      const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
      const statusText = { NEW: 'جديد', CONTACTED: 'تم التواصل', TRIAL: 'تجربة', CONVERTED: 'أصبح عضواً', LOST: 'مفقود' };
      const table = data.items.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'الاسم'), h('th', {}, 'الهاتف'), h('th', {}, 'المصدر'), h('th', {}, 'الحالة'), h('th', {}, 'المتابعة القادمة'), h('th', {}, ''))),
        h('tbody', {}, data.items.map((l) => h('tr', {},
          h('td', {}, l.fullName), h('td', { class: 'num' }, phoneText(l.phone)), h('td', {}, l.source || '—'), h('td', {}, statusText[l.status] || l.status),
          h('td', {}, l.nextFollowUpAt ? fmtTime(l.nextFollowUpAt) : '—'),
          h('td', {}, l.status === 'CONVERTED' || l.status === 'LOST' ? '' : [
            h('button', { type: 'button', class: 'ghost', onclick: (ev) => {
              const note = prompt('ملاحظة المتابعة');
              if (!note) return;
              busy(ev.target, async () => { await api('POST', `/leads/${l.id}/follow-ups`, { note }); await load(due, currentPage); });
            } }, 'متابعة'),
            can('member.write') ? h('button', { type: 'button', onclick: (ev) => busy(ev.target, async () => {
              const m = await api('POST', `/leads/${l.id}/convert`, {});
              toast(`أصبح عضواً برقم ${m.memberNo}`);
              await load(due, currentPage);
            }) }, 'تحويل لعضو') : null,
            h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, async () => { await api('PATCH', `/leads/${l.id}`, { status: 'LOST' }); await load(due, currentPage); }) }, 'مفقود'),
          ]))))) : h('p', { class: 'muted' }, due ? 'لا توجد متابعات مستحقة حالياً' : 'لا يوجد عملاء محتملون مسجلون بعد');
      const pager = h('div', { class: 'row' },
        h('span', { class: 'muted' }, `صفحة ${data.page} من ${pages} · ${data.total} عميل محتمل`),
        data.page > 1 ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => load(due, data.page - 1)) }, 'السابق') : null,
        data.page < pages ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => load(due, data.page + 1)) }, 'التالي') : null);
      list.replaceChildren(table, pager);
    }
    await load(false);
    return h('div', { class: 'grid' },
      h('div', { class: 'card stack' }, h('h2', {}, 'العملاء المحتملون'),
        h('div', { class: 'row' }, h('button', { class: 'ghost', type: 'button', onclick: () => load(false) }, 'الكل'), h('button', { class: 'ghost', type: 'button', onclick: () => load(true) }, 'مستحقة المتابعة')),
        list),
      h('form', { class: 'card stack', onsubmit: (ev) => {
        ev.preventDefault();
        const f = formData(ev.target);
        busy(ev.submitter, async () => {
          await api('POST', '/leads', { ...f, branchId: state.branchId, ...(f.nextFollowUpAt ? { nextFollowUpAt: new Date(f.nextFollowUpAt).toISOString() } : {}) });
          ev.target.reset();
          await load(false);
        });
      } },
        h('h2', {}, 'استفسار جديد'),
        h('label', {}, 'الاسم', h('input', { name: 'fullName', required: true, minlength: 2 })),
        h('label', {}, 'الهاتف', h('input', { name: 'phone', required: true, placeholder: '+249912345678' })),
        h('label', {}, 'المصدر', h('input', { name: 'source', placeholder: 'فيسبوك، صديق، لافتة…' })),
        h('label', {}, 'موعد المتابعة', h('input', { name: 'nextFollowUpAt', type: 'datetime-local' })),
        h('button', { type: 'submit' }, 'حفظ')));
  }

  // ---------- Cash and payments ----------
  async function renderCash() {
    const box = h('div', { class: 'card stack' });
    const payList = h('div');
    const sessionHistory = h('div');
    let sessionHistoryPage = 1;

    async function loadSessionHistory(page = sessionHistoryPage) {
      if (!can('cash.session')) {
        sessionHistory.replaceChildren(h('p', { class: 'muted' }, 'لا تملك صلاحية عرض جلسات الصندوق'));
        return;
      }
      const data = await api('GET', `/cash-sessions?branchId=${state.branchId}&page=${page}&pageSize=20`);
      sessionHistoryPage = data.page;
      const rows = data.items.map((session) => h('tr', {},
        h('td', {}, fmtTime(session.openedAt)),
        h('td', {}, session.isOpen ? h('span', { class: 'badge warn' }, 'مفتوح') : h('span', { class: 'badge' }, 'مغلق')),
        h('td', { class: 'num' }, money(session.openingFloat), ` ${branch().currency}`),
        h('td', { class: 'num' }, session.expectedCash === null ? '—' : money(session.expectedCash)),
        h('td', { class: 'num' }, session.countedCash === null ? '—' : money(session.countedCash)),
        h('td', { class: 'num' }, session.difference === null ? '—' : money(session.difference)),
        h('td', {}, session.closedAt ? fmtTime(session.closedAt) : '—')));
      const table = data.items.length ? h('table', {},
        h('thead', {}, h('tr', {},
          h('th', {}, 'وقت الفتح'), h('th', {}, 'الحالة'), h('th', {}, `رصيد البداية (${branch().currency})`),
          h('th', {}, 'النقد المتوقع'), h('th', {}, 'النقد المعدود'), h('th', {}, 'الفرق'), h('th', {}, 'وقت الإغلاق'))),
        h('tbody', {}, rows)) : h('p', { class: 'muted' }, 'لا توجد جلسات صندوق لهذا الفرع بعد');
      const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
      const pager = h('div', { class: 'row' },
        h('span', { class: 'muted' }, `صفحة ${data.page} من ${pages} · ${data.total} جلسة`),
        data.page > 1 ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => loadSessionHistory(data.page - 1)) }, 'السابق') : null,
        data.page < pages ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => loadSessionHistory(data.page + 1)) }, 'التالي') : null);
      sessionHistory.replaceChildren(table, pager);
    }
    async function loadSession() {
      if (!can('cash.session')) { box.replaceChildren(h('p', { class: 'muted' }, 'لا تملك صلاحية الصندوق')); return; }
      const openPage = await api('GET', `/cash-sessions?branchId=${state.branchId}&open=true&page=1&pageSize=1`);
      const open = openPage.items[0];
      if (!open) {
        box.replaceChildren(h('h2', {}, 'الصندوق مغلق'), h('form', { class: 'row', onsubmit: (ev) => {
          ev.preventDefault();
          busy(ev.submitter, async () => { await api('POST', '/cash-sessions/open', { branchId: state.branchId, openingFloat: formData(ev.target).openingFloat }); await loadSession(); await loadSessionHistory(); });
        } }, h('label', {}, 'رصيد البداية', h('input', { name: 'openingFloat', required: true, value: '0.00', inputmode: 'decimal' })), h('button', { type: 'submit' }, 'فتح الصندوق')));
        return;
      }
      box.replaceChildren(h('h2', {}, 'الصندوق مفتوح'), h('p', {}, 'منذ ', fmtTime(open.openedAt), ' · رصيد البداية ', money(open.openingFloat)),
        h('form', { class: 'row', onsubmit: (ev) => {
          ev.preventDefault();
          const f = formData(ev.target);
          busy(ev.submitter, async () => {
            const c = await api('POST', `/cash-sessions/${open.id}/close`, f);
            toast(`أُغلق الصندوق. المتوقع ${c.expectedCash}، المعدود ${c.countedCash}، الفرق ${c.difference}`);
            await loadSession();
            await loadSessionHistory();
          });
        } }, h('label', {}, 'النقد المعدود', h('input', { name: 'countedCash', required: true, inputmode: 'decimal' })), h('label', {}, 'ملاحظة', h('input', { name: 'note' })), h('button', { type: 'submit' }, 'إغلاق وجرد')));
    }
    const paymentDetail = h('div');
    async function showPayment(id) {
      const payment = await api('GET', `/payments/${id}`);
      let openInvoices = [];
      if (payment.kind === 'PAYMENT' && payment.unallocatedAmount !== '0.00' && can('payment.allocate') && can('invoice.read')) {
        const result = await api('GET', `/invoices?memberId=${payment.memberId}&page=1&pageSize=100`);
        openInvoices = result.items.filter((invoice) => invoice.currency === payment.currency && invoice.outstanding !== '0.00');
      }
      const allocationRows = payment.allocations.map((allocation) => h('tr', {},
        h('td', {}, allocation.invoiceNo),
        h('td', {}, money(allocation.amount), ` ${allocation.currency}`),
        h('td', {}, can('payment.allocate') ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => {
          if (!window.confirm(`فك تخصيص ${allocation.amount} ${allocation.currency} من الفاتورة ${allocation.invoiceNo}؟`)) return;
          busy(ev.target, async () => {
            await api('POST', `/payment-allocations/${allocation.id}/reverse`, {}, { idempotent: newKey() });
            toast('تم فك التخصيص');
            await showPayment(id);
            await loadPayments(paymentPage);
          });
        } }, 'فك التخصيص') : '')));
      const refundRows = payment.refunds.map((refund) => h('li', {}, `${refund.receiptNo} — ${refund.amount} ${refund.currency}`));
      const allocateForm = openInvoices.length ? h('form', { class: 'row', onsubmit: (ev) => {
        ev.preventDefault();
        const invoiceId = formData(ev.target).invoiceId;
        if (!invoiceId) return;
        busy(ev.submitter, async () => {
          await api('POST', `/payments/${id}/allocations`, { invoiceId }, { idempotent: newKey() });
          toast('تم تخصيص الدفعة للفاتورة');
          await showPayment(id);
          await loadPayments(paymentPage);
        });
      } },
        h('label', {}, 'الفاتورة المفتوحة', h('select', { name: 'invoiceId', required: true },
          openInvoices.map((invoice) => h('option', { value: invoice.id }, `${invoice.invoiceNo} — متبقي ${invoice.outstanding} ${invoice.currency}`)))),
        h('button', { type: 'submit' }, 'تخصيص الدفعة')) : null;
      paymentDetail.replaceChildren(h('div', { class: 'card stack payment-detail' },
        h('div', { class: 'row' }, h('h2', {}, `تفاصيل الإيصال ${payment.receiptNo}`),
          h('button', { type: 'button', class: 'ghost', onclick: () => paymentDetail.replaceChildren() }, 'إغلاق')),
        h('p', {}, `العضو: ${payment.member?.memberNo ?? ''} — ${payment.member?.fullName ?? ''} · ${payment.branch?.name ?? ''}`),
        h('p', {}, 'المبلغ: ', money(payment.amount), ` ${payment.currency} · الطريقة: ${payment.method}`),
        h('p', {}, 'الرصيد غير المخصص: ', money(payment.unallocatedAmount), ` ${payment.unallocatedCurrency}`),
        h('h3', {}, 'التخصيصات الحالية'),
        payment.allocations.length ? h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'الفاتورة'), h('th', {}, 'المبلغ'), h('th', {}, 'الإجراء'))),
          h('tbody', {}, allocationRows)) : h('p', { class: 'muted' }, 'لا توجد تخصيصات فعالة'),
        allocateForm,
        openInvoices.length === 0 && payment.unallocatedAmount !== '0.00' ? h('p', { class: 'muted' }, 'لا توجد فاتورة مفتوحة بنفس العضو والعملة ضمن نطاق صلاحياتك؛ يبقى المبلغ رصيداً دائناً غير مخصص') : null,
        h('h3', {}, 'الاستردادات'),
        refundRows.length ? h('ul', {}, refundRows) : h('p', { class: 'muted' }, 'لا توجد استردادات')));
      paymentDetail.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    let paymentPage = 1;
    async function loadPayments(page = paymentPage) {
      const data = await api('GET', `/payments?branchId=${state.branchId}&from=${today()}&to=${today()}&page=${page}&pageSize=20`);
      paymentPage = data.page;
      const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
      const table = data.items.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'الإيصال'), h('th', {}, 'الوقت'), h('th', {}, 'العضو'), h('th', {}, 'النوع'), h('th', {}, 'الطريقة'), h('th', {}, 'المبلغ'), h('th', {}, ''))),
        h('tbody', {}, data.items.map((p) => h('tr', {},
          h('td', { class: 'num' }, p.receiptNo), h('td', {}, fmtTime(p.paidAt)), h('td', {}, p.member ? `${p.member.memberNo} ${p.member.fullName}` : ''),
          h('td', {}, p.kind === 'REFUND' ? h('span', { class: 'badge bad' }, 'استرداد') : 'دفعة'), h('td', {}, p.method), h('td', {}, money(p.amount)),
          h('td', {}, h('div', { class: 'row' },
            p.kind === 'PAYMENT' && can('payment.collect') ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => showPayment(p.id)) }, 'تفاصيل') : null,
            p.kind === 'PAYMENT' && can('payment.refund') ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => {
              const amount = prompt('مبلغ الاسترداد', p.amount);
              if (!amount) return;
              const reason = prompt('السبب');
              if (!reason || reason.trim().length < 2) return;
              busy(ev.target, async () => {
                await api('POST', `/payments/${p.id}/refund`, { amount, reason: reason.trim() }, { idempotent: newKey() });
                toast('تم الاسترداد');
                await loadPayments(paymentPage); await loadSession();
              });
            } }, 'استرداد') : null))))))
        : h('p', { class: 'muted' }, 'لا توجد مدفوعات مسجلة لهذا الفرع اليوم');
      const pager = h('div', { class: 'row' },
        h('span', { class: 'muted' }, `صفحة ${data.page} من ${pages} · ${data.total} حركة`),
        data.page > 1 ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => loadPayments(data.page - 1)) }, 'السابق') : null,
        data.page < pages ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => loadPayments(data.page + 1)) }, 'التالي') : null);
      payList.replaceChildren(table, pager);
    }
    await Promise.all([loadSession(), loadPayments(), loadSessionHistory()]);
    return h('div', { class: 'stack' },
      box,
      h('div', { class: 'card stack' }, h('h2', {}, 'سجل جلسات الصندوق'), h('p', { class: 'muted' }, `الفرع ${branch().name} · جميع القيم بعملة ${branch().currency}`), sessionHistory),
      h('div', { class: 'card stack' }, h('h2', {}, 'مدفوعات اليوم'), payList, paymentDetail));
  }

  // ---------- Invoices ----------
  async function renderInvoices() {
    const list = h('div');
    const detail = h('div');
    async function showInvoice(id) {
      const invoice = await api('GET', `/invoices/${id}`);
      const printView = h('section', { id: 'invoice-print', class: 'invoice-print', 'aria-label': 'نسخة طباعة الفاتورة' },
        h('header', { class: 'invoice-print-header' },
          h('div', {}, h('h1', {}, 'ARIMAS GYM'), h('p', {}, invoice.branch.name), h('p', {}, `رمز الفرع: ${invoice.branch.code}`)),
          h('div', {}, h('h2', {}, 'فاتورة'), h('p', {}, `رقم الفاتورة: ${invoice.invoiceNo}`), h('p', {}, `تاريخ الإصدار: ${invoice.issueDate}`))),
        h('section', { class: 'invoice-print-member' },
          h('h3', {}, 'بيانات العميل'),
          h('p', {}, `رقم العضوية: ${invoice.member.memberNo}`),
          h('p', {}, `الاسم: ${invoice.member.fullName}`),
          h('p', {}, 'الهاتف: ', phoneText(invoice.member.phone))),
        h('h3', {}, 'تفاصيل الفاتورة'),
        h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'الوصف'), h('th', {}, 'الكمية'), h('th', {}, 'سعر الوحدة'), h('th', {}, 'الخصم'), h('th', {}, 'الإجمالي'))),
          h('tbody', {}, invoice.lines.map((line) => h('tr', {},
            h('td', {}, line.lineNo), h('td', {}, line.description), h('td', {}, line.quantity),
            h('td', {}, money(line.unitPrice)), h('td', {}, money(line.discount)), h('td', {}, money(line.lineTotal)))))),
        h('table', { class: 'invoice-print-totals' },
          h('tbody', {},
            h('tr', {}, h('th', {}, 'الإجمالي قبل الخصم'), h('td', {}, money(invoice.subtotal), ` ${invoice.currency}`)),
            h('tr', {}, h('th', {}, 'الخصم'), h('td', {}, money(invoice.discountTotal), ` ${invoice.currency}`)),
            h('tr', {}, h('th', {}, 'الضريبة'), h('td', {}, money(invoice.taxTotal), ` ${invoice.currency}`)),
            h('tr', { class: 'invoice-print-grand-total' }, h('th', {}, 'الإجمالي النهائي'), h('td', {}, money(invoice.total), ` ${invoice.currency}`)))),
        h('p', { class: 'invoice-print-note' }, 'هذه نسخة مطبوعة من الفاتورة الصادرة في النظام. لا تُنشئ هذه النسخة مستنداً مالياً جديداً ولا تعدّل السجل الأصلي.'));
      detail.replaceChildren(h('div', { class: 'card stack' },
        h('div', { class: 'row no-print' },
          h('h2', {}, invoice.invoiceNo),
          h('button', { type: 'button', onclick: () => window.print() }, 'طباعة الفاتورة'),
          h('button', { type: 'button', class: 'ghost', onclick: () => { detail.replaceChildren(); load(); } }, 'رجوع للفواتير')),
        h('p', { class: 'no-print' }, `العضو: ${invoice.member.memberNo} — ${invoice.member.fullName} · ${invoice.branch.name}`),
        h('p', { class: 'no-print' }, `التاريخ: ${invoice.issueDate} · الحالة: ${invoice.status}`),
        h('div', { class: 'kpis no-print' },
          h('div', { class: 'kpi' }, 'الإجمالي', h('b', {}, money(invoice.total), ` ${invoice.currency}`)),
          h('div', { class: 'kpi' }, 'المخصص', h('b', {}, money(invoice.allocated), ` ${invoice.currency}`)),
          h('div', { class: 'kpi' }, 'الإشعارات الدائنة', h('b', {}, money(invoice.credited), ` ${invoice.currency}`)),
          h('div', { class: 'kpi' }, 'المتبقي', h('b', {}, money(invoice.outstanding), ` ${invoice.currency}`))),
        h('div', { class: 'no-print' },
          h('h3', {}, 'بنود الفاتورة'),
          h('table', {},
            h('thead', {}, h('tr', {}, h('th', {}, 'الوصف'), h('th', {}, 'الكمية'), h('th', {}, 'السعر'), h('th', {}, 'الخصم'), h('th', {}, 'الإجمالي'))),
            h('tbody', {}, invoice.lines.map((line) => h('tr', {},
              h('td', {}, line.description), h('td', {}, line.quantity), h('td', {}, money(line.unitPrice)),
              h('td', {}, money(line.discount)), h('td', {}, money(line.lineTotal))))))),
        h('div', { class: 'no-print' },
          h('h3', {}, 'الدفعات المخصصة'),
          invoice.allocations.length ? h('table', {}, h('tbody', {}, invoice.allocations.map((allocation) => h('tr', {},
            h('td', {}, allocation.receiptNo), h('td', {}, allocation.method), h('td', {}, fmtTime(allocation.paidAt)), h('td', {}, money(allocation.amount), ` ${invoice.currency}`))))) : h('p', { class: 'muted' }, 'لا توجد دفعات مخصصة'),
          h('h3', {}, 'الإشعارات الدائنة'),
          invoice.creditNotes.length ? h('table', {}, h('tbody', {}, invoice.creditNotes.map((note) => h('tr', {},
            h('td', {}, note.creditNoteNo), h('td', {}, note.reason), h('td', {}, money(note.total), ` ${invoice.currency}`))))) : h('p', { class: 'muted' }, 'لا توجد إشعارات دائنة')),
        printView));
      detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    let invoicePage = 1;
    async function load(page = invoicePage) {
      const data = await api('GET', `/invoices?branchId=${state.branchId}&page=${page}&pageSize=50`);
      invoicePage = data.page;
      const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
      const table = data.items.length ? h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'رقم الفاتورة'), h('th', {}, 'العضو'), h('th', {}, 'التاريخ'), h('th', {}, 'الإجمالي'), h('th', {}, 'المتبقي'), h('th', {}, 'العملة'))),
        h('tbody', {}, data.items.map((invoice) => h('tr', { class: 'clickable', tabindex: 0, onclick: () => showInvoice(invoice.id), onkeydown: (ev) => ev.key === 'Enter' && showInvoice(invoice.id) },
          h('td', { class: 'num' }, invoice.invoiceNo),
          h('td', {}, `${invoice.member.memberNo} — ${invoice.member.fullName}`),
          h('td', {}, invoice.issueDate),
          h('td', {}, money(invoice.total)),
          h('td', {}, money(invoice.outstanding)),
          h('td', {}, invoice.currency))))) : h('p', { class: 'muted' }, 'لا توجد فواتير لهذا الفرع');
      const pager = h('div', { class: 'row' },
        h('span', { class: 'muted' }, `صفحة ${data.page} من ${pages} · ${data.total} فاتورة`),
        data.page > 1 ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => load(data.page - 1)) }, 'السابق') : null,
        data.page < pages ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => load(data.page + 1)) }, 'التالي') : null);
      list.replaceChildren(table, pager);
    }
    await load();
    return h('div', { class: 'stack' }, h('div', { class: 'card stack' }, h('h2', {}, `فواتير ${branch().name}`), list), detail);
  }

  // ---------- Audit log (read-only) ----------
  async function renderAuditLogs() {
    const detail = h('div', { id: 'audit-detail' });
    const entity = h('input', { name: 'entity', placeholder: 'مثال: member أو payment', maxlength: 60 });
    const entityId = h('input', { name: 'entityId', placeholder: 'معرّف السجل', maxlength: 100 });
    const list = h('div');
    let page = 1;

    async function load(nextPage = page) {
      const params = new URLSearchParams({ branchId: state.branchId, page: String(nextPage), pageSize: '25' });
      if (entity.value.trim()) params.set('entity', entity.value.trim());
      if (entityId.value.trim()) params.set('entityId', entityId.value.trim());
      const result = await api('GET', `/audit-logs?${params.toString()}`);
      page = result.page;
      const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
      const table = result.items.length ? h('table', {},
        h('thead', {}, h('tr', {},
          h('th', {}, 'التاريخ'), h('th', {}, 'الإجراء'), h('th', {}, 'الكيان'),
          h('th', {}, 'معرّف الكيان'), h('th', {}, 'المنفّذ'), h('th', {}, 'الأدوار'),
          h('th', {}, 'رقم الطلب'), h('th', {}, 'البيانات'))),
        h('tbody', {}, result.items.map((row) => h('tr', {},
          h('td', {}, fmtTime(row.createdAt)),
          h('td', {}, row.action),
          h('td', {}, row.entity),
          h('td', { class: 'num' }, row.entityId || '—'),
          h('td', { class: 'num' }, row.actorUserId || '—'),
          h('td', {}, (row.actorRoles || []).join('، ') || '—'),
          h('td', { class: 'num' }, row.requestId || '—'),
          h('td', {}, h('button', { type: 'button', class: 'ghost', onclick: () => {
            detail.replaceChildren(h('div', { class: 'card stack' },
              h('div', { class: 'row' }, h('h3', {}, `تفاصيل ${row.action}`),
                h('button', { type: 'button', class: 'ghost', onclick: () => detail.replaceChildren() }, 'إغلاق')),
              h('p', {}, `الكيان: ${row.entity} · المعرّف: ${row.entityId || '—'}`),
              h('pre', { class: 'audit-json' }, JSON.stringify(row.data ?? {}, null, 2))));
            detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } }, 'عرض البيانات')))))) : h('p', { class: 'muted' }, 'لا توجد سجلات تدقيق مطابقة');
      const pager = h('div', { class: 'row' },
        h('span', { class: 'muted' }, `صفحة ${result.page} من ${pages} · ${result.total} سجل`),
        result.page > 1 ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => load(result.page - 1)) }, 'السابق') : null,
        result.page < pages ? h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, () => load(result.page + 1)) }, 'التالي') : null);
      list.replaceChildren(table, pager);
    }

    const filters = h('form', { class: 'row', onsubmit: (ev) => {
      ev.preventDefault();
      busy(ev.submitter, () => load(1));
    } },
      h('label', {}, 'نوع الكيان', entity),
      h('label', {}, 'معرّف الكيان', entityId),
      h('button', { type: 'submit' }, 'بحث'),
      h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, async () => {
        entity.value = '';
        entityId.value = '';
        await load(1);
      }) }, 'مسح الفلاتر'));
    await load();
    return h('div', { class: 'stack' },
      h('div', { class: 'card stack' }, h('h2', {}, `سجل التدقيق — ${branch().name}`),
        h('p', { class: 'muted' }, 'سجل للقراءة فقط. تُطبّق صلاحيات الفروع من الخادم قبل عرض النتائج.'),
        filters),
      h('div', { class: 'card stack' }, list),
      detail);
  }

  // ---------- Reports ----------
  async function renderReports() {
    const out = h('div', { class: 'stack' });
    async function load(from, to) {
      const [s, expiring, debtors, trialBalance] = await Promise.all([
        api('GET', `/reports/summary?from=${from}&to=${to}&branchId=${state.branchId}`),
        api('GET', `/reports/expiring?days=7&branchId=${state.branchId}`),
        api('GET', `/reports/debtors?branchId=${state.branchId}`),
        api('GET', `/reports/trial-balance?branchId=${state.branchId}`),
      ]);
      const kpi = (label, value) => h('div', { class: 'kpi' }, label, h('b', {}, value));

      const moneyByCurrency = (values) => {
        const entries = Object.entries(values || {});
        return entries.length ? entries.map(([currency, amount]) => `${money(amount)} ${currency}`).join(' · ') : '—';
      };
      const summaryRows = s.branches.map((b) => h('tr', {},
        h('td', {}, b.branch.name),
        h('td', {}, moneyByCurrency(b.revenueByCurrency || { [b.branch.currency]: b.revenue })),
        h('td', {}, moneyByCurrency(Object.fromEntries(Object.entries(b.collectionsByCurrency || {}).map(([currency, value]) => [currency, value.net])) || { [b.branch.currency]: b.collectionsNet })),
        h('td', {}, b.checkInsAllowed),
        h('td', {}, b.checkInsDenied),
        h('td', {}, b.newMembers)));
      const summaryCard = h('div', { class: 'card' },
        h('h2', {}, 'حسب الفرع'),
        h('table', {},
          h('thead', {}, h('tr', {},
            h('th', {}, 'الفرع'), h('th', {}, 'الإيراد حسب العملة'), h('th', {}, 'التحصيل حسب العملة'),
            h('th', {}, 'حضور'), h('th', {}, 'مرفوض'), h('th', {}, 'أعضاء جدد'))),
          h('tbody', {}, summaryRows)));

      const expiringRows = expiring.map((e) => h('tr', {},
        h('td', {}, `${e.member.memberNo} ${e.member.fullName}`),
        h('td', { class: 'num' }, phoneText(e.member.phone)),
        h('td', {}, e.plan),
        h('td', { class: 'num' }, e.endDate)));
      const expiringCard = h('div', { class: 'card' },
        h('h2', {}, 'تنتهي خلال 7 أيام'),
        h('table', {}, h('tbody', {}, expiringRows)));

      const debtorRows = debtors.map((d) => h('tr', {},
        h('td', {}, d.member ? `${d.member.memberNo} ${d.member.fullName}` : ''),
        h('td', { class: 'num' }, d.member ? phoneText(d.member.phone) : ''),
        h('td', {}, money(d.balance))));
      const debtorCard = h('div', { class: 'card' },
        h('h2', {}, 'مبالغ مستحقة'),
        h('table', {}, h('tbody', {}, debtorRows)));

      const balanceCards = trialBalance.map((report) => {
        const rows = report.lines.map((line) => h('tr', {},
          h('td', {}, line.account),
          h('td', { class: 'num' }, money(line.debit)),
          h('td', { class: 'num' }, money(line.credit))));
        rows.push(h('tr', {},
          h('th', {}, 'الإجمالي'),
          h('th', { class: 'num' }, money(report.totalDebit)),
          h('th', { class: 'num' }, money(report.totalCredit))));
        const table = h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'الحساب'), h('th', {}, 'مدين'), h('th', {}, 'دائن'))),
          h('tbody', {}, rows));
        return h('div', { class: 'stack' },
          h('h3', {}, `الفرع ${report.branch}`),
          table,
          h('p', { class: report.balanced ? 'badge ok' : 'badge bad', role: 'status' },
            report.balanced ? 'متوازن — إجمالي المدين يساوي إجمالي الدائن' : 'غير متوازن — يلزم فحص القيود'));
      });
      const balancePanel = h('div', { class: 'card stack' },
        h('div', { class: 'row' },
          h('h2', {}, 'ميزان المراجعة'),
          h('span', { class: 'muted' }, `الفرع: ${branch().name} · العملة: ${branch().currency}`)),
        balanceCards.length ? balanceCards : h('p', { class: 'muted' }, 'لا توجد حركات مالية مسجلة لهذا الفرع بعد'));

      out.replaceChildren(
        s.total ? h('div', { class: 'kpis' },
          kpi('الإيراد', `${money(s.total.revenue)} ${s.total.currency}`),
          kpi('صافي التحصيل', `${money(s.total.collectionsNet)} ${s.total.currency}`),
          kpi('دخول مسموح', s.total.checkInsAllowed),
          kpi('دخول مرفوض', s.total.checkInsDenied),
          kpi('أعضاء جدد', s.total.newMembers),
          kpi('اشتراكات جديدة', s.total.newSubscriptions)) : null,
        summaryCard,
        h('div', { class: 'grid' }, expiringCard, debtorCard),
        balancePanel);
    }
    const t = today();
    await load(t, t);
    return h('div', { class: 'stack' },
      h('form', { class: 'card row', onsubmit: (ev) => {
        ev.preventDefault();
        const f = formData(ev.target);
        busy(ev.submitter, () => load(f.from, f.to));
      } },
        h('label', {}, 'من', h('input', { name: 'from', type: 'date', value: t, required: true })),
        h('label', {}, 'إلى', h('input', { name: 'to', type: 'date', value: t, required: true })),
        h('button', { type: 'submit' }, 'عرض')),
      out);
  }

  // ---------- Import ----------
  async function renderImport() {
    const out = h('div');
    const ta = h('textarea', { name: 'csv', rows: 10, dir: 'ltr', placeholder: 'full_name,phone,gender,plan_name,start_date,end_date,remaining_sessions,opening_balance' });
    const file = h('input', { type: 'file', accept: '.csv,text/csv', onchange: async (ev) => { const f = ev.target.files[0]; if (f) ta.value = await f.text(); } });
    async function run(dryRun, button) {
      await busy(button, async () => {
        const r = await api('POST', '/imports/members', { branchId: state.branchId, dryRun, csv: ta.value });
        out.replaceChildren(h('div', { class: 'card stack' },
          h('p', {}, r.ok ? (dryRun ? `جاهز: ${r.summary.rows} صف، منها ${r.summary.withSubscription} باشتراك، أرصدة افتتاحية ${r.summary.openingBalanceTotal}` : `تم استيراد ${r.imported} عضو`) : `${r.errors.length} خطأ — لم يُحفظ شيء`),
          r.errors.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'الصف'), h('th', {}, 'الحقل'), h('th', {}, 'المشكلة'))), h('tbody', {}, r.errors.map((e) => h('tr', {}, h('td', {}, e.row), h('td', {}, e.field), h('td', {}, e.message))))) : null));
      });
    }
    return h('div', { class: 'card stack' },
      h('h2', {}, `استيراد أعضاء إلى ${branch().name}`),
      h('p', { class: 'muted' }, 'ملف CSV بترميز UTF-8. الأعمدة المطلوبة: full_name و phone. يُفحص كل صف أولاً، ولا يُحفظ شيء إذا وُجد خطأ.'),
      file, ta,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: (ev) => run(true, ev.target) }, 'فحص تجريبي'), h('button', { type: 'button', onclick: (ev) => run(false, ev.target) }, 'استيراد')),
      out);
  }

  // F-53: one row per branch; an empty price means the branch sells at the plan price
  // (only possible when the branch uses the plan's currency).
  function planBranchPrices(p) {
    const rows = state.branches.map((b) => {
      const own = p.branchPrices.find((x) => x.branchId === b.id);
      const input = h('input', { name: 'price', value: own ? own.price : '', inputmode: 'decimal', dir: 'ltr', placeholder: b.currency === p.currency ? p.price : 'لا يباع' });
      const save = h('button', { type: 'button', onclick: (ev) => busy(ev.target, async () => {
        if (input.value.trim()) {
          await api('PUT', `/plans/${p.id}/branch-prices/${b.id}`, { price: input.value.trim() });
          toast(`سعر ${p.name} في ${b.name}: ${input.value.trim()} ${b.currency}`);
        } else if (own) {
          await api('DELETE', `/plans/${p.id}/branch-prices/${b.id}`);
          toast(b.currency === p.currency ? `${b.name} يبيع بسعر الخطة` : `${p.name} لم تعد تُباع في ${b.name}`);
        }
        go('admin');
      }) }, 'حفظ');
      return h('tr', {}, h('td', {}, b.name), h('td', {}, b.currency), h('td', {}, input), h('td', {}, save));
    });
    return h('div', { class: 'stack' },
      h('p', { class: 'muted' }, `سعر الخطة ${p.price} ${p.currency}. اترك السعر فارغاً ليبيع الفرع بسعر الخطة؛ فرع بعملة أخرى يحتاج سعراً بعملته ليبيعها.`),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'الفرع'), h('th', {}, 'العملة'), h('th', {}, 'السعر في الفرع'), h('th', {}, ''))), h('tbody', {}, rows)));
  }

  // ---------- Rooms, zones and resources (F-54) ----------
  const RESOURCE_TYPES = { STUDIO: 'استوديو', COURT: 'ملعب', POOL: 'مسبح', ROOM: 'غرفة', ZONE: 'منطقة', EQUIPMENT: 'معدّة' };

  async function renderBranchResources(b, container) {
    const list = await api('GET', `/branches/${b.id}/resources?includeInactive=true`);
    const err = h('p', { class: 'error', role: 'alert' });
    const reload = () => renderBranchResources(b, container);
    const fail = (e) => { err.textContent = String(e.message).startsWith('409') ? 'يوجد مورد بهذا الاسم في الفرع' : e.message; };
    const fields = (r) => [
      h('label', {}, 'الاسم', h('input', { name: 'name', value: r ? r.name : '', required: true, minLength: 2, maxLength: 80 })),
      h('label', {}, 'النوع', h('select', { name: 'type' }, Object.entries(RESOURCE_TYPES).map(([k, v]) => h('option', { value: k, selected: r ? r.type === k : false }, v)))),
      h('label', {}, 'السعة (غير مطلوبة للمعدّات)', h('input', { name: 'capacity', type: 'number', min: 1, max: 500, value: r && r.capacity !== null ? r.capacity : '' })),
      h('label', {}, 'ملاحظات', h('input', { name: 'notes', value: r && r.notes ? r.notes : '', maxLength: 500 })),
    ];
    const body = (f) => ({ name: f.name, type: f.type, capacity: f.capacity ? Number(f.capacity) : null, notes: f.notes ? f.notes : null });
    const rows = list.map((r) => {
      const editRow = h('tr', { hidden: true }, h('td', { colSpan: 5 }, h('form', { class: 'row', onsubmit: (ev) => {
        ev.preventDefault();
        err.textContent = '';
        busy(ev.submitter, async () => {
          try { await api('PATCH', `/branches/${b.id}/resources/${r.id}`, body(formData(ev.target))); } catch (e) { fail(e); return; }
          toast('حُفظ المورد');
          await reload();
        });
      } }, ...fields(r), h('button', { type: 'submit' }, 'حفظ'))));
      const toggleActive = h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, async () => {
        await api('POST', `/branches/${b.id}/resources/${r.id}/${r.isActive ? 'deactivate' : 'reactivate'}`);
        toast(r.isActive ? 'أُوقف المورد' : 'أُعيد تفعيل المورد');
        await reload();
      }) }, r.isActive ? 'إيقاف' : 'تفعيل');
      return [h('tr', {},
        h('td', {}, r.name), h('td', {}, RESOURCE_TYPES[r.type]), h('td', { class: 'num' }, r.capacity === null ? '—' : r.capacity),
        h('td', {}, r.isActive ? 'مفعّل' : 'موقوف'),
        h('td', {}, h('button', { type: 'button', class: 'ghost', onclick: () => { editRow.hidden = !editRow.hidden; } }, 'تعديل'), ' ', toggleActive)), editRow];
    }).flat();
    const addForm = h('form', { class: 'row', onsubmit: (ev) => {
      ev.preventDefault();
      err.textContent = '';
      busy(ev.submitter, async () => {
        try { await api('POST', `/branches/${b.id}/resources`, body(formData(ev.target))); } catch (e) { fail(e); return; }
        toast('أُضيف المورد');
        await reload();
      });
    } }, ...fields(null), h('button', { type: 'submit' }, 'إضافة مورد'));
    container.replaceChildren(h('div', { class: 'stack' },
      h('h3', {}, `موارد ${b.name}`),
      list.length
        ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'الاسم'), h('th', {}, 'النوع'), h('th', {}, 'السعة'), h('th', {}, 'الحالة'), h('th', {}, ''))), h('tbody', {}, rows))
        : h('p', { class: 'muted' }, 'لا توجد موارد مسجلة لهذا الفرع بعد.'),
      addForm, err));
  }

  // ---------- Branch hours and closures (F-52) ----------
  const WEEKDAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  // Each day is one text field: periods like "06:00-14:00, 16:00-23:00". Empty = closed that day.
  // If every day is empty the branch is open at all times.
  async function renderBranchSchedule(b, container) {
    const s = await api('GET', `/branches/${b.id}/schedule`);
    const err = h('p', { class: 'error', role: 'alert' });
    const dayText = (d) => s.weeklyHours.filter((x) => x.weekday === d).map((x) => `${x.opens}-${x.closes}`).join(', ');
    const hoursForm = h('form', { class: 'stack', onsubmit: (ev) => {
      ev.preventDefault();
      err.textContent = '';
      const f = formData(ev.target);
      const intervals = [];
      for (let d = 0; d < 7; d += 1) {
        for (const part of String(f[`day${d}`] || '').split(',').map((x) => x.trim()).filter(Boolean)) {
          const m = /^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/.exec(part);
          if (!m) { err.textContent = `${WEEKDAY_NAMES[d]}: اكتب الفترة بصيغة 06:00-14:00`; return; }
          intervals.push({ weekday: d, opens: m[1], closes: m[2] });
        }
      }
      busy(ev.submitter, async () => {
        try {
          await api('PUT', `/branches/${b.id}/hours`, { intervals });
        } catch (e) { err.textContent = e.message; return; }
        toast(intervals.length ? 'حُفظت مواعيد الفرع' : 'الفرع مفتوح دائماً');
        await renderBranchSchedule(b, container);
      });
    } },
      h('p', { class: 'muted' }, `التوقيت المحلي (${s.timezone}). اترك اليوم فارغاً إذا كان الفرع مغلقاً فيه، واترك كل الأيام فارغة ليبقى مفتوحاً دائماً. الفترة التي تتجاوز منتصف الليل تُكتب فترتين (مثل 22:00-24:00 ثم 00:00-02:00 في اليوم التالي).`),
      ...WEEKDAY_NAMES.map((name, d) => h('label', {}, name, h('input', { name: `day${d}`, value: dayText(d), dir: 'ltr', placeholder: '06:00-23:00' }))),
      err,
      h('button', { type: 'submit' }, 'حفظ المواعيد'));

    const closureRows = s.closures.map((c) => h('tr', {},
      h('td', { class: 'num' }, c.startsOn), h('td', { class: 'num' }, c.endsOn), h('td', {}, c.reason),
      h('td', {}, h('button', { type: 'button', class: 'ghost', onclick: (ev) => {
        if (!window.confirm(`حذف الإغلاق «${c.reason}»؟`)) return;
        busy(ev.target, async () => {
          await api('DELETE', `/branches/${b.id}/closures/${c.id}`);
          toast('حُذف الإغلاق');
          await renderBranchSchedule(b, container);
        });
      } }, 'حذف'))));
    const closureForm = h('form', { class: 'row', onsubmit: (ev) => {
      ev.preventDefault();
      const f = formData(ev.target);
      busy(ev.submitter, async () => {
        await api('POST', `/branches/${b.id}/closures`, { startsOn: f.startsOn, endsOn: f.endsOn, reason: f.reason });
        toast('أُضيف الإغلاق؛ لن يُسمح بالدخول في هذه الأيام');
        await renderBranchSchedule(b, container);
      });
    } },
      h('label', {}, 'من', h('input', { name: 'startsOn', type: 'date', required: true })),
      h('label', {}, 'إلى', h('input', { name: 'endsOn', type: 'date', required: true })),
      h('label', {}, 'السبب', h('input', { name: 'reason', required: true, maxLength: 200, placeholder: 'عطلة رسمية' })),
      h('button', { type: 'submit' }, 'إضافة إغلاق'));

    container.replaceChildren(h('div', { class: 'stack' },
      h('h3', {}, `مواعيد ${b.name} — `, s.openNow ? 'مفتوح الآن' : 'مغلق الآن'),
      hoursForm,
      h('h3', {}, 'أيام الإغلاق القادمة'),
      s.closures.length
        ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'من'), h('th', {}, 'إلى'), h('th', {}, 'السبب'), h('th', {}, ''))), h('tbody', {}, closureRows))
        : h('p', { class: 'muted' }, 'لا توجد أيام إغلاق قادمة.'),
      closureForm));
  }

  // ---------- Admin ----------
  async function renderAdmin() {
    const parts = [];
    if (can('branch.manage')) {
      const branches = await api('GET', '/branches?includeInactive=true');
      const branchRows = branches.flatMap((b) => {
        const editor = h('tr', { hidden: true }, h('td', { colSpan: 6 },
          h('form', { class: 'row', onsubmit: (ev) => {
            ev.preventDefault();
            const f = formData(ev.target);
            if (f.isActive === 'false' && b.isActive && !window.confirm(`هل تريد تعطيل الفرع ${b.name}؟`)) return;
            const body = {
              name: f.name,
              ...(f.address !== undefined ? { address: f.address } : {}),
              ...(f.phone !== undefined ? { phone: f.phone } : {}),
              isActive: f.isActive === 'true',
            };
            busy(ev.submitter, async () => {
              await api('PATCH', `/branches/${b.id}`, body);
              toast('تم تحديث بيانات الفرع');
              await start();
              go('admin');
            });
          } },
            h('label', {}, 'اسم الفرع', h('input', { name: 'name', value: b.name, required: true, minLength: 2, maxLength: 100 })),
            h('label', {}, 'العنوان', h('input', { name: 'address', value: b.address || '', maxLength: 300 })),
            h('label', {}, 'الهاتف', h('input', { name: 'phone', value: b.phone || '', maxLength: 30, dir: 'ltr' })),
            h('label', {}, 'الحالة', h('select', { name: 'isActive' },
              h('option', { value: 'true', selected: b.isActive }, 'مفعّل'),
              h('option', { value: 'false', selected: !b.isActive }, 'معطّل'))),
            h('button', { type: 'submit' }, 'حفظ'),
            h('button', { type: 'button', class: 'ghost', onclick: () => { editor.hidden = true; } }, 'إلغاء'))));
        const toggle = h('button', { type: 'button', class: 'ghost', onclick: () => { editor.hidden = !editor.hidden; } }, 'تعديل');
        const scheduleCell = h('td', { colSpan: 6 });
        const scheduleRow = h('tr', { hidden: true }, scheduleCell);
        const resourcesCell = h('td', { colSpan: 6 });
        const resourcesRow = h('tr', { hidden: true }, resourcesCell);
        const resourcesBtn = h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, async () => {
          resourcesRow.hidden = !resourcesRow.hidden;
          if (!resourcesRow.hidden) await renderBranchResources(b, resourcesCell);
        }) }, 'الموارد');
        const scheduleBtn = h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, async () => {
          scheduleRow.hidden = !scheduleRow.hidden;
          if (!scheduleRow.hidden) await renderBranchSchedule(b, scheduleCell);
        }) }, 'المواعيد');
        const row = h('tr', {},
          h('td', { class: 'num' }, b.code),
          h('td', {}, b.name),
          h('td', {}, b.currency),
          h('td', {}, b.timezone),
          h('td', {}, b.isActive ? 'مفعّل' : 'معطّل'),
          h('td', {}, toggle, ' ', scheduleBtn, ' ', resourcesBtn));
        return [row, editor, scheduleRow, resourcesRow];
      });
      parts.push(h('div', { class: 'card stack' }, h('h2', {}, 'الفروع'),
        h('table', {}, h('tbody', {}, branchRows)),
        h('form', { class: 'row', onsubmit: (ev) => {
          ev.preventDefault();
          const f = formData(ev.target);
          busy(ev.submitter, async () => { await api('POST', '/branches', { ...f, code: f.code.toUpperCase() }); toast('أُضيف الفرع'); await start(); go('admin'); });
        } }, h('label', {}, 'الرمز', h('input', { name: 'code', required: true, pattern: '[A-Za-z0-9]{2,10}' })), h('label', {}, 'الاسم', h('input', { name: 'name', required: true })),
          h('label', {}, 'العملة', h('input', { name: 'currency', value: 'SDG', pattern: '[A-Z]{3}' })), h('button', { type: 'submit' }, 'إضافة فرع'))));
    }
    if (can('plan.manage')) {
      const plans = await api('GET', '/plans?includeInactive=true');
      const accessText = { HOME_BRANCH: 'الفرع الأساسي', SELECTED_BRANCHES: 'فروع محددة', ALL_BRANCHES: 'كل الفروع' };
      parts.push(h('div', { class: 'card stack' }, h('h2', {}, 'خطط الاشتراك'),
        h('table', {}, h('tbody', {}, plans.flatMap((p) => {
          // F-53: organization-wide plans can have their own price at each branch, in that branch's currency.
          const pricesRow = h('tr', { hidden: true }, h('td', { colSpan: 6 }, p.branchId ? null : planBranchPrices(p)));
          return [h('tr', {}, h('td', {}, p.name), h('td', {}, `${p.durationDays} يوم`), h('td', {}, p.sessions ? `${p.sessions} جلسة` : 'غير محدود'), h('td', {}, money(p.price), ` ${p.currency}`), h('td', {}, accessText[p.access]),
            h('td', {},
              h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, async () => { await api('PATCH', `/plans/${p.id}`, { isActive: !p.isActive }); go('admin'); }) }, p.isActive ? 'إيقاف' : 'تفعيل'),
              p.branchId ? null : h('button', { type: 'button', class: 'ghost', onclick: () => { pricesRow.hidden = !pricesRow.hidden; } }, 'أسعار الفروع'))),
            pricesRow];
        }))),
        h('form', { class: 'stack', onsubmit: (ev) => {
          ev.preventDefault();
          const f = formData(ev.target);
          const body = { name: f.name, durationDays: Number(f.durationDays), price: f.price, access: f.access, ...(f.branchId ? { branchId: f.branchId } : {}) };
          if (f.sessions) body.sessions = Number(f.sessions);
          if (f.access === 'SELECTED_BRANCHES') body.allowedBranchIds = [...ev.target.querySelectorAll('input[name=allowed]:checked')].map((i) => i.value);
          busy(ev.submitter, async () => { await api('POST', '/plans', body); toast('أُضيفت الخطة'); go('admin'); });
        } },
          h('div', { class: 'row' },
            h('label', {}, 'الاسم', h('input', { name: 'name', required: true })),
            h('label', {}, 'المدة بالأيام', h('input', { name: 'durationDays', type: 'number', min: 1, value: 30, required: true })),
            h('label', {}, 'عدد الجلسات (اختياري)', h('input', { name: 'sessions', type: 'number', min: 1 })),
            h('label', {}, 'السعر', h('input', { name: 'price', required: true, inputmode: 'decimal' })),
            h('label', {}, 'الفرع (اتركه عاماً لكل الفروع)', h('select', { name: 'branchId' }, h('option', { value: '' }, 'عام'), state.branches.map((b) => h('option', { value: b.id }, b.name)))),
            h('label', {}, 'الوصول', h('select', { name: 'access' }, Object.entries(accessText).map(([k, v]) => h('option', { value: k }, v))))),
          h('fieldset', {}, h('legend', {}, 'الفروع (لخيار فروع محددة)'), state.branches.map((b) => h('label', { class: 'row' }, h('input', { type: 'checkbox', name: 'allowed', value: b.id }), b.name))),
          h('button', { type: 'submit' }, 'إضافة خطة'))));
    }
    if (can('staff.manage')) {
      const staff = await api('GET', '/staff');
      const roles = state.me.roles.includes('OWNER') ? ['RECEPTIONIST', 'TRAINER', 'KIOSK', 'BRANCH_MANAGER', 'ACCOUNTANT'] : ['RECEPTIONIST', 'TRAINER', 'KIOSK'];
      parts.push(h('div', { class: 'card stack' }, h('h2', {}, 'الموظفون'),
        h('table', {}, h('tbody', {}, staff.map((u) => h('tr', {},
          h('td', {}, u.fullName || '—'), h('td', { class: 'num' }, phoneText(u.phone)),
          h('td', {}, u.staffAssignments.map((a) => `${a.role} (${a.branch ? a.branch.code : 'كل الفروع'})`).join('، ')),
          h('td', {}, u.status === 'ACTIVE' ? 'نشط' : 'معطّل'),
          h('td', {},
            h('button', { type: 'button', class: 'ghost', onclick: () => staffEditor(u, roles) }, 'تعديل'),
            u.id === state.me.id ? null : h('button', { type: 'button', class: 'ghost', onclick: (ev) => busy(ev.target, async () => {
              await api('POST', `/staff/${u.id}/${u.status === 'ACTIVE' ? 'disable' : 'enable'}`); go('admin');
            }) }, u.status === 'ACTIVE' ? 'تعطيل' : 'تفعيل')))))),
        staffForm(roles)));
    }
    return h('div', { class: 'stack' }, parts);
  }

  // Branch choices for a staff assignment. "All branches" is offered to the owner only, last, and is
  // preselected only when the assignment already has it.
  function branchOptionsFor(selectedId) {
    const isOwner = state.me.roles.includes('OWNER');
    return [
      ...state.branches.map((b) => h('option', { value: b.id, selected: b.id === selectedId }, `${b.code} — ${b.name}`)),
      ...(isOwner ? [h('option', { value: 'ALL', selected: selectedId === 'ALL' }, 'كل الفروع')] : []),
    ];
  }

  // Edit one staff member: profile, multiple role/branch assignments, and a temporary password.
  // The server decides who may edit whom; a refusal shows as an error here.
  function staffEditor(u, roles) {
    const view = $('#view');
    const self = u.id === state.me.id;
    const back = h('button', { type: 'button', class: 'ghost', onclick: () => go('admin') }, 'رجوع');
    const section = (title, form, note) => h('div', { class: 'card stack' }, h('h2', {}, title), note ? h('p', { class: 'muted' }, note) : null, form);

    const profile = h('form', { class: 'row', onsubmit: (ev) => {
      ev.preventDefault();
      const f = formData(ev.target);
      busy(ev.submitter, async () => {
        await api('PATCH', `/staff/${u.id}`, { fullName: f.fullName, phone: f.phone, email: f.email ? f.email : null });
        toast('حُفظت البيانات'); go('admin');
      });
    } },
      h('label', {}, 'الاسم', h('input', { name: 'fullName', required: true, value: u.fullName || '' })),
      h('label', {}, 'الهاتف (بالصيغة الدولية)', h('input', { name: 'phone', required: true, value: u.phone, placeholder: '+249…', dir: 'ltr' })),
      h('label', {}, 'البريد (اختياري)', h('input', { name: 'email', type: 'email', value: u.email || '' })),
      h('button', { type: 'submit' }, 'حفظ البيانات'));

    let roleSection = null;
    const hasOwnerAssignment = u.staffAssignments.some((assignment) => assignment.role === 'OWNER');
    if (!self && !hasOwnerAssignment) {
      let assignments = u.staffAssignments.map((assignment) => ({
        role: assignment.role,
        branchId: assignment.branchId ?? 'ALL',
      }));
      if (assignments.length === 0 && roles.length && state.branches.length) {
        assignments = [{ role: roles[0], branchId: state.branchId || state.branches[0].id }];
      }
      const rows = h('div', { class: 'stack' });
      const error = h('p', { class: 'error', role: 'alert' });
      function readAssignmentRows() {
        return [...rows.querySelectorAll('[data-assignment-row]')].map((row) => ({
          role: row.querySelector('[name=role]').value,
          branchId: row.querySelector('[name=branchId]').value,
        }));
      }
      function renderAssignmentRows() {
        rows.replaceChildren(...assignments.map((assignment, index) => h('div', { class: 'row', 'data-assignment-row': 'true' },
          h('label', {}, `الدور ${index + 1}`, h('select', { name: 'role', required: true },
            [...new Set([...roles, assignment.role])].filter(Boolean).map((role) => h('option', { value: role, selected: role === assignment.role }, role)))),
          h('label', {}, 'الفرع', h('select', { name: 'branchId', required: true }, branchOptionsFor(assignment.branchId))),
          h('button', { type: 'button', class: 'ghost', disabled: assignments.length === 1, onclick: () => {
            assignments = readAssignmentRows().filter((_, rowIndex) => rowIndex !== index);
            renderAssignmentRows();
          } }, 'حذف'))));
      }
      const assignmentForm = h('form', { class: 'stack', onsubmit: (ev) => {
        ev.preventDefault();
        error.textContent = '';
        const nextAssignments = [...ev.target.querySelectorAll('[data-assignment-row]')].map((row) => ({
          role: row.querySelector('[name=role]').value,
          branchId: row.querySelector('[name=branchId]').value === 'ALL' ? null : row.querySelector('[name=branchId]').value,
        }));
        if (!nextAssignments.length) { error.textContent = 'يجب إضافة تعيين واحد على الأقل'; return; }
        const keys = nextAssignments.map((assignment) => `${assignment.role}:${assignment.branchId || 'ALL'}`);
        if (new Set(keys).size !== keys.length) { error.textContent = 'لا يمكن تكرار الدور نفسه في الفرع نفسه'; return; }
        if (!confirm('سيتم استبدال جميع أدوار وفروع هذا الموظف بالتعيينات المحددة. هل تريد المتابعة؟')) return;
        busy(ev.submitter, async () => {
          await api('PUT', `/staff/${u.id}/assignments`, { assignments: nextAssignments });
          toast('حُفظت تعيينات الفروع والأدوار');
          go('admin');
        });
      } }, rows,
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'ghost', onclick: () => {
          const defaultBranch = state.branchId || state.branches[0]?.id || (state.me.roles.includes('OWNER') ? 'ALL' : '');
          assignments = readAssignmentRows();
          assignments.push({ role: roles[0] || '', branchId: defaultBranch });
          renderAssignmentRows();
        } }, 'إضافة دور وفرع'),
        h('button', { type: 'submit' }, 'حفظ جميع التعيينات')),
      error);
      renderAssignmentRows();
      roleSection = section('الأدوار والفروع', assignmentForm, 'يمكن إسناد أكثر من دور وفرع للموظف. ستتحقق الخوادم من صلاحية كل تعيين ونطاقه قبل الحفظ.');
    }
    let passwordSection = null;
    if (!self) {
      const pwForm = h('form', { class: 'row', onsubmit: (ev) => {
        ev.preventDefault();
        const f = formData(ev.target);
        busy(ev.submitter, async () => {
          await api('POST', `/staff/${u.id}/password`, { password: f.password });
          ev.target.reset();
          toast('عُيّنت كلمة المرور المؤقتة، وأُنهيت جلسات الموظف');
        });
      } },
        h('label', {}, 'كلمة مرور مؤقتة (12 حرفاً على الأقل)', h('input', { name: 'password', type: 'password', minlength: 12, required: true, autocomplete: 'new-password' })),
        h('button', { type: 'submit' }, 'تعيين كلمة المرور'));
      passwordSection = section('إعادة تعيين كلمة المرور', pwForm, 'أبلغ الموظف بالكلمة المؤقتة، وليغيّرها من زر «كلمة المرور» بعد الدخول.');
    }

    view.replaceChildren(h('div', { class: 'stack' },
      h('div', { class: 'row' }, h('h2', {}, 'تعديل: ', u.fullName || phoneText(u.phone)), back),
      section('البيانات', profile, self ? 'لتغيير كلمة مرورك استخدم زر «كلمة المرور» في الأعلى.' : null),
      roleSection, passwordSection));
  }

  // The branch is an explicit choice. "All branches" is offered to the owner only, and never preselected.
  function staffForm(roles) {
    const branchOptions = branchOptionsFor(state.branchId);
    if (state.branches.length === 0) {
      return h('p', { class: 'muted' }, 'أضف فرعاً أولاً، ثم أضف الموظفين وحدّد فرع كل موظف.');
    }
    return h('form', { class: 'row', onsubmit: (ev) => {
          ev.preventDefault();
          const f = formData(ev.target);
          const branchId = f.branchId === 'ALL' ? null : f.branchId;
          busy(ev.submitter, async () => {
            await api('POST', '/staff', { fullName: f.fullName, phone: f.phone, password: f.password, ...(f.email ? { email: f.email } : {}), assignments: [{ role: f.role, branchId }] });
            toast('أُضيف الموظف'); go('admin');
          });
        } },
          h('label', {}, 'الاسم', h('input', { name: 'fullName', required: true })),
          h('label', {}, 'الهاتف', h('input', { name: 'phone', required: true, placeholder: '+249…' })),
          h('label', {}, 'البريد (اختياري)', h('input', { name: 'email', type: 'email' })),
          h('label', {}, 'كلمة مرور مؤقتة (12 حرفاً على الأقل)', h('input', { name: 'password', type: 'password', minlength: 12, required: true, autocomplete: 'new-password' })),
          h('label', {}, 'الدور', h('select', { name: 'role' }, roles.map((r) => h('option', { value: r }, r)))),
          h('label', {}, 'الفرع', h('select', { name: 'branchId', required: true }, branchOptions)),
          h('button', { type: 'submit' }, 'إضافة موظف'));
  }

  // ---------- Boot ----------
  (async () => {
    if (await refresh()) {
      try { await start(); return; } catch { /* fall through to login */ }
    }
    showLogin();
  })();
})();
