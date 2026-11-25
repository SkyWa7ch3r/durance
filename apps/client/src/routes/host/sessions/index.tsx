import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/host/sessions/")({
  component: Sessions,
});

function Sessions() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Sessions</h1>
      <p className="text-neutral-500">No sessions yet.</p>
    </section>
  );
}