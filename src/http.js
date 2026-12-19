// The web server: a small JSON API plus the files in /public.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NotFound } from './store.js';
import { importInbox } from './inbox.js';
import { buildWorkbook } from './xlsx.js';
import { labelProjects, projectFor } from './projects.js';
import { groupOf, planResume, renderResume } from './resume.js';

const PAGES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/sheets.js': ['sheets.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/resume.css': ['resume.css', 'text/css; charset=utf-8'],
  '/resume-fill.js': ['resume-fill.js', 'text/javascript; charset=utf-8'],
  '/icon': ['icon.svg', 'image/svg+xml'],
};
// Optional look: my own picture and icon, kept in the private data folder.
const THEME = {
  '/background': ['background.jpg', 'image/jpeg'],
  '/icon': ['icon.png', 'image/png'],
};
const PUBLIC = new URL('../public/', import.meta.url);
const MAX_BODY = 100_000;

class BadRequest extends Error {}

async function readJson(request) {
  // Requiring JSON stops other websites from posting to the dashboard with a plain form.
  if (!/^application\/json\b/.test(request.headers['content-type'] ?? '')) throw new BadRequest('Send JSON');
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > MAX_BODY) throw new BadRequest('That is too much text');
  }
  try { return JSON.parse(body); } catch { throw new BadRequest('That JSON could not be read'); }
}

export function createApp({ store, inbox, demo = false, openWorkbook, projects = () => [], theme, resumeProfile = () => null, makeResume, aiResume }) {
  const themed = name => (theme && existsSync(join(theme, name)) ? join(theme, name) : null);
  // Each job also gets its resume group (Cybersecurity / IT, Software engineer intern, or Machine learning / data science intern).
  const withProjects = leads => labelProjects(leads, projects()).map(l => ({ ...l, resume_group: groupOf(l) }));
  const server = createServer(async (request, response) => {
    const send = (code, data) => {
      response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(data));
    };
    response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    try {
      // Only answer to this PC's own address, so a website can't reach the data by pointing its name here.
      const port = server.address().port;
      if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host)) return send(403, { error: 'Wrong address' });
      const { pathname } = new URL(request.url, 'http://localhost');
      const route = `${request.method} ${pathname}`;
      const id = Number(pathname.match(/^\/api\/leads\/(\d+)$/)?.[1]);

      if (route === 'GET /api/leads') {
        const imported = importInbox(store, inbox);
        return send(200, { leads: withProjects(store.list()), imported, demo });
      }
      if (route === 'POST /api/leads') {
        const { id: leadId, added } = store.add(await readJson(request));
        return send(added ? 201 : 200, { lead: withProjects([store.get(leadId)])[0], added });
      }
      if (route === 'POST /api/excel') {
        await readJson(request);
        return send(200, { file: await openWorkbook(buildWorkbook(withProjects(store.list()))) });
      }
      const [, fileId, fileKind] = pathname.match(/^\/api\/leads\/(\d+)\/(resume|docx)$/) ?? [];
      if (request.method === 'POST' && fileId) {
        await readJson(request);
        const lead = withProjects([store.get(Number(fileId))])[0];
        if (!resumeProfile()) throw new BadRequest('No resume profile yet. Copy sample/resume-profile.json to data/resume/profile.json and fill it in.');
        if (!makeResume) throw new BadRequest('Making resume files is not set up here');
        return send(200, await makeResume(lead, fileKind === 'docx' ? 'docx' : 'pdf'));
      }
      if (request.method === 'PATCH' && id) return send(200, { lead: withProjects([store.update(id, await readJson(request))])[0] });
      const resumeId = Number(pathname.match(/^\/resume\/(\d+)$/)?.[1]);
      if (request.method === 'GET' && resumeId) {
        const lead = store.get(resumeId);
        const profile = resumeProfile();
        const project = projectFor(lead, projects())?.folder;
        let plan, used = profile, aiError = '';
        if (profile && aiResume) {
          try { ({ plan, profile: used } = await aiResume(lead, project)); } catch (error) { aiError = error.message; }
        }
        if (profile && !plan) {
          plan = planResume(profile, lead, { project });
          if (aiError) plan.warnings.unshift(`Claude was not used (${aiError}). This version was built without AI.`);
        }
        const html = profile
          ? renderResume(used, lead, plan)
          : '<!DOCTYPE html><meta charset="utf-8"><title>Resume</title><p>No resume profile yet. Copy sample/resume-profile.json to data/resume/profile.json and fill it in.</p>';
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return response.end(html);
      }
      if (route === 'GET /theme.css') {
        const content = themed('background.jpg') ? await readFile(new URL('theme.css', PUBLIC)) : '';
        response.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' });
        return response.end(content);
      }
      const picture = request.method === 'GET' && THEME[pathname] && themed(THEME[pathname][0]);
      if (picture || (request.method === 'GET' && PAGES[pathname])) {
        const type = picture ? THEME[pathname][1] : PAGES[pathname][1];
        const content = await readFile(picture || new URL(PAGES[pathname][0], PUBLIC));
        response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
        return response.end(content);
      }
      return send(404, { error: 'Not found' });
    } catch (error) {
      send(error instanceof NotFound ? 404 : 400, { error: error.message });
    }
  });
  return server;
}
