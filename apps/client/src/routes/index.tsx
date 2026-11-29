import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-6">
      <h1 className="text-4xl font-bold">Durance</h1>
      <p className="text-neutral-500">
        In the Halo universe, a _Durance_ is a Forerunner device that holds the
        essence of a person (their memories and personality) after they die, so
        that what they knew outlasts them. This project is a small, friendlier
        version of the idea: a quiz is a body of knowledge, preserved in one
        place and brought out to test a room full of people.
      </p>
      <p className="text-neutral-500">
        Your host will provide you a QR Code and/or invite link to join the
        quiz.
      </p>
    </main>
  );
}
