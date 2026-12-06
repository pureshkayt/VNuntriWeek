/** Public publisher index. Only allow-listed pages, no user-controlled fetch URLs. */
const sections = { breakfast:'Завтраки', soups:'Супы', salads:'Салаты', dinner:'Ужины' } as const;
export type PublisherSection = keyof typeof sections;
type Entry = { title:string; url:string };
type Index = { items:Entry[]; fetchedAt:string };
const cache = new Map<PublisherSection, Index>();
const inFlight = new Map<PublisherSection, Promise<Index>>();
const categorySlugs = new Set(['breakfast','lunch','dinner','desserts','breads','dairy-free','dips-salsas-and-sauces','drinks','gluten-sensitive','low-fat','low-sodium','salads','side-dishes','snacks','soups','vegetarian']);

export function extractPublisherLinks(html:string):Entry[] {
  const found = new Map<string,Entry>();
  const anchor = /<a\b[^>]*href="(https:\/\/medlineplus\.gov\/recipes\/([a-z0-9-]+)\/)"[^>]*>([^<>]+)<\/a>/gi;
  for (const [,url,slug,label] of html.matchAll(anchor)) {
    if (!url || !slug || !label || categorySlugs.has(slug)) continue;
    const title = label.trim().replaceAll('&amp;','&').replaceAll('&#39;',"'").replaceAll('&quot;','"');
    if (title) found.set(url,{title,url});
  }
  if (!found.size) throw Error('Каталог источника не распознан');
  return [...found.values()];
}
async function load(section:PublisherSection):Promise<Index> {
  const res = await fetch(`https://medlineplus.gov/recipes/${section}/`,{signal:AbortSignal.timeout(7000)});
  if (!res.ok) throw Error('Источник недоступен');
  const index = {items:extractPublisherLinks(await res.text()),fetchedAt:new Date().toISOString()};
  cache.set(section,index);
  return index;
}
export async function publisherIndex(section:PublisherSection) {
  const saved = cache.get(section);
  if (saved && Date.now()-Date.parse(saved.fetchedAt)<24*60*60*1000) return {...saved, stale:false};
  try {
    const work = inFlight.get(section) ?? load(section).finally(()=>inFlight.delete(section));
    inFlight.set(section,work);
    return {...await work,stale:false};
  } catch {
    if (saved) return {...saved,stale:true};
    throw Error('Не удалось загрузить рецепты MedlinePlus. Попробуйте позже.');
  }
}
