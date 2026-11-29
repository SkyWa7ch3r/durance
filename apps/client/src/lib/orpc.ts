import type { Client } from "@durance/api";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";

const link = new RPCLink({
  origin: window.location.origin,
  url: "/rpc",
  fetch: async (request, init) => {
    const response = await globalThis.fetch(request, init);
    if (response.status === 401)
      window.dispatchEvent(new Event("auth-expired"));
    return response;
  },
});

export const api: Client = createORPCClient(link);
