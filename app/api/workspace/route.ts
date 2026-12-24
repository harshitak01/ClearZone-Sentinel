import { env } from 'cloudflare:workers';
import { getChatGPTUser, chatGPTSignInPath, chatGPTSignOutPath } from '../../chatgpt-auth';
import { workspace } from '../../../lib/workspace';
export const dynamic = 'force-dynamic';
const handlers = workspace(
  env as { DB: D1Database; ADMIN_EMAIL?: string },
  getChatGPTUser,
  chatGPTSignInPath,
  chatGPTSignOutPath,
);
export async function GET() {
  return handlers.GET();
}
export async function POST(req: Request) {
  return handlers.POST(req);
}
