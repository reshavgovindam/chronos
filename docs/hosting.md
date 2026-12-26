# Hosting the recorded demonstration

The showcase build keeps the original gallery, workflow editor and unsigned draft tools. It reads five bundled gTest receipts. The browser reads verified Mainnet heads and optional public account balances. There is no hosted execution service or external database dependency.

For an eligible personal, noncommercial project [Vercel Hobby](https://vercel.com/docs/plans/hobby) is a free option. Review [usage policies](https://vercel.com/docs/limits/fair-use-guidelines) before connecting the repository. A Git import may deploy immediately. Keep the free plan and automatic production builds on main.

1. Import the public repository from the approved account. Select Next.js, repository root and Node 22.x. Keep the install and build commands in vercel.json.
2. Leave CHRONOS_LAB, DATABASE_URL, RPC, signing configuration and all wallet pins absent. Never add secrets or database backups. The only required flag is NEXT_PUBLIC_SHOWCASE=1, supplied by the showcase build and the deployment configuration.
3. Verify the demo label on all rooms. Confirm POST /api/lab returns 403 and GET /api/events returns 503. Confirm the local recording has five receipts and the Archive export identifies its source. Keep spendable add-ons disabled.
4. Before enabling automatic deployments on future pushes, review the preview and production branch policy. Revoke the site deployment to take the demo down. No on-chain action is involved.

To verify locally after npm ci and Chromium installation, run `npm run showcase` then `npx playwright test -c playwright.showcase.config.ts`. Use `npm run build` to return to local lab mode.
