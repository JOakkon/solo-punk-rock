#!/usr/bin/env node
/**
 * SOLO PUNK ROCK - Static Site Generator
 * Generates article pages from content/articles.json
 * Usage: node scripts/build.js
 */

const fs = require('fs');
const path = require('path');

const CONTENT_FILE = path.join(__dirname, '../content/articles.json');
const TEMPLATE_ES = path.join(__dirname, '../es/articulo/index.html');
const TEMPLATE_EN = path.join(__dirname, '../en/articulo/index.html');
const HOME_ES = path.join(__dirname, '../es/index.html');
const HOME_EN = path.join(__dirname, '../en/index.html');
const ROOT_INDEX = path.join(__dirname, '../index.html');
const OUTPUT_DIR_ES = path.join(__dirname, '../es/articulo');
const OUTPUT_DIR_EN = path.join(__dirname, '../en/articulo');
const SITEMAP_FILE = path.join(__dirname, '../sitemap.xml');

// GA4 Configuration
const GA4_ID = 'G-XEZSRYBM96';

// Helper: escape HTML for attribute values
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Helper: escape for JSON-LD (inside script tag)
function escapeJsonLd(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
    .replace(/<\/script>/gi, '<\\/script>');
}

// Helper: format date for display (ES)
function formatDateES(isoString) {
  const date = new Date(isoString);
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

// Helper: format date for display (EN)
function formatDateEN(isoString) {
  const date = new Date(isoString);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

// Helper: generate article URL
function articleUrl(slug, lang) {
  return `https://solo-punk-rock.pages.dev/${lang}/articulo/${slug}/`;
}

// Helper: read template
function readTemplate(filePath) {
  return fs.readFileSync(filePath, 'utf-8');
}

// ============================================================
// SCHEMA.ORG JSON-LD GENERATORS
// ============================================================

function generateWebSiteSchema(lang) {
  const baseUrl = 'https://solo-punk-rock.pages.dev';
  const url = `${baseUrl}/${lang}/`;
  const name = 'SOLO PUNK ROCK';
  const description = lang === 'es'
    ? 'Punk rock sin fronteras: bandas, discos, historia, escena DIY y cultura punk de Argentina, Latinoamérica y el mundo.'
    : 'Punk rock without borders: bands, records, history, DIY scenes and punk culture from Argentina, Latin America and the world.';
  
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": name,
    "url": url,
    "description": description,
    "publisher": {
      "@type": "Organization",
      "name": "SOLO PUNK ROCK",
      "url": baseUrl,
      "logo": {
        "@type": "ImageObject",
        "url": `${baseUrl}/assets/og-default.jpg`
      }
    },
    "potentialAction": {
      "@type": "SearchAction",
      "target": {
        "@type": "EntryPoint",
        "urlTemplate": `${baseUrl}/${lang}/search?q={search_term_string}`
      },
      "query-input": "required name=search_term_string"
    },
    "inLanguage": lang
  };
}

function generateOrganizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "SOLO PUNK ROCK",
    "url": "https://solo-punk-rock.pages.dev",
    "logo": "https://solo-punk-rock.pages.dev/assets/og-default.jpg",
    "description": "Independent punk rock publication covering international, Argentine and Latin American punk scenes.",
    "foundingDate": "2026",
    "sameAs": [
      "https://github.com/JOakkon/solo-punk-rock"
    ],
    "contactPoint": {
      "@type": "ContactPoint",
      "contactType": "editorial",
      "availableLanguage": ["Spanish", "English"]
    }
  };
}

function generateArticleSchema(article, lang) {
  const data = article[lang];
  const slug = article.slug;
  const url = articleUrl(slug, lang);
  const baseUrl = 'https://solo-punk-rock.pages.dev';
  
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "headline": data.title,
    "description": data.excerpt,
    "image": data.heroImage.startsWith('http') ? data.heroImage : `${baseUrl}${data.heroImage}`,
    "datePublished": data.published,
    "dateModified": data.modified,
    "author": {
      "@type": "Organization",
      "name": data.author,
      "url": baseUrl
    },
    "publisher": {
      "@type": "Organization",
      "name": "SOLO PUNK ROCK",
      "url": baseUrl,
      "logo": {
        "@type": "ImageObject",
        "url": `${baseUrl}/assets/og-default.jpg`
      }
    },
    "articleSection": data.category,
    "keywords": data.tags.join(', '),
    "inLanguage": lang,
    "mainEntityOfPage": {
      "@type": "WebPage",
      "@id": url
    }
  };
}

