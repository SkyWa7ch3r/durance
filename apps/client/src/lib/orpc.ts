import type { Client } from '@quiz/api';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from "@orpc/client/fetch";

const link = new RPCLink({
  origin: window.location.origin,
  url: "/rpc",
});

export const api: Client = createORPCClient(link);