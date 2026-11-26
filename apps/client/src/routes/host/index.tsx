import type { ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { api } from "../../lib/orpc";

export const Route = createFileRoute("/host/")({
  loader: async () => {
    const [sessions, quizzes, layouts, media] = await Promise.all([
      api.session.readMany({}),
      api.quiz.readMany(),
      api.layout.readMany(),
      api.media.readMany(),
    ]);
    return { sessions, quizzes, layouts, media };
  },
  component: Dashboard,
});

function DashCard({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <section className="card flex flex-col gap-4.5 p-7">
      <h2 className="text-[22px] font-bold tracking-tight">{title}</h2>
      <div className="flex flex-col gap-1.5 text-lg text-[#d9d4d1]">
        {children}
      </div>
      <div className="flex gap-3">{actions}</div>
    </section>
  );
}

function Dashboard() {
  const { sessions, quizzes, layouts, media } = Route.useLoaderData();
  const live = sessions.find((s) => s.phase !== "finished");
  const quiz = quizzes[0];
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <section className="flex flex-col gap-7">
      <div className="flex flex-col gap-2">
        <h1 className="text-[40px] font-extrabold tracking-tight">Host</h1>
        <p className="text-lg text-quiz-muted">
          Build quizzes, run live sessions, arrange layouts and manage media.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-6">
        <DashCard
          title="Live session"
          actions={
            <>
              {live && (
                <Link
                  to="/host/sessions/$sessionId"
                  params={{ sessionId: live.id }}
                  className="btn btn-primary"
                >
                  Open control panel
                </Link>
              )}
              <Link to="/host/sessions" className="btn btn-outline">
                {live ? "All sessions" : "Start a session"}
              </Link>
            </>
          }
        >
          {live ? (
            <>
              <div className="flex items-center gap-3">
                <span className="font-bold text-white">{live.quizTitle}</span>
                <span className="inline-flex h-7 items-center rounded-full bg-quiz-blue px-3 text-[13px] font-bold tracking-wide">
                  {live.phase === "lobby" ? "Lobby" : "Live"}
                </span>
              </div>
              <div>
                {live.participantCount}{" "}
                {live.participantCount === 1 ? "player has" : "players have"}{" "}
                joined
              </div>
            </>
          ) : (
            <div>No session is running.</div>
          )}
        </DashCard>

        <DashCard
          title="Quizzes"
          actions={
            <>
              {quiz && (
                <Link
                  to="/host/quizzes/$quizId"
                  params={{ quizId: quiz.id }}
                  className="btn btn-primary"
                >
                  Edit quiz
                </Link>
              )}
              <Link to="/host/quizzes" className="btn btn-outline">
                All quizzes
              </Link>
            </>
          }
        >
          {quiz ? (
            <>
              <div className="font-bold text-white">{quiz.title}</div>
              <div>
                {plural(quiz.questionCount, "question")} in{" "}
                {plural(quiz.categoryCount, "category").replace(
                  "categorys",
                  "categories",
                )}
              </div>
            </>
          ) : (
            <div>No quizzes yet.</div>
          )}
        </DashCard>

        <DashCard
          title="Layouts"
          actions={
            <Link to="/host/layouts" className="btn btn-primary">
              Edit layouts
            </Link>
          }
        >
          <div className="font-bold text-white">
            {plural(layouts.length, "layout")}
          </div>
          <div>
            Each has a projector and a participant arrangement, previewed on
            desktop and mobile.
          </div>
        </DashCard>

        <DashCard
          title="Media"
          actions={
            <Link to="/host/media" className="btn btn-primary">
              Manage media
            </Link>
          }
        >
          <div className="font-bold text-white">
            {plural(media.length, "file")} and links
          </div>
          <div>Audio, video and YouTube clips used by questions.</div>
        </DashCard>
      </div>
    </section>
  );
}