function generateBreadcrumbSchema(article, lang) {
  const slug = article.slug;
  const url = articleUrl(slug, lang);
  const baseUrl = 'https://solo-punk-rock.pages.dev';
  const homeLabel = lang === 'es' ? 'Inicio' : 'Home';
  const sectionLabel = lang === 'es' ? 'Artículos' : 'Articles';
  
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": [
      {
        "@type": "ListItem",
        "position": 1,
        "name": homeLabel,
        "item": `${baseUrl}/${lang}/`
      },
      {
        "@type": "ListItem",
        "position": 2,
        "name": sectionLabel,
        "item": `${baseUrl}/${lang}/articulo/`
      },
      {
        "@type": "ListItem",
        "position": 3,
        "name": article[lang].title,
        "item": url
      }
    ]
  };
}

function generateHomepageSchema(lang) {
  const baseUrl = 'https://solo-punk-rock.pages.dev';
  const url = `${baseUrl}/${lang}/`;
  const name = 'SOLO PUNK ROCK';
  const description = lang === 'es'
    ? 'Punk rock sin fronteras: bandas, discos, historia, escena DIY y cultura punk de Argentina, Latinoamérica y el mundo.'
    : 'Punk rock without borders: bands, records, history, DIY scenes and punk culture from Argentina, Latin America and the world.';
  
  return {
    "@context": "https://schema.org",
    "@type": ["WebSite", "WebPage"],
    "name": name,
    "url": url,
    "description": description,
    "publisher": {
      "@type": "Organization",
      "name": "SOLO PUNK ROCK",
      "url": baseUrl,
      "logo": {
        "@type": "ImageObject",
        "url": `${baseUrl}/assets/og-default.jpg`
      }
    },
    "inLanguage": lang,
    "isPartOf": {
      "@type": "WebSite",
      "name": "SOLO PUNK ROCK",
      "url": baseUrl
    }
  };
}

// ============================================================
// RENDER FUNCTIONS
// ============================================================

function renderJsonLd(obj) {
  return `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2)}\n</script>`;
}

function injectJsonLd(html, jsonLdStrings) {
  // Insert before </head>
  const combined = jsonLdStrings.join('\n');
  return html.replace('</head>', `${combined}\n</head>`);
}

// GA4 Analytics injection
function injectGA4(html) {
  const ga4Script = `<!-- Google Analytics -->
<script async src="https://www.googletagmanager.com/gtag/js?id=${GA4_ID}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${GA4_ID}');
</script>`;
  return html.replace('</head>', `${ga4Script}\n</head>`);
}

