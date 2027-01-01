# Bug Fix: Customer Dropdown and Today's Entries Refresh

* **Status**: Fixed on `test` (Amplify TEST site)
* **Date**: January 1, 2027
* **GitHub Issue Reference**: [#86](https://github.com/TahaKaiyum/gruvfix-portal/issues/86)

---

## 1. Summary
Two existing bugs in the employee console. Both are on live as well. The click-through test on the Amplify TEST site found them.

1. **The customer dropdown in a New entry row does not open.** `toggleCustomDropdown(type, rowId)` builds the element id as `${type}-dropdown-${rowId}`. For the customer it calls with `type = 'customer'`, so it looks for `customer-dropdown-N`, but the row's element is `cust-dropdown-N`. The lookup returns nothing and the function exits. Picking a part still fills in its customer, so entries could still be saved.
2. **"Today's entries" does not redraw after saving or after a reload.**
   * On load, `app.js` calls `populateDatalists()`, a no-op defined only inside `dropdown.js` (an ES module, not on `window`). The call throws a ReferenceError before `renderTodayEntriesTable()` and `renderHistoryTable()` run.
   * After saving, `employee.js` calls `addLiveTerminalLog()`, defined only inside `app.js`. The call throws before the list is rebuilt and redrawn.
   * The entries were saved either way. They appeared, with a working delete button, only after logging in again.

## 2. User Story
As an operator, I want to pick the customer from the dropdown and see my entry in "Today's entries" as soon as I save, so I know it was recorded.

## 3. Changes
* `dropdown.js`: `toggleCustomDropdown` maps `'customer'` to the element prefix `cust`. The id used to close the other dropdowns is fixed the same way.
* `app.js`: removes the call to the no-op `populateDatalists()`, and exposes `window.addLiveTerminalLog`.
* `dropdown.js`: removes the no-op `populateDatalists()`.
* `employee.js`: calls `window.addLiveTerminalLog?.(...)`, so a missing log panel can never stop the save flow.

## 4. Acceptance Criteria
```gherkin
Scenario: Customer dropdown opens
  Given an employee is on New entry
  When they click the Customer field in a part row
  Then the customer list opens with a search box
  And picking a customer sets the row's customer

Scenario: Today's entries refresh after saving
  Given an employee saves a new entry
  Then the entry appears in "Today's entries" without reloading

Scenario: Today's entries show after a reload
  Given an employee has saved an entry today
  When they reload the page
  Then the entry is listed in "Today's entries"
  And the console shows no ReferenceError
```

## 5. Verification
- [x] Customer dropdown opens and picking a customer works (click-through test on Amplify TEST)
- [x] A saved entry appears in "Today's entries" straight away
- [x] The entry is still listed after a reload
- [x] No page errors in the console
- [x] Full click-through test passes: 37/37 on Amplify TEST (deployment `6h3cpcmdnz`), test data removed afterwards
