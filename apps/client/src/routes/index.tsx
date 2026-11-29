import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-6">
      <div className="flex max-w-2xl flex-col items-center gap-4 text-center">
        <img
          src="/icon-512.png"
          alt="Durance Logo"
          className="h-32 w-32 select-none"
          draggable={false}
        />
        <h1 className="text-4xl font-bold">Durance</h1>
        <p className="text-neutral-200">
          In the Halo universe, a <i>Durance</i> is a Forerunner device that
          holds the essence of a person (their memories and personality) after
          they die, so that what they knew outlasts them. This project is a
          small, friendlier version of the idea: a quiz is a body of knowledge,
          preserved in one place and brought out to test a room full of people.
        </p>
        <p className="text-neutral-200">
          Your host will provide you a QR Code and/or invite link to join the
          quiz.
        </p>
        <p className="text-neutral-200">
          If you are a host, you can create a quiz by accessing the host
          dashboard and clicking the button below.
        </p>
        <a
          href="/host"
          className="rounded-lg bg-quiz-sky px-4 py-2 text-black transition-colors hover:bg-quiz-sky/80"
        >
          Host Dashboard
        </a>
      </div>
    </main>
  );
}
