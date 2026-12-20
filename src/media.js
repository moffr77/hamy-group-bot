// بحث الأغاني والأفلام: بيرجّع لينك + اسم + صورة + مدة. مفيش تنزيل — احترامًا لحقوق المحتوى.
const TIMEOUT_MS = 6000;

async function itunes(term, media) {
  const url = `https://itunes.apple.com/search?media=${media}&limit=1&country=eg&term=${encodeURIComponent(term)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.results?.[0] || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** بيدوّر على أغنية الأول، وبعدين فيلم. بيرجع null لو مفيش نتيجة. */
export async function findMedia(query) {
  const term = String(query || '').trim();
  if (!term) return null;
  const song = await itunes(term, 'music');
  if (song?.trackName) {
    return {
      kind: 'song',
      title: song.trackName,
      artist: song.artistName,
      album: song.collectionName || '',
      ms: Number(song.trackTimeMillis) || 0,
      thumb: String(song.artworkUrl100 || '').replace('100x100', '600x600'),
      url: song.trackViewUrl || '',
    };
  }
  const movie = await itunes(term, 'movie');
  if (movie?.trackName) {
    return {
      kind: 'video',
      title: movie.trackName,
      artist: movie.artistName || '',
      album: '',
      ms: Number(movie.trackTimeMillis) || 0,
      thumb: String(movie.artworkUrl100 || '').replace('100x100', '600x600'),
      url: movie.trackViewUrl || '',
    };
  }
  return null;
}

/** مدة بصيغة 3:45. */
export function duration(ms) {
  const total = Math.round((Number(ms) || 0) / 1000);
  if (!total) return '';
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
