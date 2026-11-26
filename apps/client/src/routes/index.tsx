import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-6">
      <h1 className="text-4xl font-bold">HTTP 418 Hour Quiz</h1>
      <p className="text-neutral-500">Scan the QR code on screen to join.</p>
    </main>
  );
}
