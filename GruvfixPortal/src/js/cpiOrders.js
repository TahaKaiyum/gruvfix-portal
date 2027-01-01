/**
 * @file cpiOrders.js
 * @description CPI Orders page (spec FR-05, issue #76). Lists the open CPI order lines assigned to Gruvfix,
 * live from CPI through /api/cpi-orders. Admins can move a line forward to one of the statuses CPI offers
 * for it; employees see the status only. No CPI data is kept in the portal's database, and CPI sends no
 * prices or values.
 * @project GruvfixPortal
 */

// One state object per view: the admin and operator dashboards each have their own copy of the page.
const views = {
    admin: { root: 'admin-view-cpi-orders', canMove: true, lines: [], loaded: false, loading: false, error: '' },
    employee: { root: 'view-cpi-orders', canMove: false, lines: [], loaded: false, loading: false, error: '' },
};

const STATUS_BADGE = {
    'Yet to Plan': 'cpi-st-plan',
    'In House Stock': 'cpi-st-stock',
    'Under Production': 'cpi-st-prod',
    'Ready for Dispatch': 'cpi-st-ready',
    'Pickup Request Raised': 'cpi-st-pickup',
};

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

function isOverdue(iso) {
    if (!iso) return false;
    const due = new Date(iso);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return due < today;
}

function el(view, suffix) {
    return document.getElementById(`${views[view].root}-${suffix}`);
}

// Builds the page skeleton once per view: header with filters, and the table.
function ensureSkeleton(view) {
    const root = document.getElementById(views[view].root);
    if (!root || root.dataset.ready) return root;
    const id = views[view].root;
    root.innerHTML = `
        <div class="view-header-row">
            <div class="title-block">
                <span class="subtitle-logging">CPI OPSFLOW</span>
                <h3>CPI Orders</h3>
                <p class="description-text">${views[view].canMove
                    ? 'Open CPI orders assigned to Gruvfix, live from CPI. Moving a status updates CPI straight away.'
                    : 'Open CPI orders assigned to Gruvfix, live from CPI.'}</p>
            </div>
            <div class="header-action-row-horizontal">
                <select id="${id}-status" class="table-search-input cpi-filter" aria-label="Filter by status">
                    <option value="all">All statuses</option>
                </select>
                <input type="text" id="${id}-search" class="table-search-input" placeholder="Search PO, part or customer..." aria-label="Search CPI orders">
                <button type="button" id="${id}-refresh" class="btn-reset cpi-refresh">Refresh</button>
            </div>
        </div>
        <div class="cpi-summary" id="${id}-summary"></div>
        <div class="card table-card">
            <table class="data-table cpi-orders-table">
                <thead>
                    <tr>
                        <th>PO / Sl No</th>
                        <th>Customer</th>
                        <th>Part No</th>
                        <th>Description</th>
                        <th style="text-align: right;">Qty</th>
                        <th>Due Date</th>
                        <th>Urgent</th>
                        <th>Status</th>
                        ${views[view].canMove ? '<th style="text-align: right;">Move to</th>' : ''}
                    </tr>
                </thead>
                <tbody id="${id}-tbody"></tbody>
            </table>
        </div>`;
    root.dataset.ready = '1';
    el(view, 'status').addEventListener('change', () => renderCpiOrders(view));
    el(view, 'search').addEventListener('input', () => renderCpiOrders(view));
    el(view, 'refresh').addEventListener('click', () => loadCpiOrders(view));
    el(view, 'tbody').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-move]');
        if (btn) moveCpiLine(view, btn.dataset.move);
    });
    return root;
}

function fillStatusFilter(view) {
    const select = el(view, 'status');
    if (!select) return;
    const current = select.value;
    const statuses = [...new Set(views[view].lines.map((l) => l.status))];
    select.innerHTML = '<option value="all">All statuses</option>' +
        statuses.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    select.value = statuses.includes(current) ? current : 'all';
}

