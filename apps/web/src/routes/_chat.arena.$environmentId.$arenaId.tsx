import { ArenaId, EnvironmentId } from "@t3tools/contracts";
import { createFileRoute } from "@tanstack/react-router";

import { ArenaDetailPage } from "../components/arena/ArenaDetailPage";

function ArenaDetailRoute() {
  const { environmentId, arenaId } = Route.useParams();
  return (
    <ArenaDetailPage
      environmentId={EnvironmentId.make(environmentId)}
      arenaId={ArenaId.make(arenaId)}
    />
  );
}

export const Route = createFileRoute("/_chat/arena/$environmentId/$arenaId")({
  component: ArenaDetailRoute,
});
