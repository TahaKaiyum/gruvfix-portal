// /api/tools (analysis #80, Phase 2): POST saves one tool, DELETE ?key=<name> removes one.
// Administrators only (approving or closing a tool request also updates the tool, as an administrator).
import { adminTable } from './_lib/adminTable.js';

export default adminTable({
  table: 'tools',
  key: 'name',
  columns: ['name', 'dia', 'flute_len', 'tool_len', 'tool_dia', 'qty', 'condition'],
});
