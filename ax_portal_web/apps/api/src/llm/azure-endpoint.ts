// endpoint는 https 여야 하며, 로컬 개발용 http 는 loopback 호스트에 한해 허용한다.
// 쿼리 문자열이나 userinfo 가 있으면 거부한다 (키 누출 방지).
export function validateAzureEndpoint(endpoint: string): string {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("Azure endpoint 형식이 올바르지 않습니다.");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error("Azure endpoint 는 https:// 주소여야 합니다.");
  }
  if (url.search || url.hash || url.username || url.password) {
    throw new Error("Azure endpoint 는 쿼리 없이 base 주소만 가능합니다.");
  }
  return url.href.replace(/\/$/, "");
}
