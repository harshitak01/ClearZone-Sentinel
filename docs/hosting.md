# Hosting and configuration

[Back to ClearZone Sentinel](../README.md)

For the standalone site use `npm run dev`. The instructions here cover the optional Vinext, Vite and Cloudflare Worker integration. A public source repository does not deploy the application.

## Choose a runtime

| Setting | Local Node | Hosted Worker |
| --- | --- | --- |
| Launch | `npm run dev` | `pnpm run dev:hosted` for development |
| Database | `.sites-runtime/reports.sqlite` | D1 binding `DB` |
| Administrator | Test identity `admin@local.test` | `ADMIN_EMAIL` supplied by the host |
| Sign-in | Local test roles | Trusted identity gateway |
| Storage lifecycle | `CLEARZONE_TEST=1` uses memory only | Local Wrangler state and deployed D1 are separate |

Do not forward the standalone development server through a public tunnel or reverse proxy. Its local account selector is a testing tool.

## Hosted profile

1. Use the pnpm version pinned in [package.json](../package.json) and a compatible Node.js installation. Stop the standalone server if it occupies port 5173.
2. Copy [hosting.example.json](../.openai/hosting.example.json) to `.openai/hosting.json` and replace the placeholder with your hosting project ID. Keep `d1` set to `DB`. Git ignores this per-deployment file.
3. From the project root, install dependencies and build the Worker.

   ```sh
   pnpm install --frozen-lockfile
   pnpm run build
   ```

4. For a new **local** Wrangler database, apply the included schema once after building.

   ```sh
   node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_pretty_ben_urich.sql
   ```

5. Run `pnpm run dev:hosted` for the framework development server or `pnpm run start:hosted` to preview the built Worker locally. Open the URL printed by the selected command. The built preview uses `.wrangler/state`.

## Identity and production data

The [hosted authentication adapter](../app/chatgpt-auth.ts) expects a trusted gateway to supply the user ID and email. Optional full names may be percent-encoded. The gateway must strip client-provided identity headers and set verified values itself. Prevent access to any origin that bypasses that gateway. A different provider requires an adapter that validates its own sessions and supplies appropriate sign-in and sign-out paths.

The portable framework development profile has a loopback sign-in simulation. It is separate from the standalone server's three test accounts. The built Worker expects real identity integration.

For a shared deployment, provision a D1 database, bind it as `DB`, apply the [migration](../drizzle/0000_pretty_ben_urich.sql) to the intended database and set `ADMIN_EMAIL` in the host environment. The local migration command above cannot initialize a remote database. Never commit deployment credentials, identity cookies or a populated report database.

Before opening access, check who can read reports and photos, verify that ordinary accounts cannot perform reviews, and confirm that two simultaneous edits produce a conflict. Serve the site over HTTPS for browser location and service-worker support. Test speech and wake lock on the target device.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Port already in use | Stop the other server or set `PORT` for the standalone process. |
| Missing `.openai/hosting.json` | Copy the example for the hosted profile or use the standalone command. |
| Map loads but the community endpoint returns 503 | Verify the database binding and that the schema exists in the selected environment. |
| A reviewer receives HTTP 409 | Reload the report and check the latest history before editing. |
| Alerts stop after switching apps | Return to the live map and restart guidance. Browser guidance requires a visible page. |
| Background map disappears beyond the sector | Check internet access for online tiles. Local street coverage is limited. |
