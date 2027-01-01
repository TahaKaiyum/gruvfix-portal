# Admin's Own Name Instead of "Administrator"

* **Status**: On `test` (Amplify TEST site)
* **Date**: January 1, 2027
* **GitHub Issue Reference**: [#90](https://github.com/TahaKaiyum/gruvfix-portal/issues/90)

---

## 1. Summary
Every admin is shown as a fixed "Administrator", in the sidebar, the header and the login and welcome
messages. The account's stored name is what CPI records for status moves made from the CPI Orders page.
On TEST that name is "admin", so CPI's History reads "Gruvfix portal – admin".

## 2. User Story
As the Gruvfix admin, I want the portal and CPI's History to show my name (Mustafa S Lokhandwala), so it is
clear who is signed in and who moved an order.

## 3. Changes
* `SidebarRenderer.displayName(user)`: for admins, the account's name. It falls back to "Administrator"
  when the name is blank or just "admin", so the live site looks the same until its account is renamed.
  Employees are unchanged: their name, or their ID.
* The sidebar, the header, the "Logged in successfully as ..." toast and the "Welcome back, ...!" toast
  all use it.
* **TEST data:** the admin account (`ADMIN`) is renamed to **Mustafa S Lokhandwala**. CPI moves from the portal
  then record "Gruvfix portal – Mustafa S Lokhandwala".
* **Live:** nothing changes until the release. Then rename the live admin account under Employees &
  Admins.

## 4. Acceptance Criteria
```gherkin
Scenario: Admin sees their own name
  Given the admin account is named "Mustafa S Lokhandwala"
  When the admin logs in
  Then the sidebar and header show "Mustafa S Lokhandwala"
  And the toasts say "Logged in successfully as Mustafa S Lokhandwala." and "Welcome back, Mustafa S Lokhandwala!"

Scenario: Admin account with the default name
  Given the admin account is named "admin"
  Then the portal shows "Administrator", as before

Scenario: CPI records the name
  When the admin moves a CPI order from the CPI Orders page
  Then CPI's History shows "Gruvfix portal – Mustafa S Lokhandwala"
```

## 5. Verification
- [x] TEST admin account renamed to Mustafa S Lokhandwala (2027-01-01)
- [x] Sidebar, header and both toasts show Mustafa S Lokhandwala on the Amplify TEST site, including after a reload
- [x] Employee display unchanged
- [x] Full click-through test passes (37/37), test data removed afterwards
- [ ] CPI History shows "Gruvfix portal – Mustafa S Lokhandwala" on the next portal move (the server sends the account name; not yet seen in CPI)