function renderCpiOrders(view) {
    const v = views[view];
    if (!ensureSkeleton(view)) return;
    const tbody = el(view, 'tbody');
    const cols = v.canMove ? 9 : 8;
    const summary = el(view, 'summary');

    if (v.loading && !v.loaded) {
        tbody.innerHTML = `<tr><td colspan="${cols}" class="empty-table-state">Loading orders from CPI...</td></tr>`;
        summary.textContent = '';
        return;
    }
    if (v.error) {
        tbody.innerHTML = `<tr><td colspan="${cols}" class="empty-table-state cpi-error">${esc(v.error)}</td></tr>`;
        summary.textContent = '';
        return;
    }

    const status = el(view, 'status').value;
    const q = el(view, 'search').value.trim().toLowerCase();
    const rows = v.lines.filter((l) => (status === 'all' || l.status === status) &&
        (!q || [l.poNumber, l.poSlNo, l.printPartNo, l.internalCode, l.customer, l.description]
            .some((f) => String(f || '').toLowerCase().includes(q))));

    const totalQty = rows.reduce((s, l) => s + (Number(l.qty) || 0), 0);
    summary.textContent = `${rows.length} of ${v.lines.length} lines • ${totalQty} qty${v.loading ? ' • refreshing...' : ''}`;

    if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${cols}" class="empty-table-state">${v.lines.length ? 'No orders match the filters.' : 'No open CPI orders for Gruvfix.'}</td></tr>`;
        return;
    }

    tbody.innerHTML = rows.map((l) => {
        const overdue = isOverdue(l.dueDate);
        const next = Array.isArray(l.nextStatuses) ? l.nextStatuses : [];
        const moveCell = !v.canMove ? '' : `<td style="text-align: right; white-space: nowrap;">${next.length
            ? `<select class="cpi-move-select" id="cpi-move-${esc(l.lineId)}" aria-label="New status for ${esc(l.poNumber)}">
                   ${next.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}
               </select>
               <button type="button" class="btn-save cpi-move-btn" data-move="${esc(l.lineId)}">Move</button>`
            : '<span class="cpi-muted">In CPI</span>'}</td>`;
        return `<tr data-line="${esc(l.lineId)}">
            <td><strong>${esc(l.poNumber)}</strong><div class="cpi-muted">${esc(l.poSlNo)}${l.splitId ? ' • split' : ''}</div></td>
            <td>${esc(l.customer)}</td>
            <td>${esc(l.printPartNo)}<div class="cpi-muted">${esc(l.internalCode)}</div></td>
            <td class="cpi-desc">${esc(l.description)}</td>
            <td style="text-align: right;">${esc(l.qty)}${l.orderQty && l.orderQty !== l.qty ? `<div class="cpi-muted">of ${esc(l.orderQty)}</div>` : ''}</td>
            <td class="${overdue ? 'cpi-overdue' : ''}">${esc(formatDate(l.dueDate)) || '<span class="cpi-muted">—</span>'}</td>
            <td>${l.urgent ? '<span class="status-badge rework">Urgent</span>' : ''}</td>
            <td><span class="status-badge ${STATUS_BADGE[l.status] || 'cpi-st-other'}">${esc(l.status)}</span></td>
            ${moveCell}
        </tr>`;
    }).join('');
}

async function loadCpiOrders(view) {
    const v = views[view];
    if (v.loading) return;
    v.loading = true;
    renderCpiOrders(view);
    try {
        const data = await window.dataApi('GET', '/api/cpi-orders');
        v.lines = data.lines || [];
        v.error = '';
        v.loaded = true;
        fillStatusFilter(view);
    } catch (err) {
        v.error = err.status === 401 ? 'Your session has ended. Please log in again.' : (err.message || 'Could not load CPI orders.');
    } finally {
        v.loading = false;
        renderCpiOrders(view);
    }
}

async function moveCpiLine(view, lineId) {
    const v = views[view];
    const line = v.lines.find((l) => l.lineId === lineId);
    const select = document.getElementById(`cpi-move-${lineId}`);
    if (!line || !select) return;
    const newStatus = select.value;
    if (!window.confirm(`Move PO ${line.poNumber} / ${line.poSlNo} (${line.printPartNo}, qty ${line.qty}) from "${line.status}" to "${newStatus}"?\n\nThis updates CPI straight away.`)) return;

    const btn = el(view, 'tbody').querySelector(`button[data-move="${CSS.escape(lineId)}"]`);
    if (btn) { btn.disabled = true; btn.textContent = 'Moving...'; }
    try {
        const data = await window.dataApi('POST', '/api/cpi-orders/status', { lineId, newStatus, expectedStatus: line.status });
        if (data.line) Object.assign(line, data.line); else line.status = newStatus;
        window.showToast(`PO ${line.poNumber} moved to ${line.status}.`);
        fillStatusFilter(view);
        renderCpiOrders(view);
    } catch (err) {
        window.showToast(err.message || 'Could not update CPI.', 'error');
        // The list may be out of date (409) or the line gone: reload it so the page matches CPI again.
        await loadCpiOrders(view);
    }
}

// Called by the tab switchers when the page opens.
function openCpiOrders(view) {
    ensureSkeleton(view);
    loadCpiOrders(view);
}

export { openCpiOrders, loadCpiOrders, renderCpiOrders };
window.openCpiOrders = openCpiOrders;
