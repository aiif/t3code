import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/arena")({
  component: () => <Outlet />,
});
