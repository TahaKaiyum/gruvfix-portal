// /api/drawings (analysis #80, Phase 2): part drawings in the private S3 bucket that the Amplify
// "s3" integration connects (BUCKET_NAME, BUCKET_REGION). Nothing in the bucket is public.
//   POST (admin)      { partNo, fileName, contentType } -> { path, uploadUrl }: the browser PUTs the file
//                     straight to uploadUrl (valid 5 minutes), then saves path on the part.
//   GET  (logged in)  ?path=<path> -> redirect to a link to the file that works for 5 minutes.
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { requireAdmin, requireUser } from './_lib/session.js';
import { send, body, handler } from './_lib/http.js';

const LINK_SECONDS = 300;
let s3 = null;

function bucket() {
  const name = process.env.BUCKET_NAME;
  if (!name) throw Object.assign(new Error('Drawing storage is not configured.'), { status: 500 });
  if (!s3) s3 = new S3Client({ region: process.env.BUCKET_REGION || process.env.AWS_REGION });
  return name;
}

const safe = (s) => String(s).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);

export default handler(async (req, res) => {
  if (req.method === 'POST') {
    await requireAdmin(req);
    const { partNo, fileName, contentType } = body(req);
    if (!partNo || !fileName) return send(res, 400, { error: 'partNo and fileName are required.' });
    const Bucket = bucket();
    const path = `${safe(partNo)}/${Date.now()}-${safe(fileName)}`;
    const uploadUrl = await getSignedUrl(
      s3,
      new PutObjectCommand({ Bucket, Key: path, ContentType: contentType || 'application/octet-stream' }),
      { expiresIn: LINK_SECONDS },
    );
    return send(res, 200, { path, uploadUrl });
  }

  if (req.method === 'GET') {
    await requireUser(req);
    const { path } = req.query;
    if (typeof path !== 'string' || !path || path.includes('..')) return send(res, 400, { error: 'path is required.' });
    const Bucket = bucket();
    const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket, Key: path }), { expiresIn: LINK_SECONDS });
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(302, url);
  }

  return send(res, 405, { error: 'Method not allowed' });
});
