// The settings menu is shown in this order: what you watch with first, then filtering, looks, the TV itself, and last the
// project (updates, links, support, about). Entries are tagged with an `id` in settings.js; an unknown id keeps its place at the end.
export const SETTINGS_ORDER = [
    'video',
    'subtitles',
    'adblock',
    'sponsorblock',
    'dearrow',
    'interface',
    'misc',
    'language',
    'recache',
    'updates',
    'links',
    'support',
    'about',
];

export function orderSettings(settings) {
    const rank = (item) => {
        const i = SETTINGS_ORDER.indexOf(item && item.id);
        return i === -1 ? SETTINGS_ORDER.length : i;
    };
    return settings
        .filter(Boolean)
        .map((item, position) => ({ item, position }))
        .sort((a, b) => rank(a.item) - rank(b.item) || a.position - b.position)
        .map((entry) => entry.item);
}
