function boundedInteger(value, fallback, max) {
  const number = value === undefined ? fallback : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(1, Math.min(max, Math.trunc(number)));
}

export async function searchRepos(ctx, args = {}) {
  const query = args.query || "";
  const maxResults = boundedInteger(args.maxResults, 25, 100);
  if (!query) throw new Error("search query is required");

  await ctx.openOrReuseTab(`https://github.com/search?q=${encodeURIComponent(query)}&type=repositories&s=stars&o=desc`, {
    wait: true,
  });
  await ctx.waitForLoad();

  // GitHub's repository search results no longer carry data-hydro-click repo
  // markers, so the old selector matched nothing and the tool returned []. Derive
  // each result from durable URL conventions instead: the title link is /owner/repo
  // and its star count lives at /owner/repo/stargazers. This avoids GitHub's
  // generated CSS-module class names (e.g. resultRow__*), which change over time.
  const repos = await ctx.js(String.raw`(() => {
    const EXCLUDE = /^\/(search|topics|sponsors|features|about|pricing|login|signup|join|orgs|collections|events|settings|notifications|new|marketplace|explore|dashboard|contact|site|apps|customer-stories|security|enterprise|team|nonprofit|education|github-copilot|readme|trending)\b/
    const seen = new Set()
    const results = []
    for (const a of document.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href') || ''
      if (!/^\/[^/]+\/[^/]+$/.test(href) || EXCLUDE.test(href)) continue
      const text = (a.innerText || '').trim()
      if (!text || text.indexOf('\n') !== -1) continue
      if (seen.has(href)) continue
      seen.add(href)
      const parts = href.split('/')
      const owner = parts[1]
      const name = parts[2]
      const starSel = 'a[href="' + href + '/stargazers"]'
      let row = a.parentElement
      for (let i = 0; i < 10 && row && !row.querySelector(starSel); i++) {
        row = row.parentElement
      }
      const starEl = row ? row.querySelector(starSel) : null
      const stars = starEl ? (starEl.innerText || '').replace(/\s/g, '') : ''
      let description = ''
      if (row) {
        const cand = [...row.querySelectorAll('p, span, div')]
          .map(e => (e.innerText || '').trim())
          .filter(t => t && t.indexOf('\n') === -1 && t.length > 20 && !/^[\d.,]+k?$/i.test(t) && t !== text)
          .sort((x, y) => y.length - x.length)
        description = cand[0] || ''
      }
      results.push({ name, owner, stars, description, link: 'https://github.com' + href })
      if (results.length >= ${maxResults}) break
    }
    return results
  })()`);

  return repos;
}