// Helper: replace placeholders in template
function renderArticle(template, article, lang, allArticles, currentIndex) {
  const data = article[lang];
  const slug = article.slug;
  const url = articleUrl(slug, lang);
  const publishedDate = data.published;
  const modifiedDate = data.modified;
  const formattedDate = lang === 'es' ? formatDateES(publishedDate) : formatDateEN(publishedDate);
  const readTime = data.readTime;
  const tags = data.tags;
  const category = data.category;

  // Previous/next articles
  const prevArticle = currentIndex > 0 ? allArticles[currentIndex - 1] : null;
  const nextArticle = currentIndex < allArticles.length - 1 ? allArticles[currentIndex + 1] : null;

  // Build tags HTML
  const tagsHtml = tags.map(tag =>
    `<a href="#">${escapeHtml(tag)}</a>`
  ).join('');

  // Build share links
  const shareTitle = encodeURIComponent(data.title);
  const shareUrl = encodeURIComponent(url);
  const shareLinks = lang === 'es' ? `
    <a href="https://twitter.com/intent/tweet?text=${shareTitle}&url=${shareUrl}" data-share="twitter" target="_blank" rel="noopener">Twitter</a>
    <a href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" data-share="facebook" target="_blank" rel="noopener">Facebook</a>
    <a href="https://wa.me/?text=${shareTitle}%20${shareUrl}" data-share="whatsapp" target="_blank" rel="noopener">WhatsApp</a>
    <button class="copy-link" data-url="${escapeHtml(url)}">Copiar link</button>
  ` : `
    <a href="https://twitter.com/intent/tweet?text=${shareTitle}&url=${shareUrl}" data-share="twitter" target="_blank" rel="noopener">Twitter</a>
    <a href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" data-share="facebook" target="_blank" rel="noopener">Facebook</a>
    <a href="https://wa.me/?text=${shareTitle}%20${shareUrl}" data-share="whatsapp" target="_blank" rel="noopener">WhatsApp</a>
    <button class="copy-link" data-url="${escapeHtml(url)}">Copy link</button>
  `;

  // Prev/Next nav
  const prevLink = prevArticle ? `
    <a class="prev" href="/${lang}/articulo/${prevArticle.slug}/">← ${escapeHtml(prevArticle[lang].title)}</a>
  ` : '<span class="prev disabled">← Artículo anterior</span>';

  const nextLink = nextArticle ? `
    <a class="next" href="/${lang}/articulo/${nextArticle.slug}/">${escapeHtml(nextArticle[lang].title)} →</a>
  ` : '<span class="next disabled">Artículo siguiente →</span>';

  // Related articles (3 random others)
  const otherArticles = allArticles.filter(a => a.slug !== slug).slice(0, 3);
  const relatedHtml = otherArticles.map(a => `
    <article class="article">
      <div class="article-art">${escapeHtml(a[lang].category.charAt(0))}</div>
      <div class="meta">${escapeHtml(a[lang].category)} · ${escapeHtml(a[lang].tags[0] || '')}</div>
      <h3>${escapeHtml(a[lang].title)}</h3>
      <p>${escapeHtml(a[lang].excerpt)}</p>
    </article>
  `).join('');

  // Language switcher URL
  const otherLang = lang === 'es' ? 'en' : 'es';
  const langSwitchUrl = `/${otherLang}/articulo/${slug}/`;
  const langSwitchText = lang === 'es' ? 'ENGLISH ↗' : 'ESPAÑOL ↗';
  const langSwitchLang = lang === 'es' ? 'en' : 'es';

  // Navigation labels
  const navLabels = lang === 'es' ? {
    actualidad: 'Actualidad',
    escena: 'Escena',
    archivo: 'Archivo',
    cultura: 'Cultura DIY',
    skip: 'Saltar al contenido',
    topline1: 'Ruido. Ideas. Autogestión.',
    topline2: 'Argentina · Latinoamérica · Mundo',
    tagline: 'Una escena. Miles de voces. Cero permiso.',
    ticker: 'PUNK ROCK ✳ ARGENTINA ✳ LATINOAMÉRICA ✳ INTERNATIONAL ✳ HAZLO TÚ MISMO ✳',
    footer: 'Una publicación independiente sobre punk rock.',
    en_version: 'ENGLISH VERSION',
    author_prefix: 'Por ',
    read_time_suffix: ' min lectura',
    tags_label: 'Tags:',
    share_label: 'Compartir:',
    more_reads: 'Más lecturas'
  } : {
    actualidad: 'Latest',
    escena: 'The scene',
    archivo: 'Archive',
    cultura: 'DIY culture',
    skip: 'Skip to content',
    topline1: 'Noise. Ideas. Independence.',
    topline2: 'Argentina · Latin America · Worldwide',
    tagline: 'One scene. A thousand voices. No permission needed.',
    ticker: 'PUNK ROCK ✳ ARGENTINA ✳ LATIN AMERICA ✳ INTERNATIONAL ✳ DO IT YOURSELF ✳',
    footer: 'An independent publication about punk rock.',
    en_version: 'VERSIÓN EN ESPAÑOL',
    author_prefix: 'By ',
    read_time_suffix: ' min read',
    tags_label: 'Tags:',
    share_label: 'Share:',
    more_reads: 'More reads'
  };

  // Generate Schema.org JSON-LD
  const articleSchema = generateArticleSchema(article, lang);
  const breadcrumbSchema = generateBreadcrumbSchema(article, lang);
  const orgSchema = generateOrganizationSchema();
  const jsonLd = [
    renderJsonLd(articleSchema),
    renderJsonLd(breadcrumbSchema),
    renderJsonLd(orgSchema)
  ];

  // Replace all placeholders
  let html = template
    .replace(/{{TITLE}}/g, escapeHtml(data.title))
    .replace(/{{DESCRIPTION}}/g, escapeHtml(data.excerpt))
    .replace(/{{CANONICAL_URL}}/g, url)
    .replace(/{{HREFLANG_ES}}/g, articleUrl(slug, 'es'))
    .replace(/{{HREFLANG_EN}}/g, articleUrl(slug, 'en'))
    .replace(/{{OG_TITLE}}/g, escapeHtml(data.title + ' — SOLO PUNK ROCK'))
    .replace(/{{OG_DESCRIPTION}}/g, escapeHtml(data.excerpt))
    .replace(/{{OG_URL}}/g, url)
    .replace(/{{OG_IMAGE}}/g, 'https://solo-punk-rock.pages.dev/assets/og-default.jpg')
    .replace(/{{TWITTER_TITLE}}/g, escapeHtml(data.title + ' — SOLO PUNK ROCK'))
    .replace(/{{TWITTER_DESCRIPTION}}/g, escapeHtml(data.excerpt))
    .replace(/{{TWITTER_IMAGE}}/g, 'https://solo-punk-rock.pages.dev/assets/og-default.jpg')
    .replace(/{{PUBLISHED_TIME}}/g, publishedDate)
    .replace(/{{MODIFIED_TIME}}/g, modifiedDate)
    .replace(/{{ARTICLE_SECTION}}/g, escapeHtml(category))
    .replace(/{{ARTICLE_TAGS}}/g, escapeHtml(tags.join(', ')))
    .replace(/{{ARTICLE_KICKER}}/g, `${escapeHtml(category)} · ${escapeHtml(tags[0] || '')} · ${escapeHtml(tags[1] || '')}`)
    .replace(/{{ARTICLE_TITLE}}/g, escapeHtml(data.title))
    .replace(/{{PUBLISHED_DATE}}/g, formattedDate)
    .replace(/{{AUTHOR_PREFIX}}/g, navLabels.author_prefix)
    .replace(/{{AUTHOR_NAME}}/g, escapeHtml(data.author))
    .replace(/{{READ_TIME}}/g, `${readTime}${navLabels.read_time_suffix}`)
    .replace(/{{HERO_IMAGE}}/g, data.heroImage)
    .replace(/{{HERO_ALT}}/g, escapeHtml(data.heroAlt))
    .replace(/{{HERO_CREDIT}}/g, escapeHtml(data.heroCredit))
    .replace(/{{ARTICLE_BODY}}/g, data.body)
    .replace(/{{TAGS_LABEL}}/g, navLabels.tags_label)
    .replace(/{{TAGS_HTML}}/g, tagsHtml)
    .replace(/{{SHARE_LABEL}}/g, navLabels.share_label)
    .replace(/{{SHARE_LINKS}}/g, shareLinks)
    .replace(/{{PREV_LINK}}/g, prevLink)
    .replace(/{{NEXT_LINK}}/g, nextLink)
    .replace(/{{RELATED_HTML}}/g, relatedHtml)
    .replace(/{{MORE_READS}}/g, navLabels.more_reads)
    .replace(/{{LANG_SWITCH_URL}}/g, langSwitchUrl)
    .replace(/{{LANG_SWITCH_TEXT}}/g, langSwitchText)
    .replace(/{{LANG_SWITCH_LANG}}/g, langSwitchLang)
    // Navigation placeholders
    .replace(/{{NAV_ACTUALIDAD}}/g, navLabels.actualidad)
    .replace(/{{NAV_ESCENA}}/g, navLabels.escena)
    .replace(/{{NAV_ARCHIVO}}/g, navLabels.archivo)
    .replace(/{{NAV_CULTURA}}/g, navLabels.cultura)
    .replace(/{{SKIP_TEXT}}/g, navLabels.skip)
    .replace(/{{TOPLINE1}}/g, navLabels.topline1)
    .replace(/{{TOPLINE2}}/g, navLabels.topline2)
    .replace(/{{TAGLINE}}/g, navLabels.tagline)
    .replace(/{{TICKER}}/g, navLabels.ticker)
    .replace(/{{FOOTER_TEXT}}/g, navLabels.footer)
    .replace(/{{EN_VERSION}}/g, navLabels.en_version);

  // Inject JSON-LD
  html = injectJsonLd(html, jsonLd);

  // Inject GA4
  html = injectGA4(html);

  return html;
}

