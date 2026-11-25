import { createFileRoute, Link, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/host")({
  component: HostLayout,
});

function HostLayout() {
  return (
    <div className="flex h-dvh flex-col">
      <header className="shrink-0 border-b px-6 py-3 font-semibold">
        Quiz host
      </header>

      <div className="flex min-h-0 flex-1">
        <nav className="flex w-24 shrink-0 flex-col gap-2 border-r p-4">
          <Link to="/host/quizzes">Quizzes</Link>
          <Link to="/host/sessions">Sessions</Link>
          <Link to="/host/layouts">Layouts</Link>
          <Link to="/host/media">Media</Link>
        </nav>

        <main className="min-h-0 flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
