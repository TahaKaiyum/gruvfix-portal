import { authService } from './services/authService.js';
import { dataApi } from './services/dataApi.js';

/**
 * @file state.js
 * @description Global state management, data stores, utility helpers, and modal/toast handlers.
 * @project GruvfixPortal
 */


// Helper to decode condition from DB integer to status string
function decodeCondition(dbVal) {
    if (dbVal === null || dbVal === undefined) return 'Good';
    const val = parseInt(dbVal);
    if (isNaN(val)) return 'Good';
    if (val >= 80) return 'Good';
    if (val >= 30) return 'OK';
    return 'Broken';
}

// Helper to encode status string to DB integer condition
function encodeCondition(strVal) {
    if (strVal === 'OK') return 50;
    if (strVal === 'Broken') return 0;
    return 100; // 'Good'
}

// Helper to decode status and broken reason from requirements (to bypass db constraints)
function decodeStatusFromRequirements(dbRequirements, dbStatus) {
    if (!dbRequirements) {
        return {
            requirements: '',
            status: dbStatus === 'Requested' ? 'Approved' : dbStatus,
            brokenReason: null
        };
    }
    
    let status = dbStatus === 'Requested' ? 'Approved' : dbStatus;
    let requirements = dbRequirements;
    let brokenReason = null;
    
    const statusMatch = requirements.match(/\n__status:\s*([^\n]+)$/);
    if (statusMatch) {
        status = statusMatch[1].trim();
        requirements = requirements.replace(/\n__status:\s*[^\n]+$/, '');
    }
    
    const reasonMatch = requirements.match(/\n__broken_reason:\s*([\s\S]+)$/);
    if (reasonMatch) {
        brokenReason = reasonMatch[1].trim();
        requirements = requirements.replace(/\n__broken_reason:\s*[\s\S]+$/, '');
    }
    
    return { requirements, status, brokenReason };
}

// ==========================================
// 2. DATE GENERATION HELPERS
// ==========================================
function getTodayDateString() {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

// Formats a work-entry duration in minutes as e.g. "1h 30m", "45m", "2h".
function formatDuration(minutes) {
    const total = Number(minutes);
    if (!total || total < 0) return '—';
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h && m) return `${h}h ${m}m`;
    return h ? `${h}h` : `${m}m`;
}

