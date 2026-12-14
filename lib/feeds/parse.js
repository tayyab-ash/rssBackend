// Turns RSS, Atom or RDF text into plain article records.
const crypto = require("crypto");
const { parseFeed } = require("feedsmith");
const { decodeHTML } = require("entities");

const DESCRIPTION_LENGTH = 400;

const text = (value) =>
  typeof value === "string" ? value : value && typeof value.value === "string" ? value.value : "";

const webUrl = (value, base) => {
  if (!value) return null;
  try {
    const url = new URL(String(value).trim(), base || undefined);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
};

// HTML to readable text: drops scripts, styles and tags, decodes entities.
const toPlainText = (html) =>
  decodeHTML(
    String(html || "")
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]*>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();

const shorten = (value, max) => {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 40)).trimEnd()}…`;
};

const isImage = (media) =>
  media && (media.medium === "image" || /^image\//.test(media.type || "") ||
    (!media.medium && !media.type && /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(media.url || "")));

const firstImgInHtml = (html) => {
  const match = /<img[^>]+src\s*=\s*["']([^"']+)["']/i.exec(html || "");
  return match ? decodeHTML(match[1]) : null;
};

const findImage = (item, html, base) => {
  const media = item.media || {};
  const groups = media.groups || [];
  const candidates = [
    ...(media.thumbnails || []).map((t) => t.url),
    ...(media.contents || []).filter(isImage).map((c) => c.url),
    ...groups.flatMap((g) => [
      ...(g.thumbnails || []).map((t) => t.url),
      ...(g.contents || []).filter(isImage).map((c) => c.url),
    ]),
    ...(item.enclosures || []).filter(isImage).map((e) => e.url),
    ...(item.links || []).filter((l) => l.rel === "enclosure" && isImage(l)).map((l) => l.href),
    item.itunes && item.itunes.image,
    firstImgInHtml(html),
  ];
  for (const candidate of candidates) {
    const url = webUrl(candidate, base);
    if (url) return url;
  }
  return null;
};

const findLink = (item) => {
  if (typeof item.link === "string") return item.link;
  const links = item.links || [];
  const alternate = links.find((l) => !l.rel || l.rel === "alternate") || links[0];
  if (alternate && alternate.href) return alternate.href;
  if (item.guid && item.guid.isPermaLink !== false) return text(item.guid);
  return null;
};

const findDate = (item) => {
  const raw =
    item.pubDate || item.published || item.updated ||
    (item.dc && (item.dc.date || (item.dc.dates || [])[0]));
  const date = raw ? new Date(raw) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

const findAuthor = (item) => {
  const names = [
    ...((item.dc && item.dc.creators) || []),
    ...(item.authors || []).map((a) => (typeof a === "string" ? a : a && a.name)),
  ].filter(Boolean);
  return names.length ? toPlainText(names.join(", ")).slice(0, 200) : null;
};

const hash = (value) => crypto.createHash("sha256").update(value).digest("hex").slice(0, 32);

// Returns { items, skipped }. Items without a title or a web link are
// skipped one by one; they never stop the rest of the feed.
const parseArticles = (xml, { feedUrl, now = new Date() } = {}) => {
  const { feed } = parseFeed(xml);
  const rawItems = feed.items || feed.entries || [];
  const items = [];
  let skipped = 0;

  for (const item of rawItems) {
    try {
      const link = webUrl(findLink(item), feedUrl);
      const title = shorten(toPlainText(text(item.title)), 300);
      if (!link || !title) {
        skipped += 1;
        continue;
      }
      const fullContent = (item.content && (item.content.encoded || text(item.content))) || "";
      const html = text(item.description) || text(item.summary) || fullContent;
      const published = findDate(item);
      items.push({
        guid: hash(text(item.guid) || text(item.id) || link),
        title,
        description: shorten(toPlainText(html), DESCRIPTION_LENGTH),
        link,
        imageUrl: findImage(item, `${html} ${fullContent}`, link),
        author: findAuthor(item),
        // Future dates become the time the feed was read. Missing ones stay
        // null; the fetcher decides what to do with them.
        publishedAt: published && published > now ? now : published,
      });
    } catch {
      skipped += 1;
    }
  }
  return { items, skipped };
};

module.exports = { parseArticles, toPlainText };
