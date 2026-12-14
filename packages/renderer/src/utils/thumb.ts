export function thumb(url: string, size = '62fx62f') {
  if (!url || !url.includes('community.akamai.steamstatic.com')) return url;
  return `${url}/${size}`;
}
