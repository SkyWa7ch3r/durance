import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/host/")({
  component: () => (
    <h1 className="text-2xl font-bold">Dashboard</h1>
  ),
});