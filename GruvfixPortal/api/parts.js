// /api/parts (analysis #80, Phase 2): POST saves one part, DELETE ?key=<part_no> removes one.
// Administrators only.
import { adminTable } from './_lib/adminTable.js';

export default adminTable({
  table: 'parts',
  key: 'part_no',
  columns: ['part_no', 'component', 'customer', 'material', 'thickness', 'process',
    'drawing_path', 'drawing_file_name', 'created_by', 'updated_by'],
});
