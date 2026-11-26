import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { authClient } from "../../lib/auth";

export const Route = createFileRoute("/host")({
  beforeLoad: async ({ location }) => {
    const { data } = await authClient.getSession();
    if (!data)
      throw redirect({ to: "/login", search: { redirect: location.href } });
  },
  component: HostLayout,
});

const NAV = [
  { to: "/host", label: "Dashboard", exact: true },
  { to: "/host/quizzes", label: "Quizzes", exact: false },
  { to: "/host/sessions", label: "Sessions", exact: false },
  { to: "/host/layouts", label: "Layouts", exact: false },
  { to: "/host/media", label: "Media", exact: false },
] as const;

function HostLayout() {
  const navigate = useNavigate();

  async function signOut() {
    await authClient.signOut();
    await navigate({ to: "/login" });
  }

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 flex h-dvh w-[220px] shrink-0 flex-col justify-between border-r border-quiz-line bg-quiz-panel px-4 py-6">
        <div className="flex flex-col gap-7">
          <div className="px-4 text-[22px] font-extrabold tracking-tight">
            Hosting Panel
          </div>
          <nav aria-label="Host" className="flex flex-col gap-1.5">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                activeOptions={{ exact: item.exact }}
                className="flex h-12 items-center rounded-control px-4 text-[17px] font-semibold text-white hover:bg-white/8"
                activeProps={{ className: "bg-quiz-blue hover:bg-quiz-blue" }}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex flex-col gap-3 px-4">
          <button
            type="button"
            className="self-start text-sm font-semibold text-quiz-sky"
            onClick={signOut}
          >
            Sign out
          </button>
          <div className="text-sm text-quiz-muted">
            By Joel Dunstan and Claude
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-10 pt-9 pb-14">
        <Outlet />
      </main>
    </div>
  );
}
