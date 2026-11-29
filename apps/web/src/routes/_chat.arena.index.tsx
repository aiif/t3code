import { createFileRoute } from "@tanstack/react-router";

import { ArenaPage } from "../components/arena/ArenaPage";

export const Route = createFileRoute("/_chat/arena/")({
  component: ArenaPage,
});
