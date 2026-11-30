import { Navigate, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/arena/")({
  component: () => <Navigate to="/" replace />,
});
