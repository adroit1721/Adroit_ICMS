import { NextRequest, NextResponse } from 'next/server';
import { getDb, isMongoConfigured } from '@/lib/server/mongodb';
import { getSessionFromRequest } from '@/lib/server/security';
import { enrichAdminSessionFromDb, getNeedsInitialAdminSetup } from '@/lib/server/erp-repository';

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  const mongoConfigured = isMongoConfigured();

  try {
    const db = await getDb();
    const [needsInitialSetup, liveSession] = await Promise.all([
      getNeedsInitialAdminSetup(db),
      enrichAdminSessionFromDb(db, session),
    ]);
    return NextResponse.json({
      mongoConfigured,
      localDbActive: !mongoConfigured,
      needsInitialSetup,
      session: liveSession,
    });
  } catch {
    return NextResponse.json(
      {
        mongoConfigured,
        localDbActive: false,
        needsInitialSetup: false,
        session,
      },
      { status: 503 }
    );
  }
}