// Generate homepage with Schema.org
function renderHomepage(templatePath, lang, articles) {
  const template = readTemplate(templatePath);
  const baseUrl = 'https://solo-punk-rock.pages.dev';
  const url = `${baseUrl}/${lang}/`;
  
  const navLabels = lang === 'es' ? {
    actualidad: 'Actualidad',
    escena: 'Escena',
    archivo: 'Archivo',
    cultura: 'Cultura DIY',
    skip: 'Saltar al contenido',
    topline1: 'Ruido. Ideas. Autogestión.',
    topline2: 'Argentina · Latinoamérica · Mundo',
    tagline: 'Una escena. Miles de voces. Cero permiso.',
    ticker: 'PUNK ROCK ✳ ARGENTINA ✳ LATINOAMÉRICA ✳ INTERNATIONAL ✳ HAZLO TÚ MISMO ✳',
    footer: 'Una publicación independiente sobre punk rock.',
    en_version: 'ENGLISH VERSION'
  } : {
    actualidad: 'Latest',
    escena: 'The scene',
    archivo: 'Archive',
    cultura: 'DIY culture',
    skip: 'Skip to content',
    topline1: 'Noise. Ideas. Independence.',
    topline2: 'Argentina · Latin America · Worldwide',
    tagline: 'One scene. A thousand voices. No permission needed.',
    ticker: 'PUNK ROCK ✳ ARGENTINA ✳ LATIN AMERICA ✳ INTERNATIONAL ✳ DO IT YOURSELF ✳',
    footer: 'An independent publication about punk rock.',
    en_version: 'VERSIÓN EN ESPAÑOL'
  };

  const description = lang === 'es'
    ? 'Punk rock sin fronteras: bandas, discos, historia, escena DIY y cultura punk de Argentina, Latinoamérica y el mundo.'
    : 'Punk rock without borders: bands, records, history, DIY scenes and punk culture from Argentina, Latin America and the world.';

  // Generate JSON-LD for homepage
  const websiteSchema = generateWebSiteSchema(lang);
  const orgSchema = generateOrganizationSchema();
  const jsonLd = [
    renderJsonLd(websiteSchema),
    renderJsonLd(orgSchema)
  ];

  // Build article cards for homepage
  const articleCards = articles.map(a => `
    <article class="article">
      <div class="article-art">${escapeHtml(a[lang].category.charAt(0))}</div>
      <div class="meta">${escapeHtml(a[lang].category)} · ${escapeHtml(a[lang].tags[0] || '')}</div>
      <h3>${escapeHtml(a[lang].title)}</h3>
      <p>${escapeHtml(a[lang].excerpt)}</p>
    </article>
  `).join('');

  let html = template
    .replace(/{{TITLE}}/g, 'SOLO PUNK ROCK — ' + (lang === 'es' ? 'Punk internacional, argentino y latinoamericano' : 'International, Argentine & Latin American Punk'))
    .replace(/{{DESCRIPTION}}/g, escapeHtml(description))
    .replace(/{{CANONICAL_URL}}/g, url)
    .replace(/{{HREFLANG_ES}}/g, `${baseUrl}/es/`)
    .replace(/{{HREFLANG_EN}}/g, `${baseUrl}/en/`)
    .replace(/{{OG_TITLE}}/g, escapeHtml('SOLO PUNK ROCK'))
    .replace(/{{OG_DESCRIPTION}}/g, escapeHtml(description))
    .replace(/{{OG_URL}}/g, url)
    .replace(/{{OG_IMAGE}}/g, 'https://solo-punk-rock.pages.dev/assets/og-default.jpg')
    .replace(/{{TWITTER_TITLE}}/g, escapeHtml('SOLO PUNK ROCK'))
    .replace(/{{TWITTER_DESCRIPTION}}/g, escapeHtml(description))
    .replace(/{{TWITTER_IMAGE}}/g, 'https://solo-punk-rock.pages.dev/assets/og-default.jpg')
    .replace(/{{ARTICLE_CARDS}}/g, articleCards)
    // Navigation placeholders
    .replace(/{{NAV_ACTUALIDAD}}/g, navLabels.actualidad)
    .replace(/{{NAV_ESCENA}}/g, navLabels.escena)
    .replace(/{{NAV_ARCHIVO}}/g, navLabels.archivo)
    .replace(/{{NAV_CULTURA}}/g, navLabels.cultura)
    .replace(/{{SKIP_TEXT}}/g, navLabels.skip)
    .replace(/{{TOPLINE1}}/g, navLabels.topline1)
    .replace(/{{TOPLINE2}}/g, navLabels.topline2)
    .replace(/{{TAGLINE}}/g, navLabels.tagline)
    .replace(/{{TICKER}}/g, navLabels.ticker)
    .replace(/{{FOOTER_TEXT}}/g, navLabels.footer)
    .replace(/{{EN_VERSION}}/g, navLabels.en_version);

  // Inject JSON-LD
  html = injectJsonLd(html, jsonLd);

  // Inject GA4
  html = injectGA4(html);

  return html;
}

