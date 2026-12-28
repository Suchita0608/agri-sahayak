import { onRequest } from "../functions/api/sakhi.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/sakhi") {
      return onRequest({
        request,
        env,
        params: {}
      });
    }

    return env.ASSETS.fetch(request);
  }
};
