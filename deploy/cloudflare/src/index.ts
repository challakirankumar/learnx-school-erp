import { Container, getContainer } from "@cloudflare/containers";

/**
 * One LearnX container (Next.js web app + in-process Express API + Python analytics),
 * listening on :3000 inside the container. A single named instance serves every
 * request so all users share one database.
 */
export class LearnXContainer extends Container {
  defaultPort = 3000;
  // Keep the container warm between visits. Container disk is not persistent: when
  // the instance stops, the next start restores the bundled demo database.
  sleepAfter = "2h";
  envVars = {
    PORT: "3000",
    HOSTNAME: "0.0.0.0",
    LEARNX_DATA_DIR: "/data",
  };
}

interface Env {
  LEARNX: DurableObjectNamespace<LearnXContainer>;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return getContainer(env.LEARNX, "learnx-main").fetch(request);
  },
};
