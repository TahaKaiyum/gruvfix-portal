// Node server for AWS Amplify Gen 3 (analysis #80, Phase 1). Amplify's Node.js adapter sends requests
// under /api here and serves everything else from dist/. The handlers in api/ are the same ones Vercel
// runs; they already take (req, res), so Express only needs to parse the JSON body and route them.
import express from 'express';
import login from '../api/login.js';
import logout from '../api/logout.js';
import me from '../api/me.js';
import users from '../api/users.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Each handler checks req.method itself and answers 405, as on Vercel, so route every method.
app.all('/api/login', login);
app.all('/api/logout', logout);
app.all('/api/me', me);
app.all('/api/users', users);

app.use('/api', (req, res) => res.status(404).set('Cache-Control', 'no-store').json({ error: 'Not found' }));

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
app.listen(port, host, () => console.log(`Gruvfix API listening on http://${host}:${port}`));
