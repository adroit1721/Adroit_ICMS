import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/server/security';

export default async function TeacherIndexPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);

  if (session?.portal === 'teacher') {
    redirect('/teacher/dashboard');
  }
  redirect('/teacher/login');
}
