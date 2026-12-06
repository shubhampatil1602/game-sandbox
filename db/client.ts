// No "server-only" here: the Trigger.dev worker imports this module directly,
// and that package throws outside Next's server build. App code imports `@/db`.
import { neon, neonConfig } from "@neondatabase/serverless";
import { parseEnv } from "@neon/env";
import { drizzle } from "drizzle-orm/neon-http";

import config from "@/neon";
import * as schema from "./schema";

// The driver sends HTTP queries to an `api.` host derived from the endpoint
// (api.c-5.ap-southeast-1.aws.neon.tech here), which doesn't resolve in DNS.
// The endpoint host itself serves the same /sql API, so query it directly.
neonConfig.fetchEndpoint = (host) => `https://${host}/sql`;

const { postgres } = parseEnv(config, ["DATABASE_URL"]);

export const db = drizzle(neon(postgres.databaseUrl), { schema, casing: "snake_case" });
