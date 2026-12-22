/**
 * `/api/pev/perguntar`: the plan page's "Ask AI" box (Plano em Vídeo fork). The server only routes: the module named
 * by `PEV_PERGUNTAR` (an absolute path; the sandbox sets it) builds the prompt from the plan's folder and calls the
 * model, so the API key stays in this process and never reaches the browser. Unset, the route answers
 * `{ ligado: false }` and the page draws no box.
 */
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { isSameOriginRequest } from "./request-origin-guard";

export const PEV_ASK_PATH = "/api/pev/perguntar";

type Responder = (req: Request, opts: { pasta: string }) => Promise<Response>;
let loaded: { path: string; responder: Responder } | null = null;

async function responderFor(path: string): Promise<Responder> {
  if (loaded?.path !== path) {
    const mod = (await import(pathToFileURL(path).href)) as { responder: Responder };
    loaded = { path, responder: mod.responder };
  }
  return loaded.responder;
}

/** `planPath`: the plan file on disk (its folder holds `contexto/` and the `q<n>.pacote.json`), or null. */
export async function handlePevAsk(req: Request, planPath: string | null): Promise<Response> {
  // Only this page may spend the key: a different site posting here is refused.
  if (!isSameOriginRequest(req)) return Response.json({ erro: "cross-origin" }, { status: 403 });
  const modulePath = process.env.PEV_PERGUNTAR;
  if (!modulePath || !planPath) return Response.json({ ligado: false });
  try {
    return await (await responderFor(modulePath))(req, { pasta: dirname(planPath) });
  } catch (error) {
    console.error(`pev-perguntar: ${error instanceof Error ? error.message : String(error)}`);
    return Response.json({ erro: "falhou" }, { status: 500 });
  }
}