function getRelativeDateString(offsetDays) {
    const d = new Date();
    d.setDate(d.getDate() - offsetDays);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

// ==========================================
// 4. CASCADING UPDATES LOGIC
// ==========================================
function cascadeCustomerUpdate(oldName, newName) {
    if (oldName === newName) return;
    
    parts.forEach(p => {
        if (p.customer === oldName) p.customer = newName;
    });
    historicalEntries.forEach(e => {
        if (e.customer === oldName) e.customer = newName;
    });
    todayEntries.forEach(e => {
        if (e.customer === oldName) e.customer = newName;
    });
}

function cascadePartUpdate(customer, oldPartNo, newPartNo, newComponent) {
    historicalEntries.forEach(e => {
        if (e.customer === customer && e.part === oldPartNo) {
            e.part = newPartNo;
            if (newComponent) e.component = newComponent;
        }
    });
    todayEntries.forEach(e => {
        if (e.customer === customer && e.part === oldPartNo) {
            e.part = newPartNo;
            if (newComponent) e.component = newComponent;
        }
    });
}

function cascadeEmployeeUpdate(oldEmpId, newEmpId) {
    if (oldEmpId === newEmpId) return;
    
    historicalEntries.forEach(e => {
        if (e.employee === oldEmpId) e.employee = newEmpId;
    });
    todayEntries.forEach(e => {
        if (e.employee === oldEmpId) e.employee = newEmpId;
    });
}

// ==========================================
// 5. TOAST NOTIFICATIONS
// ==========================================
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let iconSvg = '';
    if (type === 'success') {
        iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="20 6 9 17 4 12"/>
        </svg>`;
    } else if (type === 'error') {
        iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/>
            <line x1="12" y1="8" x2="12" y2="12"/>
            <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>`;
    } else {
        iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/>
            <line x1="12" y1="16" x2="12" y2="12"/>
            <line x1="12" y1="8" x2="12.01" y2="8"/>
        </svg>`;
    }
    
    toast.innerHTML = `
        ${iconSvg}
        <span>${message}</span>
    `;
    
    container.appendChild(toast);
    
    // Slide out after 3.5 seconds
    setTimeout(() => {
        toast.style.transform = 'translateX(120%)';
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 3500);
}

// ==========================================
// 6. MODAL WINDOW UTILITIES
// ==========================================
function openModal(id) {
    const modal = document.getElementById(id);
    if (modal) {
        modal.classList.add('active');
        modal.style.display = 'flex';
        modal.offsetHeight; // repaint
        modal.style.opacity = '1';
    }
}

function closeModal(id) {
    const modal = document.getElementById(id);
    if (modal) {
        modal.style.opacity = '0';
        setTimeout(() => {
            modal.classList.remove('active');
            modal.style.display = 'none';
        }, 200);
    }
    if (id === 'modal-customer') {
        activeRowIdForCustomerDropdown = null;
    } else if (id === 'modal-part') {
        activeRowIdForPartDropdown = null;
    }
}

function openLogDetailsModal(id) {
    const entry = historicalEntries.find(e => e.id === id);
    if (!entry) return;
    
    document.getElementById('detail-date').textContent = entry.date;
    document.getElementById('detail-hour').textContent = formatDuration(entry.timeMinutes);
    document.getElementById('detail-shift').textContent = entry.shift;
    document.getElementById('detail-employee').textContent = entry.employee || 'EMP001';
    document.getElementById('detail-customer').textContent = entry.customer;
    document.getElementById('detail-part').textContent = entry.part;
    document.getElementById('detail-component').textContent = entry.component;
    document.getElementById('detail-process').textContent = entry.process;
    document.getElementById('detail-qty').textContent = entry.qty;
    document.getElementById('detail-machine').textContent = entry.machine;
    
    const statusVal = document.getElementById('detail-status');
    if (statusVal) {
        statusVal.innerHTML = `<span class="status-badge ${entry.status}">${entry.status.replace('-', ' ')}</span>`;
    }
    
    const fileVal = document.getElementById('detail-file');
    if (fileVal) {
        if (entry.file && entry.file !== '—') {
            fileVal.innerHTML = `
                <a href="#" onclick="event.preventDefault(); alert('Downloading ${entry.file}');" style="color: var(--primary-accent); font-weight: 600; text-decoration: underline;">
                    ${entry.file}
                </a>
            `;
        } else {
            fileVal.textContent = '—';
        }
    }
    
    openModal('modal-log-details');
}

// ==========================================
// 7. SERVER DATA SYNC & CRUD OPERATIONS
// ==========================================
// Every read and write goes through the portal's own /api (analysis #80, Phase 2). The server checks the
// login and role; the browser never talks to the database. Rows keep the database's column names, so
// the mapping below is the same one the Supabase version used.
function toggleLoadingSkeletons(show) {
    const panels = ['admin-dashboard', 'employee-dashboard'];
    panels.forEach(pid => {
        const panel = document.getElementById(pid);
        if (!panel) return;
        if (show) {
            panel.classList.add('loading-shimmer-state');
        } else {
            panel.classList.remove('loading-shimmer-state');
        }
    });
}

async function syncFromServer() {
    toggleLoadingSkeletons(true);
    try {
        // 1. Users (never includes passwords - spec FR-04)
        await loadUsers();

        // 2. Everything else in one request. Not logged in, the server sends only what the home page shows.
        const db = await dataApi('GET', '/api/state');

        window.customers = db.customers
            .filter(c => c.name !== '__SYSTEM_SETTINGS' && c.name !== '__MACHINES')
            .map(c => ({
                name: c.name,
                code: c.code,
                notes: c.notes,
                contact: c.contact,
                gst: c.gst,
                createdBy: c.created_by,
                updatedBy: c.updated_by
            }));

        window.machines = db.machines.map(m => ({
            id: m.id,
            name: m.name,
            condition: m.condition,
            yearsOfUse: m.years_of_use
        }));

        window.announcements = db.announcements.map(a => ({
            id: a.id,
            text: a.text,
            date: a.date,
            type: a.type
        }));

        window.todaySchedule = db.schedules.map(s => ({
            time: s.time,
            text: s.text
        }));

        parts = db.parts.map(p => ({
            partNo: p.part_no,
            component: p.component,
            customer: p.customer,
            material: p.material,
            thickness: p.thickness,
            process: p.process,
            drawingPath: p.drawing_path,
            drawingFileName: p.drawing_file_name,
            createdBy: p.created_by,
            updatedBy: p.updated_by
        }));

        tools = db.tools.map(t => ({
            name: t.name,
            dia: t.dia,
            fluteLen: t.flute_len,
            toolLen: t.tool_len,
            toolDia: t.tool_dia,
            qty: t.qty,
            condition: decodeCondition(t.condition)
        }));

        toolRequests = db.toolRequests.map(r => {
            const { requirements, status, brokenReason } = decodeStatusFromRequirements(r.requirements, r.status);
            return {
                id: r.id,
                employeeId: r.employee_id,
                employeeName: r.employee_name,
                customer: r.customer,
                toolName: r.tool_name,
                requirements: requirements,
                status: status,
                conditionOnClose: r.condition_on_close != null ? decodeCondition(r.condition_on_close) : null,
                brokenReason: brokenReason || null
            };
        });

        historicalEntries = db.logs.map(l => ({
            id: l.id,
            date: l.date,
            hour: l.hour,
            // Entries saved before per-row time existed are treated as 60 min
            timeMinutes: l.time_minutes != null ? l.time_minutes : 60,
            customer: l.customer,
            part: l.part,
            component: l.component,
            process: l.process,
            qty: l.qty,
            machine: l.machine,
            status: l.status,
            file: l.file,
            locked: l.locked,
            employee: l.employee,
            shift: l.shift,
            jobId: l.job_id || null
        }));
        // #95: open CPI jobs for the Job ID picker on New Entry
        window.cpiJobs = Array.isArray(db.cpiJobs) ? db.cpiJobs : [];
        if (typeof window.refreshJobPickers === 'function') window.refreshJobPickers();

        console.log("State synced from server successfully!");
        toggleLoadingSkeletons(false);
        if (typeof window.updateHomepageMetrics === 'function') {
            window.updateHomepageMetrics();
        }
    } catch (err) {
        console.error("Error syncing from server:", err);
        showToast("Database sync error. Using offline state.", "error");
        toggleLoadingSkeletons(false);
    }
}

// Loads the users this login may see from /api/users (no passwords). Before login that is only the active
// employees' ID and name, which the home page uses for its operator count and live feed.
async function loadUsers() {
    try {
        users = await authService.listUsers();
    } catch (err) {
        console.error('Could not load users:', err.message);
        users = [];
    }
}

// Saves a user through the server, which hashes any new password (spec FR-02/FR-04). An empty password
// when editing keeps the current one.
async function dbSaveUser(userObj) {
    await authService.saveUser({
        empid: userObj.empid,
        name: userObj.name,
        email: userObj.email,
        password: userObj.password || undefined,
        role: userObj.role,
        active: userObj.active
    });
}

async function dbDeleteUser(empid) {
    await authService.deleteUser(empid);
}

const byKey = (path, key) => `${path}?key=${encodeURIComponent(key)}`;

async function dbSaveCustomer(custObj) {
    await dataApi('POST', '/api/customers', {
        name: custObj.name,
        code: custObj.code,
        notes: custObj.notes,
        contact: custObj.contact,
        gst: custObj.gst,
        created_by: custObj.createdBy,
        updated_by: custObj.updatedBy
    });
}

async function dbDeleteCustomer(name) {
    await dataApi('DELETE', byKey('/api/customers', name));
}

async function dbSavePart(partObj) {
    await dataApi('POST', '/api/parts', {
        part_no: partObj.partNo,
        component: partObj.component,
        customer: partObj.customer,
        material: partObj.material,
        thickness: partObj.thickness,
        process: partObj.process,
        drawing_path: partObj.drawingPath,
        drawing_file_name: partObj.drawingFileName,
        created_by: partObj.createdBy,
        updated_by: partObj.updatedBy
    });
}

async function dbDeletePart(partNo) {
    await dataApi('DELETE', byKey('/api/parts', partNo));
}

// Uploads a part drawing (PDF/DXF) to the private drawings bucket: the server hands out a short-lived
// upload link and the file goes straight there. Returns { path, fileName }, or throws on failure.
async function uploadPartDrawing(file, partNo) {
    const { path, uploadUrl } = await dataApi('POST', '/api/drawings', {
        partNo,
        fileName: file.name,
        contentType: file.type || 'application/octet-stream'
    });
    const res = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file
    });
    if (!res.ok) throw new Error(`Drawing upload failed (${res.status})`);
    return { path, fileName: file.name };
}

// A link that opens the drawing for a logged-in user: the server checks the session, then redirects to a
// link to the file that works for 5 minutes.
function getPartDrawingUrl(path) {
    if (!path) return null;
    return `/api/drawings?path=${encodeURIComponent(path)}`;
}

async function dbSaveToolRequest(reqObj) {
    // Map the rich JS status to an allowed DB status
    let dbStatus = 'Requested';
    if (reqObj.status === 'Pending Close') {
        dbStatus = 'Pending Close';
    } else if (reqObj.status === 'Closed' || reqObj.status === 'Rejected') {
        dbStatus = 'Closed';
    }

    // Encode the rich JS status and broken reason inside requirements field
    const cleanRequirements = (reqObj.requirements || '')
        .replace(/\n__status:[\s\S]*$/, '')
        .replace(/\n__broken_reason:[\s\S]*$/, '');

    let dbRequirements = cleanRequirements;
    if (reqObj.brokenReason) {
        dbRequirements += `\n__broken_reason: ${reqObj.brokenReason}`;
    }
    dbRequirements += `\n__status: ${reqObj.status}`;

    await dataApi('POST', '/api/tool-requests', {
        id: reqObj.id,
        employee_id: reqObj.employeeId,
        employee_name: reqObj.employeeName,
        customer: reqObj.customer,
        tool_name: reqObj.toolName,
        requirements: dbRequirements,
        status: dbStatus,
        condition_on_close: reqObj.conditionOnClose != null ? encodeCondition(reqObj.conditionOnClose) : null
    });
}

async function dbSaveLog(logObj) {
    // #95: returns { cpi } when the entry was logged against a job (null otherwise)
    return dataApi('POST', '/api/logs', {
        id: logObj.id,
        date: logObj.date,
        hour: logObj.hour || null,
        time_minutes: logObj.timeMinutes,
        customer: logObj.customer,
        part: logObj.part,
        component: logObj.component,
        process: logObj.process,
        qty: logObj.qty,
        machine: logObj.machine,
        status: logObj.status,
        file: logObj.file,
        locked: logObj.locked,
        employee: logObj.employee,
        shift: logObj.shift,
        // Only sent when known, so saving an older entry without it keeps its job link.
        ...(logObj.jobId !== undefined ? { job_id: logObj.jobId || null } : {})
    });
}

async function dbDeleteLog(id) {
    await dataApi('DELETE', `/api/logs?id=${encodeURIComponent(id)}`);
}

async function dbDeleteAllTodayLogs(employeeId, dateStr) {
    await dataApi('DELETE', `/api/logs?employee=${encodeURIComponent(employeeId)}&date=${encodeURIComponent(dateStr)}`);
}

async function dbSaveTool(toolObj) {
    await dataApi('POST', '/api/tools', {
        name: toolObj.name,
        dia: toolObj.dia,
        flute_len: toolObj.fluteLen,
        tool_len: toolObj.toolLen,
        tool_dia: toolObj.toolDia,
        qty: toolObj.qty,
        condition: encodeCondition(toolObj.condition)
    });
}

async function dbDeleteTool(name) {
    await dataApi('DELETE', byKey('/api/tools', name));
}

// Replaces the home page's announcements and today's schedule in one transaction.
async function dbSaveSystemSettings(schedule, annList) {
    await dataApi('PUT', '/api/settings', {
        schedule: (schedule || []).map(s => ({ time: s.time, text: s.text })),
        announcements: (annList || []).map(a => ({ id: a.id, text: a.text, date: a.date, type: a.type }))
    });
}

// Replaces the machine list in one transaction.
async function dbSaveMachines(machinesList) {
    await dataApi('PUT', '/api/machines', machinesList.map(m => ({
        id: m.id,
        name: m.name,
        condition: m.condition,
        years_of_use: m.yearsOfUse
    })));
}

export {
    getTodayDateString, formatDuration, getRelativeDateString, cascadeCustomerUpdate, cascadePartUpdate, cascadeEmployeeUpdate,
    showToast, openModal, closeModal, openLogDetailsModal, syncFromServer,
    loadUsers, dbSaveUser, dbDeleteUser, dbSaveCustomer, dbDeleteCustomer, dbSavePart, dbDeletePart,
    dbSaveToolRequest, dbSaveLog, dbDeleteLog, dbDeleteAllTodayLogs, dbSaveTool, dbDeleteTool, dbSaveSystemSettings,
    dbSaveMachines, uploadPartDrawing, getPartDrawingUrl
};

// Bind all state functions to window
window.getTodayDateString = getTodayDateString;
window.formatDuration = formatDuration;
window.getRelativeDateString = getRelativeDateString;
window.cascadeCustomerUpdate = cascadeCustomerUpdate;
window.cascadePartUpdate = cascadePartUpdate;
window.cascadeEmployeeUpdate = cascadeEmployeeUpdate;
window.showToast = showToast;
window.openModal = openModal;
window.closeModal = closeModal;
window.openLogDetailsModal = openLogDetailsModal;
window.syncFromServer = syncFromServer;
window.loadUsers = loadUsers;
window.dbSaveUser = dbSaveUser;
window.dbDeleteUser = dbDeleteUser;
window.dbSaveCustomer = dbSaveCustomer;
window.dbDeleteCustomer = dbDeleteCustomer;
window.dbSavePart = dbSavePart;
window.dbDeletePart = dbDeletePart;
window.uploadPartDrawing = uploadPartDrawing;
window.getPartDrawingUrl = getPartDrawingUrl;
window.dbSaveToolRequest = dbSaveToolRequest;
window.dbSaveLog = dbSaveLog;
window.dbDeleteLog = dbDeleteLog;
window.dbDeleteAllTodayLogs = dbDeleteAllTodayLogs;
window.dbSaveTool = dbSaveTool;
window.dbDeleteTool = dbDeleteTool;
window.dbSaveSystemSettings = dbSaveSystemSettings;
window.dbSaveMachines = dbSaveMachines;