// Generate sitemap
function generateSitemap(articles) {
  const baseUrl = 'https://solo-punk-rock.pages.dev';
  const urls = [
    { loc: `${baseUrl}/es/`, alternates: { es: `${baseUrl}/es/`, en: `${baseUrl}/en/` } },
    { loc: `${baseUrl}/en/`, alternates: { es: `${baseUrl}/es/`, en: `${baseUrl}/en/` } }
  ];

  articles.forEach(article => {
    urls.push({
      loc: articleUrl(article.slug, 'es'),
      alternates: { es: articleUrl(article.slug, 'es'), en: articleUrl(article.slug, 'en') },
      lastmod: article.es.modified.split('T')[0]
    });
    urls.push({
      loc: articleUrl(article.slug, 'en'),
      alternates: { es: articleUrl(article.slug, 'es'), en: articleUrl(article.slug, 'en') },
      lastmod: article.en.modified.split('T')[0]
    });
  });

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n';

  urls.forEach(u => {
    xml += `  <url>\n`;
    xml += `    <loc>${u.loc}</loc>\n`;
    if (u.lastmod) xml += `    <lastmod>${u.lastmod}</lastmod>\n`;
    xml += `    <xhtml:link rel="alternate" hreflang="es" href="${u.alternates.es}"/>\n`;
    xml += `    <xhtml:link rel="alternate" hreflang="en" href="${u.alternates.en}"/>\n`;
    xml += `  </url>\n`;
  });

  xml += '</urlset>\n';
  return xml;
}

