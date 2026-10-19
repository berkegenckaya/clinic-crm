// kamal-proxy health check: the web server is up and serving requests.
export function GET() {
  return new Response("ok", { headers: { "cache-control": "no-store" } })
}
