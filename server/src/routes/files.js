import { Router } from 'express';
import { ROLES } from '../models/constants.js';
import { Document } from '../models/Document.js';
import { HttpError } from '../utils/httpError.js';

const r = Router();

r.get('/:id', async (req, res) => {
  const doc = await Document.findById(req.params.id).select('+data');
  if (!doc) throw new HttpError(404, 'File not found');
  if (req.user.role !== ROLES.ADMIN && String(doc.owner) !== String(req.user._id)) throw new HttpError(403, 'You do not have access to this file');
  res.set({ 'Content-Type': doc.mime, 'Content-Length': doc.data.length, 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `inline; filename="${doc.kind}-${doc._id}${doc.mime === 'application/pdf' ? '.pdf' : doc.mime === 'image/png' ? '.png' : '.jpg'}"` });
  res.send(doc.data);
});

export default r;