// Main build function
async function build() {
  console.log('🏗️  SOLO PUNK ROCK - Building articles...');

  // Read content
  const content = JSON.parse(fs.readFileSync(CONTENT_FILE, 'utf-8'));
  const articles = content.articles;

  // Read templates
  const templateEs = readTemplate(TEMPLATE_ES);
  const templateEn = readTemplate(TEMPLATE_EN);

  // Ensure output directories exist
  if (!fs.existsSync(OUTPUT_DIR_ES)) fs.mkdirSync(OUTPUT_DIR_ES, { recursive: true });
  if (!fs.existsSync(OUTPUT_DIR_EN)) fs.mkdirSync(OUTPUT_DIR_EN, { recursive: true });

  // Generate each article
  articles.forEach((article, index) => {
    const slug = article.slug;

    // Spanish version
    const htmlEs = renderArticle(templateEs, article, 'es', articles, index);
    const outDirEs = path.join(OUTPUT_DIR_ES, slug);
    if (!fs.existsSync(outDirEs)) fs.mkdirSync(outDirEs, { recursive: true });
    fs.writeFileSync(path.join(outDirEs, 'index.html'), htmlEs);

    // English version
    const htmlEn = renderArticle(templateEn, article, 'en', articles, index);
    const outDirEn = path.join(OUTPUT_DIR_EN, slug);
    if (!fs.existsSync(outDirEn)) fs.mkdirSync(outDirEn, { recursive: true });
    fs.writeFileSync(path.join(outDirEn, 'index.html'), htmlEn);

    console.log(`  ✅ ${slug} (es + en)`);
  });

  // Generate homepages
  const homeEs = renderHomepage(HOME_ES, 'es', articles);
  fs.writeFileSync(path.join(__dirname, '../es/index.html'), homeEs);
  console.log(`  ✅ /es/index.html`);

  const homeEn = renderHomepage(HOME_EN, 'en', articles);
  fs.writeFileSync(path.join(__dirname, '../en/index.html'), homeEn);
  console.log(`  ✅ /en/index.html`);

  // Generate root index (redirect)
  const rootIndex = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="0;url=/es/">
  <link rel="canonical" href="/es/">
  <title>SOLO PUNK ROCK</title>
</head>
<body>
  <p>Entrando a <a href="/es/">SOLO PUNK ROCK</a>…</p>
</body>
</html>`;
  fs.writeFileSync(ROOT_INDEX, rootIndex);
  console.log(`  ✅ /index.html (redirect)`);

  // Generate sitemap
  const sitemap = generateSitemap(articles);
  fs.writeFileSync(SITEMAP_FILE, sitemap);
  const urlCount = 2 + articles.length * 2; // home pages + article pages (es + en)
  console.log(`  ✅ sitemap.xml updated with ${urlCount} URLs`);

  console.log('\n🎉 Build complete!');
  console.log(`   Articles generated: ${articles.length} × 2 languages`);
  console.log(`   Output: /es/articulo/*/ and /en/articulo/*/`);
}

// Run
build().catch(err => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});