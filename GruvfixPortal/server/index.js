// Node server for AWS Amplify Gen 3 (analysis #80). Amplify's Node.js adapter sends requests under /api
// here and serves everything else from dist/. Each handler in api/ takes (req, res), so Express only
// parses the JSON body and routes them. Since Phase 2 every table read and write goes through here.
import express from 'express';
import login from '../api/login.js';
import logout from '../api/logout.js';
import me from '../api/me.js';
import users from '../api/users.js';
import state from '../api/state.js';
import customers from '../api/customers.js';
import parts from '../api/parts.js';
import tools from '../api/tools.js';
import logs from '../api/logs.js';
import toolRequests from '../api/tool-requests.js';
import machines from '../api/machines.js';
import settings from '../api/settings.js';
import drawings from '../api/drawings.js';
import cpiOrders from '../api/cpi-orders.js';
import cpiJobs from '../api/cpi-jobs.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Each handler checks req.method itself and answers 405, so route every method.
const routes = {
  login, logout, me, users, state, customers, parts, tools, logs,
  'tool-requests': toolRequests, machines, settings, drawings,
  'cpi-orders': cpiOrders, 'cpi-orders/status': cpiOrders, 'cpi-jobs': cpiJobs,
};
for (const [name, fn] of Object.entries(routes)) app.all(`/api/${name}`, fn);

app.use('/api', (req, res) => res.status(404).set('Cache-Control', 'no-store').json({ error: 'Not found' }));

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
app.listen(port, host, () => console.log(`Gruvfix API listening on http://${host}:${port}`));
