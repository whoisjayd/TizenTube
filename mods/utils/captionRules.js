// Chooses which caption track to switch on, from the user's ordered language list.
// A track looks like { languageCode: 'en', kind: 'asr' | '' | undefined, ... } (kind 'asr' = auto-generated).

const baseOf = (code) => String(code || '').toLowerCase().split(/[-_]/)[0];
const isAuto = (track) => track?.kind === 'asr';

function findLanguage(tracks, wanted, auto) {
  const want = String(wanted || '').toLowerCase();
  const candidates = tracks.filter((t) => t && typeof t.languageCode === 'string' && isAuto(t) === auto);
  // An exact match (pt-BR) beats a same-language one (pt); a base-language wish (en) accepts en-US.
  return candidates.find((t) => t.languageCode.toLowerCase() === want)
    || candidates.find((t) => baseOf(t.languageCode) === baseOf(want));
}

/**
 * @returns {object|null} the track to set (with translationLanguage when translating), or null for "leave captions alone"
 */
export function pickCaptionTrack(tracks, languages, { allowAuto = true, translateFallback = false } = {}) {
  if (!Array.isArray(tracks) || !tracks.length || !Array.isArray(languages) || !languages.length) return null;

  // Human-made captions in priority order come first, then auto-generated ones in the same order.
  for (const auto of allowAuto ? [false, true] : [false]) {
    for (const language of languages) {
      const track = findLanguage(tracks, language, auto);
      if (track) return track;
    }
  }

  if (translateFallback) {
    const source = tracks.find((t) => t && typeof t.languageCode === 'string' && !isAuto(t))
      || (allowAuto ? tracks.find((t) => t && typeof t.languageCode === 'string') : null);
    if (source) return { ...source, translationLanguage: { languageCode: languages[0] } };
  }
  return null;
}
