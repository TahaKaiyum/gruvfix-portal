// GET /api/state (analysis #80, Phase 2): everything the portal's pages read, in the same row shape the
// browser used to get from Supabase, so state.js keeps its mapping code.
//   logged in (admin or employee): every row of every table, as before (users come from /api/users).
//   not logged in: only what the home page shows: announcements, the schedule, customer names (for the
//   count), the last two days' log quantities and machines (the browser keeps today's, by its own
//   clock), and each tool request's status. Before Phase 2 the public key could read every table.
import { query } from './_lib/db.js';
import { sessionUser } from './_lib/session.js';
import { send, handler } from './_lib/http.js';
import { JOB_COLUMNS, OPEN_JOB_SQL } from './_lib/cpiJobs.js';

const STATUS_LINE = /\n__status:\s*[^\n]+$/;

export default handler(async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const me = await sessionUser(req);

  if (!me) {
    const [customers, announcements, schedules, logs, toolRequests] = await Promise.all([
      query('select name from public.customers'),
      query('select id, text, date, type from public.announcements'),
      query('select id, time, text from public.schedules order by id'),
      query(`select date, qty, machine from public.logs
              where left(date, 10) >= to_char((now() at time zone 'Asia/Kolkata') - interval '1 day', 'YYYY-MM-DD')`),
      query('select status, requirements from public.tool_requests'),
    ]);
    return send(res, 200, {
      customers,
      machines: [],
      announcements,
      schedules,
      parts: [],
      tools: [],
      toolRequests: toolRequests.map((r) => ({
        status: r.status,
        requirements: (r.requirements || '').match(STATUS_LINE)?.[0] || '',
      })),
      logs,
    });
  }

  const [customers, machines, announcements, schedules, parts, tools, toolRequests, logs, cpiJobs] = await Promise.all([
    query('select * from public.customers'),
    query('select * from public.machines'),
    query('select * from public.announcements'),
    query('select * from public.schedules order by id'),
    query('select * from public.parts'),
    query('select * from public.tools'),
    query('select * from public.tool_requests'),
    query('select * from public.logs order by id desc'),
    // #95: open CPI jobs, for the Job ID picker on New Entry
    query(`select ${JOB_COLUMNS} from public.cpi_jobs where ${OPEN_JOB_SQL} order by job_no`),
  ]);
  return send(res, 200, { customers, machines, announcements, schedules, parts, tools, toolRequests, logs, cpiJobs });
});
