// /api/customers (analysis #80, Phase 2): POST saves one customer, DELETE ?key=<name> removes one
// (and, through the foreign key, its parts). Administrators only.
import { adminTable } from './_lib/adminTable.js';

export default adminTable({
  table: 'customers',
  key: 'name',
  columns: ['name', 'code', 'notes', 'contact', 'gst', 'created_by', 'updated_by'],
});
