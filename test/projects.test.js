import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { labelProjects, projectFor, readPlan, readProgress, readProjects } from '../src/projects.js';

const PLAN = `# Today's Project: Desk Lab (extra words)

## Jobs This Proves You For

| Company | Role | Why |
|---|---|---|
| Northlake US (Fort Lauderdale) | Analyst, Help Desk | x |
| Reed, Park & Lowe, P.A. | Level 1 Technician (Onsite) | x |
| Maple Legal, Bayview Florida Westside | IT Support Specialist, Technical Analyst | x |

## Next
| Acme | Help Desk | this table is not about jobs |
work in X:\\projects\\desk-lab`;

test('reads the project name, its jobs and its folder from a plan', () => {
  const plan = readPlan(PLAN);
  assert.equal(plan.name, 'Desk Lab');
  assert.equal(plan.jobs.length, 3);
  assert.ok(plan.mentions('desk-lab'));
  assert.ok(!plan.mentions('desk'));
});

test('matches jobs even when the name is written a little differently', () => {
  const projects = [readPlan(PLAN)];
  const linked = (company, title) => Boolean(projectFor({ company, title }, projects));
  assert.ok(linked('Northlake US', 'Analyst, Help Desk'));
  assert.ok(linked('Reed, Park & Lowe, P.A.', 'Level 1 Technician - Onsite'));
  assert.ok(linked('Bayview Florida Westside Hospital', 'Technical Analyst'));
  assert.ok(!linked('Northlake US', 'Tax Analyst'));
  assert.ok(!linked('Acme', 'Help Desk'));
});

test('counts phases, not the small steps under them', () => {
  assert.deepEqual(readProgress('- [x] **Phase 1: A**\n  - [ ] Phase 1 detail\n- [ ] **Phase 2: B**'), { done: 1, total: 2, finished: false });
  assert.ok(readProgress('- [x] **Phase 1: A**').finished);
  assert.ok(!readProgress('nothing here').finished);
});

test('reads the sample folders, and copes with none being set', () => {
  const sample = name => fileURLToPath(new URL(`../sample/${name}`, import.meta.url));
  const projects = readProjects(sample('plans'), sample('projects'));
  assert.deepEqual(projects.map(p => [p.name, p.done, p.total]), [['Home Service Desk Lab', 2, 3]]);
  const [lead] = labelProjects([{ company: 'Palmetto Schools', title: 'IT Support Specialist' }], projects);
  assert.deepEqual([lead.project, lead.project_state, lead.project_progress], ['Home Service Desk Lab', 'building', '2 of 3 phases done']);
  assert.deepEqual(readProjects(undefined, undefined), []);
});
