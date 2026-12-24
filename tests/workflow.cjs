const fs = require('fs'),
  vm = require('vm'),
  assert = require('node:assert/strict');
const js =
  require('node:module')
    .stripTypeScriptTypes(fs.readFileSync('lib/workspace.ts', 'utf8'))
    .replace('export function workspace', 'function workspace') +
  '\nObject.assign(exports,workspace(env,getChatGPTUser,chatGPTSignInPath,chatGPTSignOutPath))';
let user = null,
  record = { id: 'r1', ratings: [5, 5, 5, 1, 5, 5, 4], status: 'Verified', history: [] },
  version = 1;
const context = {
  exports: {},
  Response,
  URL,
  crypto: require('crypto').webcrypto,
  env: {
    ADMIN_EMAIL: 'admin@example.com',
    DB: {
      prepare(sql) {
        let args;
        return {
          bind(...a) {
            args = a;
            return this;
          },
          first: async () =>
            sql.includes('officers') ? null : { data: JSON.stringify(record), version },
          run: async () => {
            if (sql.startsWith('UPDATE')) {
              record = JSON.parse(args[0]);
              version++;
            }
            return { meta: { changes: 1 } };
          },
          all: async () => ({ results: [] }),
        };
      },
    },
  },
  getChatGPTUser: async () => user,
  chatGPTSignInPath: () => '/signin',
  chatGPTSignOutPath: () => '/signout',
};
vm.createContext(context);
vm.runInContext(js, context);
async function post(b) {
  return context.exports.POST(
    new Request('https://test.local/api/workspace', {
      method: 'POST',
      headers: { origin: 'https://test.local', 'content-type': 'application/json' },
      body: JSON.stringify(b),
    }),
  );
}
(async () => {
  assert.equal((await post({ action: 'assign' })).status, 401);
  user = { email: 'user@example.com', userId: 'u' };
  assert.equal((await post({ action: 'assign' })).status, 403);
  user = { email: 'admin@example.com', userId: 'a' };
  assert.equal((await post({ action: 'assign', id: 'r1', version: 99, note: 'inspect' })).status, 409);
  assert.equal(
    (
      await post({
        action: 'assign',
        id: 'r1',
        version: 1,
        note: 'patch pavement',
        assignee: 'Team A',
        due: '2026-10-20',
      })
    ).status,
    200,
  );
  assert.equal(record.status, 'Repair assigned');
  assert.equal(record.history[0].after, 4.35);
  assert.equal(
    (
      await post({
        action: 'reassess',
        id: 'r1',
        version: 2,
        note: 'field inspection',
        ratings: [2, 2, 2, 1, 2, 2, 1],
        complete: true,
      })
    ).status,
    200,
  );
  assert.equal(record.status, 'Repaired');
  assert.equal(record.history[1].before, 4.35);
  assert.equal(record.history[1].after, 1.8);
  assert.equal(
    (
      await post({
        action: 'reassess',
        id: 'r1',
        version: 3,
        note: 'invalid',
        ratings: [0, 0, 0, 0, 0, 0, 0],
      })
    ).status,
    400,
  );
  console.log(
    'PASS: unauthenticated and non-official denial, stale-update conflict, assignment, reassessment, score history and invalid ratings',
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
