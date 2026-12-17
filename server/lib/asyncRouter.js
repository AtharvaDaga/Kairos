import { Router } from 'express';

// Express 4 does not forward errors thrown inside async handlers. This router
// does, so every route can simply `await` and let errors reach the error handler.
export function AsyncRouter() {
  const r = Router();
  for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
    const orig = r[m].bind(r);
    r[m] = (path, ...handlers) =>
      orig(path, ...handlers.map((h) => (req, res, next) => Promise.resolve(h(req, res, next)).catch(next)));
  }
  return r;
}
