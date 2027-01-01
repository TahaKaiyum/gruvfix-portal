/**
 * @file authController.js
 * @description Authentication controller coordinating UI actions, validation service calls, and layout rendering.
 */

import { SessionManager } from '../services/SessionManager.js';
import { authService } from '../services/authService.js';
import { SidebarRenderer } from '../components/SidebarRenderer.js';

/**
 * Handles switching roles on the login screen.
 * @param {string} role - 'admin' or 'employee'
 */
export function switchRole(role) {
    window.currentRole = role;
    
    const tabAdmin = document.getElementById('tab-admin');
    const tabEmployee = document.getElementById('tab-employee');
    const formInstruction = document.getElementById('form-instruction');
    const labelUsername = document.getElementById('label-username');
    const inputUsername = document.getElementById('login-username');

    if (role === 'admin') {
        if (tabAdmin) tabAdmin.classList.add('active');
        if (tabEmployee) tabEmployee.classList.remove('active');
        if (formInstruction) formInstruction.textContent = 'LOGIN WITH ADMIN EMAIL';
        if (labelUsername) labelUsername.textContent = 'EMAIL';
        
        // The user list is no longer sent to the browser before login, so nothing real is pre-filled.
        if (inputUsername) {
            inputUsername.placeholder = 'admin@gruvfix.com';
            inputUsername.value = '';
        }
    } else {
        if (tabAdmin) tabAdmin.classList.remove('active');
        if (tabEmployee) tabEmployee.classList.add('active');
        if (formInstruction) formInstruction.textContent = 'LOGIN WITH EMPLOYEE ID';
        if (labelUsername) labelUsername.textContent = 'EMPLOYEE ID';
        
        if (inputUsername) {
            inputUsername.placeholder = 'e.g., EMP001';
            inputUsername.value = '';
        }
    }
    
    const pwdInput = document.getElementById('login-password');
    if (pwdInput) pwdInput.value = '';
}

/**
 * Fills in mock credentials to ease local evaluation.
 */
export function fillCreds(username, password) {
    const isEmployee = username.startsWith('EMP') || !username.includes('@');
    switchRole(isEmployee ? 'employee' : 'admin');
    
    const inputUsername = document.getElementById('login-username');
    const inputPassword = document.getElementById('login-password');
    if (inputUsername) inputUsername.value = username;
    if (inputPassword) inputPassword.value = password;
    
    window.showToast('Credentials filled. Click "Sign in" to access.', 'info');
}

/**
 * Performs user validation and launches dashboard workspace.
 */
export async function handleLogin(e) {
    e.preventDefault();
    
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    const submitBtn = e.target && e.target.querySelector ? e.target.querySelector('button[type="submit"]') : null;
    
    // The server checks the password against its hash and sets the session cookie.
    let user;
    try {
        if (submitBtn) submitBtn.disabled = true;
        user = await authService.login(username, password, window.currentRole || 'admin');
    } catch (err) {
        window.showToast(err.message || 'Login failed. Please try again.', 'error');
        return;
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
    
    // Before login the server sends only what the home page shows, so load the full data (and the user
    // list) now for the dashboards.
    if (typeof window.syncFromServer === 'function') await window.syncFromServer();
    
    // Successful Login
    window.isLoggedIn = true;
    window.loggedInUser = user;
    SessionManager.saveSession(user);
    
    // Render profile details via reusable component
    SidebarRenderer.renderUserProfile(user);
    
    if (window.currentRole === 'admin') {
        window.location.hash = '#/admin/dashboard';
        window.showToast(`Logged in successfully as ${SidebarRenderer.displayName(user)}.`);
    } else {
        window.location.hash = '#/operator/new-entry';
        
        // Refresh local counters and history tables
        window.updateEmployeeStats();
        window.renderTodayEntriesTable();
        window.renderHistoryTable();
        
        window.showToast(`Logged in successfully as ${user.name || user.empid}.`);
        window.resetForm();
    }
}

/**
 * Resets user context and redirects to login view.
 */
export function logout() {
    // Once the server has ended the session, reload the data so the page keeps only what the home page
    // shows to anyone.
    authService.logout().then(() => {
        if (typeof window.syncFromServer === 'function') window.syncFromServer();
    });
    window.isLoggedIn = false;
    window.loggedInUser = null;
    SessionManager.clearSession();
    
    window.location.hash = '#/login';
    
    const pwdInput = document.getElementById('login-password');
    if (pwdInput) pwdInput.value = '';
    window.showToast('Logged out successfully.', 'info');
}

/**
 * Page transition utility carrying fade and slide animation.
 */
export function transitionPages(fromPageId, toPageId) {
    const fromPage = document.getElementById(fromPageId);
    const toPage = document.getElementById(toPageId);
    
    if (fromPage && toPage) {
        fromPage.style.opacity = '0';
        fromPage.style.transform = 'translateY(-10px)';
        
        setTimeout(() => {
            fromPage.classList.remove('active');
            toPage.classList.add('active');
            
            // Force layout repaint
            toPage.offsetHeight;
            
            toPage.style.opacity = '1';
            toPage.style.transform = 'translateY(0)';
        }, 250);
    }
}

// Attach functions to the global window object to preserve backward compatibility
window.switchRole = switchRole;
window.fillCreds = fillCreds;
window.handleLogin = handleLogin;
window.logout = logout;
window.transitionPages = transitionPages;

// Expose SessionManager methods globally for legacy script integration
window.saveSession = SessionManager.saveSession.bind(SessionManager);
window.getSession = SessionManager.getSession.bind(SessionManager);
window.clearSession = SessionManager.clearSession.bind(SessionManager);
window.saveLastTab = SessionManager.saveLastTab.bind(SessionManager);
window.getLastTab = SessionManager.getLastTab.bind(SessionManager);

