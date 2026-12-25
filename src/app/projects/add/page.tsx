"use client";

import Link from "next/link";
import { useRouter } from \"next/navigation\";
import { useSession } from \"next-auth/react\";
import { useEffect } from \"react\";

export default function AddProjectPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== "loading") {
      if (!session?.user || (session.user.role !== \"SUPER_ADMIN\" && session.user.role !== \"ADMIN\")) {
        router.replace(\"/login\");
      }
    }
  }, [session, status, router]);

  if (status === \"loading\") {
    return <div className=\"flex items-center justify-center min-h-screen\">Loading...</div>;
  }

  if (!session?.user) {
    return null;
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <nav className="text-sm text-slate-500">
            <Link href="/projects" className="text-slate-600 font-medium">Projects</Link>
            <span className="mx-2">/</span>
            <span className="text-slate-400">Add Project</span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-2">Add Project</h1>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-slate-600">Use client screens to add projects, or add here later.</p>
      </div>
    </div>
  );
}
