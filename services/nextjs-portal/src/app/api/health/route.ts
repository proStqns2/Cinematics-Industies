export async function GET() {
  return Response.json({
    ok: true,
    service: 'si-studio-nextjs-portal',
    role: 'optional-ssr-bff-companion',
    status: 'ready-when-installed',
    timestamp: new Date().toISOString(),
  });
}
