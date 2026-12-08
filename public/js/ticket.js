/* Ticket / confirmation page (free registration) */
(function () {
  'use strict';
  const { api, toast, copy } = window.LB;
  const $ = (id) => document.getElementById(id);

  const parts = location.pathname.split('/').filter(Boolean);
  const token = parts[1] || '';
  const isNew = new URLSearchParams(location.search).has('new');
  let data = null;

  function render() {
    const p = data.participant;
    $('t-ref').textContent = p.reference;
    $('t-name').textContent = p.first_name + ' ' + p.last_name;
    $('t-group').textContent = p.group_name;
    $('t-email').textContent = p.email;

    const st = $('t-status');
    if (p.checked_in) { st.className = 'status status-confirmed'; st.textContent = 'Checked in'; }
    else { st.className = 'status status-confirmed'; st.textContent = 'Registered'; }

    if (data.qr) $('t-qr').src = data.qr;
    if (isNew) $('new-banner').classList.remove('util-hidden');
  }

  function wireActions() {
    $('copy-ref').addEventListener('click', (e) => copy(data.participant.reference, e.target));
    $('print-btn').addEventListener('click', () => window.print());
    $('qr-download').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = data.qr || `/api/qr/${token}.png`;
      a.download = `light-bearers-${data.participant.reference}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    });
  }

  async function init() {
    if (!token) { $('loading').classList.add('util-hidden'); $('notfound').classList.remove('util-hidden'); return; }
    const { ok, data: res } = await api(`/api/ticket/${token}`);
    $('loading').classList.add('util-hidden');
    if (!ok) { $('notfound').classList.remove('util-hidden'); return; }
    data = res;
    $('content').classList.remove('util-hidden');
    render();
    wireActions();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
