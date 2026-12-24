type SessionUser = { email: string; displayName: string; userId: string };
export function workspace(
  env: { DB: D1Database; ADMIN_EMAIL?: string },
  getChatGPTUser: () => Promise<SessionUser | null>,
  chatGPTSignInPath: (path: string) => string,
  chatGPTSignOutPath: (path: string) => string,
) {
  const weights = [0.25, 0.2, 0.15, 0.15, 0.1, 0.1, 0.05];
  function ratings(a: any) {
    return Array.isArray(a) && a.length === 7 && a.every((v) => Number.isInteger(v) && v >= 1 && v <= 5);
  }
  function score(a: number[]) {
    return Math.round(a.reduce((s, v, i) => s + v * weights[i], 0) * 100) / 100;
  }
  function text(v: any, max = 1500) {
    return typeof v === 'string' ? v.trim().slice(0, max) : '';
  }
  function out(data: any, status = 200) {
    return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
  }
  async function identity() {
    const user = await getChatGPTUser();
    const admin = !!user && user.email.toLowerCase() === env.ADMIN_EMAIL?.toLowerCase();
    const row = user
      ? await env.DB.prepare('SELECT email FROM officers WHERE email = ?')
          .bind(user.email.toLowerCase())
          .first()
      : null;
    return { user, admin, official: admin || !!row };
  }
  async function GET() {
    try {
      const who = await identity();
      const result = await env.DB.prepare('SELECT data,version FROM hazards').all();
      const records = result.results.map((r: any) => ({ ...JSON.parse(r.data), version: r.version }));
      const people = who.admin
        ? (await env.DB.prepare('SELECT email,name FROM officers').all()).results
        : [];
      return out({
        ...who,
        records,
        officers: people,
        signIn: chatGPTSignInPath('/workspace.html#official'),
        signOut: chatGPTSignOutPath('/workspace.html'),
      });
    } catch {
      return out({ error: 'Shared workspace could not be loaded. Please retry.' }, 503);
    }
  }
  async function POST(req: Request) {
    try {
      if (req.headers.get('origin') !== new URL(req.url).origin)
        return out({ error: 'Invalid origin' }, 403);
      const who = await identity();
      if (!who.user) return out({ error: 'Please sign in to submit or review reports.' }, 401);
      if (Number(req.headers.get('content-length') || 0) > 1800000)
        return out({ error: 'Upload too large' }, 413);
      const b = await req.json();
      if (b.action === 'officer') {
        if (!who.admin) return out({ error: 'Administrator access required' }, 403);
        const email = text(b.email, 200).toLowerCase(),
          name = text(b.name, 100);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name)
          return out({ error: 'A valid email and name are required' }, 400);
        if (b.remove) await env.DB.prepare('DELETE FROM officers WHERE email=?').bind(email).run();
        else
          await env.DB.prepare(
            'INSERT INTO officers(email,name,added_by) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name',
          )
            .bind(email, name, who.user.userId)
            .run();
        return out({ ok: true });
      }
      if (b.action === 'create') {
        const r = b.record;
        if (
          !r ||
          !text(r.road, 100) ||
          !text(r.notes) ||
          !Number.isFinite(r.lat) ||
          !Number.isFinite(r.lng) ||
          Math.abs(r.lat) > 90 ||
          Math.abs(r.lng) > 180
        )
          return out({ error: 'Valid location and observation notes are required' }, 400);
        if (
          r.photo &&
          (!/^data:image\/(jpeg|png|webp);base64,/.test(r.photo) || r.photo.length > 1400000)
        )
          return out({ error: 'Use a supported photo smaller than 1 MB' }, 400);
        const record = {
          id: crypto.randomUUID(),
          road: text(r.road, 100),
          type: text(r.type, 80),
          notes: text(r.notes),
          lat: r.lat,
          lng: r.lng,
          photo: r.photo || null,
          ratings: null,
          proposedRatings: ratings(r.ratings) ? r.ratings : null,
          status: 'Reported',
          demo: false,
          date: new Date().toISOString(),
          reporter: who.user.userId,
          history: [],
        };
        await env.DB.prepare('INSERT INTO hazards(id,data) VALUES(?,?)')
          .bind(record.id, JSON.stringify(record))
          .run();
        return out({ ok: true });
      }
      if (!who.official) return out({ error: 'An approved official account is required' }, 403);
      const row: any = await env.DB.prepare('SELECT data,version FROM hazards WHERE id=?')
        .bind(text(b.id, 100))
        .first();
      if (!row) return out({ error: 'Report not found' }, 404);
      if (row.version !== b.version)
        return out({ error: 'This record changed. Refresh and review it again.' }, 409);
      const r = JSON.parse(row.data),
        before = r.ratings ? score(r.ratings) : null,
        note = text(b.note);
      if (!note) return out({ error: 'Review evidence or repair notes are required' }, 400);
      if (b.action === 'verify') {
        if (r.status !== 'Reported' || !ratings(b.ratings))
          return out(
            { error: 'Verification requires all seven factor ratings on a reported observation' },
            400,
          );
        r.ratings = b.ratings;
        r.status = 'Verified';
      } else if (b.action === 'assign') {
        if (
          !['Verified', 'Repair assigned'].includes(r.status) ||
          !text(b.assignee, 120) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(b.due)
        )
          return out({ error: 'Select a verified report and provide a repair team and due date' }, 400);
        r.assignee = text(b.assignee, 120);
        r.due = b.due;
        r.status = 'Repair assigned';
      } else if (b.action === 'reassess') {
        if (!['Repair assigned', 'Repaired', 'Verified'].includes(r.status) || !ratings(b.ratings))
          return out({ error: 'A verified record and seven reassessed ratings are required' }, 400);
        r.ratings = b.ratings;
        r.status = b.complete ? 'Repaired' : r.status;
      } else return out({ error: 'Unknown action' }, 400);
      r.reviewedAt = new Date().toISOString();
      r.history.push({
        at: r.reviewedAt,
        action: b.action,
        note,
        actor: who.user.userId,
        before,
        after: score(r.ratings),
        status: r.status,
      });
      const result = await env.DB.prepare(
        'UPDATE hazards SET data=?,version=version+1 WHERE id=? AND version=?',
      )
        .bind(JSON.stringify(r), r.id, b.version)
        .run();
      if (!result.meta.changes) return out({ error: 'Record changed; refresh before editing' }, 409);
      return out({ ok: true });
    } catch {
      return out({ error: 'The update could not be saved. Please retry.' }, 500);
    }
  }

  return { GET, POST };
}
