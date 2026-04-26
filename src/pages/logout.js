export async function GET() {
  return new Response(null, {
    status: 302,
    headers: {
      "Set-Cookie":
        "token=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT",
      Location: "/login",
    },
  });
}

export async function POST() {
  return GET();
}
