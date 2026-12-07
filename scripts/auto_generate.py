#!/usr/bin/env python3
"""
SOLO PUNK ROCK - Generador Automático de Artículos con IA Local (Ollama)
=======================================================================

Uso:
    python scripts/auto_generate.py --topic "punk argentino 2024" --lang es
    python scripts/auto_generate.py --rss
    python scripts/auto_generate.py --interactive

Requisitos:
    - Ollama corriendo localmente (ollama serve)
    - Modelo qwen2.5:3b descargado (ollama pull qwen2.5:3b)
    - requests, feedparser, beautifulsoup4, lxml

Instalación deps:
    pip install requests feedparser beautifulsoup4 lxml
"""

import json
import sys
import os
import argparse
import re
import hashlib
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Any
from urllib.parse import urljoin, urlparse

import requests
import feedparser
from bs4 import BeautifulSoup

# ============================================================
# CONFIGURACIÓN
# ============================================================

OLLAMA_URL = "http://localhost:11434"
MODEL = "qwen2.5:3b"
CONTENT_FILE = Path(__file__).parent.parent / "content" / "articles.json"
DRAFTS_DIR = Path(__file__).parent.parent / "content" / "drafts"
MAX_TOKENS = 2000
TEMPERATURE = 0.7

# Fuentes RSS conocidas de punk (español e inglés)
PUNK_RSS_SOURCES = {
    "es": [
        "https://www.punkrock.es/feed/",
        "https://www.rock.com.ar/rss.xml",
        "https://www.rollingstone.com.ar/rss/musica.xml",
        "https://www.pagina12.com.ar/rss/secciones/espectaculos",
    ],
    "en": [
        "https://www.punknews.org/rss.xml",
        "https://www.maximumrocknroll.com/feed/",
        "https://www.brooklynvegan.com/category/punk/feed/",
        "https://pitchfork.com/rss/tag/punk/",
        "https://www.stereogum.com/category/punk/feed/",
    ]
}

# Sitios web para scraping directo (secciones punk)
PUNK_WEB_SOURCES = {
    "es": [
        "https://www.punkrock.es/",
        "https://www.rock.com.ar/",
        "https://www.pagina12.com.ar/secciones/espectaculos",
    ],
    "en": [
        "https://www.punknews.org/",
        "https://www.maximumrocknroll.com/",
        "https://www.brooklynvegan.com/category/punk/",
    ]
}

# Categorías válidas para artículos
VALID_CATEGORIES = {
    "es": ["Actualidad", "Escena", "Archivo", "Cultura DIY", "Entrevista", "Reseña"],
    "en": ["Latest", "The Scene", "Archive", "DIY Culture", "Interview", "Review"]
}

# ============================================================
# UTILIDADES
# ============================================================

def slugify(text: str) -> str:
    """Convierte texto a slug URL-friendly."""
    text = text.lower().strip()
    text = re.sub(r'[^\w\s-]', '', text, flags=re.UNICODE)
    text = re.sub(r'[\s_-]+', '-', text)
    text = re.sub(r'^-+|-+$', '', text)
    return text[:80]

def now_iso() -> str:
    """Timestamp ISO 8601 con zona horaria Argentina (-03:00)."""
    return datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds')

def read_articles() -> Dict:
    """Lee el archivo articles.json actual."""
    if CONTENT_FILE.exists():
        with open(CONTENT_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    return {"articles": []}

def save_articles(data: Dict) -> None:
    """Guarda articles.json con indentación."""
    with open(CONTENT_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

def save_draft(article: Dict, lang: str) -> Path:
    """Guarda un borrador en content/drafts/ para revisión."""
    DRAFTS_DIR.mkdir(parents=True, exist_ok=True)
    slug = article["slug"]
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"{timestamp}_{slug}_{lang}.json"
    filepath = DRAFTS_DIR / filename
    with open(filepath, 'w', encoding='utf-8') as f:
        json.dump(article, f, ensure_ascii=False, indent=2)
    return filepath

def load_draft(filepath: Path) -> Dict:
    """Carga un borrador desde archivo."""
    with open(filepath, 'r', encoding='utf-8') as f:
        return json.load(f)

def list_drafts() -> List[Path]:
    """Lista todos los borradores pendientes."""
    if not DRAFTS_DIR.exists():
        return []
    return sorted(DRAFTS_DIR.glob("*.json"), reverse=True)

# ============================================================
# OLLAMA INTEGRATION
# ============================================================

def ollama_generate(prompt: str, system: str = "", max_tokens: int = MAX_TOKENS, temp: float = TEMPERATURE) -> str:
    """Llama a Ollama local para generar texto."""
    payload = {
        "model": MODEL,
        "prompt": prompt,
        "system": system,
        "stream": False,
        "options": {
            "num_predict": max_tokens,
            "temperature": temp,
            "top_p": 0.9,
            "stop": ["```json", "```"]
        }
    }
    try:
        # Timeout más largo para modelos locales (3-5 min para 3B params en CPU/iGPU)
        resp = requests.post(f"{OLLAMA_URL}/api/generate", json=payload, timeout=300)
        resp.raise_for_status()
        return resp.json().get("response", "").strip()
    except requests.exceptions.ConnectionError:
        print("❌ Error: No se puede conectar a Ollama. ¿Está corriendo? (ollama serve)")
        sys.exit(1)
    except Exception as e:
        print(f"❌ Error Ollama: {e}")
        sys.exit(1)

def ollama_chat(messages: List[Dict], max_tokens: int = MAX_TOKENS, temp: float = TEMPERATURE) -> str:
    """Llama a Ollama chat endpoint."""
    payload = {
        "model": MODEL,
        "messages": messages,
        "stream": False,
        "options": {
            "num_predict": max_tokens,
            "temperature": temp,
            "top_p": 0.9
        }
    }
    try:
        resp = requests.post(f"{OLLAMA_URL}/api/chat", json=payload, timeout=300)
        resp.raise_for_status()
        return resp.json().get("message", {}).get("content", "").strip()
    except requests.exceptions.ConnectionError:
        print("❌ Error: No se puede conectar a Ollama. ¿Está corriendo? (ollama serve)")
        sys.exit(1)
    except Exception as e:
        print(f"❌ Error Ollama: {e}")
        sys.exit(1)

# ============================================================
# EXTRACCIÓN DE FUENTES
# ============================================================

def fetch_rss_entries(lang: str, limit: int = 10) -> List[Dict]:
    """Obtiene entradas de feeds RSS de punk."""
    entries = []
    for url in PUNK_RSS_SOURCES.get(lang, []):
        try:
            feed = feedparser.parse(url)
            for entry in feed.entries[:limit]:
                entries.append({
                    "title": entry.get("title", ""),
                    "link": entry.get("link", ""),
                    "summary": entry.get("summary", entry.get("description", "")),
                    "published": entry.get("published", ""),
                    "source": url
                })
        except Exception as e:
            print(f"⚠️  Error RSS {url}: {e}")
    return entries

def fetch_web_content(url: str) -> Optional[str]:
    """Extrae texto principal de una página web."""
    try:
        headers = {"User-Agent": "Mozilla/5.0 (compatible; SOLO-PUNK-ROCK-Bot/1.0)"}
        resp = requests.get(url, headers=headers, timeout=15)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.content, 'html.parser')
        
        # Remover scripts, styles, nav, footer
        for tag in soup(['script', 'style', 'nav', 'footer', 'header', 'aside', 'iframe']):
            tag.decompose()
        
        # Buscar contenido principal
        main = soup.find('main') or soup.find('article') or soup.find('div', class_=re.compile(r'(content|post|article|entry)'))
        if main:
            text = main.get_text(separator=' ', strip=True)
        else:
            text = soup.get_text(separator=' ', strip=True)
        
        return re.sub(r'\s+', ' ', text)[:5000]
    except Exception as e:
        print(f"⚠️  Error scraping {url}: {e}")
        return None

def search_web_punk(query: str, lang: str, max_results: int = 5) -> List[Dict]:
    """Busca noticias punk usando DuckDuckGo HTML (sin API key)."""
    # Usamos DuckDuckGo lite para evitar JS
    url = "https://lite.duckduckgo.com/lite/"
    params = {"q": f"{query} punk rock {lang}"}
    headers = {"User-Agent": "Mozilla/5.0"}
    try:
        resp = requests.post(url, data=params, headers=headers, timeout=15)
        soup = BeautifulSoup(resp.content, 'html.parser')
        results = []
        for link in soup.find_all('a'):
            href = link.get('href')
            title = link.get_text(strip=True)
            if href and title and len(title) > 10:
                results.append({"title": title, "url": href})
                if len(results) >= max_results:
                    break
        return results
    except Exception as e:
        print(f"⚠️  Error búsqueda web: {e}")
        return []

# ============================================================
# GENERACIÓN DE ARTÍCULOS CON IA
# ============================================================

SYSTEM_PROMPT_ES = """Eres un editor especializado en punk rock para la revista digital "SOLO PUNK ROCK".
Escribes artículos originales, informativos y con valor real para la escena punk.
NO generas contenido genérico, clickbait ni relleno. Cada artículo debe aportar:
- Datos concretos (nombres, fechas, lugares, sellos, bandas)
- Contexto histórico y cultural
- Perspectiva desde la escena DIY/underground
- Respeto por la cultura independiente y el crédito a fuentes

Formato de salida: SOLO JSON válido con esta estructura exacta:
{
  "slug": "slug-url-amigable",
  "es": {
    "title": "Título atractivo y descriptivo",
    "excerpt": "Resumen de 1-2 líneas para SEO y redes (máx 160 chars)",
    "category": "Actualidad|Escena|Archivo|Cultura DIY|Entrevista|Reseña",
    "tags": ["tag1", "tag2", "tag3", "tag4"],
    "author": "SOLO PUNK ROCK",
    "published": "2026-01-15T10:00:00-03:00",
    "modified": "2026-01-15T10:00:00-03:00",
    "readTime": 8,
    "heroImage": "/assets/articles/nombre-imagen.jpg",
    "heroAlt": "Descripción accesible de la imagen",
    "heroCredit": "Crédito fotógrafo/fuente",
    "body": "<p class=\"lead\">Lead...</p>\\n\\n<h2>Subtítulo</h2>\\n<p>Contenido...</p>\\n\\n<blockquote>\\n\"Cita real\"\\n<cite>— Nombre, contexto</cite>\\n</blockquote>\\n\\n<h2>Otro subtítulo</h2>\\n<p>Más contenido...</p>\\n\\n<ul>\\n<li>Punto 1</li>\\n<li>Punto 2</li>\\n</ul>\\n\\n<h2>Referencias</h2>\\n<p>Enlaces a Bandcamp, Discogs, sellos, fanzines...</p>"
  }
}"""

SYSTEM_PROMPT_EN = """You are a specialized punk rock editor for the digital magazine "SOLO PUNK ROCK".
You write original, informative articles with real value for the punk scene.
NO generic content, clickbait, or filler. Each article must provide:
- Concrete data (names, dates, places, labels, bands)
- Historical and cultural context
- Perspective from the DIY/underground scene
- Respect for independent culture and proper source credit

Output format: ONLY valid JSON with this exact structure:
{
  "slug": "url-friendly-slug",
  "en": {
    "title": "Attractive descriptive title",
    "excerpt": "1-2 line summary for SEO/social (max 160 chars)",
    "category": "Latest|The Scene|Archive|DIY Culture|Interview|Review",
    "tags": ["tag1", "tag2", "tag3", "tag4"],
    "author": "SOLO PUNK ROCK",
    "published": "2026-01-15T10:00:00-03:00",
    "modified": "2026-01-15T10:00:00-03:00",
    "readTime": 8,
    "heroImage": "/assets/articles/image-name.jpg",
    "heroAlt": "Accessible image description",
    "heroCredit": "Photographer/source credit",
    "body": "<p class=\"lead\">Lead...</p>\\n\\n<h2>Subtitle</h2>\\n<p>Content...</p>\\n\\n<blockquote>\\n\"Real quote\"\\n<cite>— Name, context</cite>\\n</blockquote>\\n\\n<h2>Another subtitle</h2>\\n<p>More content...</p>\\n\\n<ul>\\n<li>Point 1</li>\\n<li>Point 2</li>\\n</ul>\\n\\n<h2>References</h2>\\n<p>Links to Bandcamp, Discogs, labels, fanzines...</p>"
  }
}"""

def build_generation_prompt(topic: str, source_info: str, lang: str) -> str:
    """Construye el prompt para generar el artículo."""
    if lang == "es":
        return f"""TEMA: {topic}

FUENTES DISPONIBLES (úsalas como base, NO inventes):
{source_info}

Genera un artículo ORIGINAL en español para SOLO PUNK ROCK.

REGLAS OBLIGATORIAS:
1. SOLO JSON válido. Sin markdown, sin texto extra, sin comillas triples.
2. Escapea comillas: \\" | Saltos de línea: \\n | Una sola línea el body.
3. BASÁTE EN LAS FUENTES. Si no hay dato confirmado, NO LO INVENTES.
4. NUNCA inventes: fechas futuras, venues falsos, bandas que no tocan ahí, giras imaginarias.
5. Cita real: solo si la fuente la proporciona textualmente.
6. Slug: único, descriptivo, máx 80 chars, solo letras/números/guiones.
7. Categoría: EXACTAMENTE una de [Actualidad, Escena, Archivo, Cultura DIY, Entrevista, Reseña].
8. Tags: 3-5, relevantes, minúsculas.
9. readTime: palabras_aprox / 200 (mín 3).
10. heroImage: ruta /assets/articles/... (placeholder si no hay imagen real).

ESTRUCTURA JSON (copia exacta, rellena valores):
{{
  "slug": "slug-unico-descriptivo",
  "es": {{
    "title": "Título real y específico",
    "excerpt": "Resumen 1-2 líneas, máx 160 chars",
    "category": "Escena",
    "tags": ["tag1", "tag2", "tag3"],
    "author": "SOLO PUNK ROCK",
    "published": "2026-01-15T10:00:00-03:00",
    "modified": "2026-01-15T10:00:00-03:00",
    "readTime": 6,
    "heroImage": "/assets/articles/placeholder.jpg",
    "heroAlt": "Descripción accesible",
    "heroCredit": "Fuente o Archivo SOLO PUNK ROCK",
    "body": "<p class=\\"lead\\">Lead basado en hechos...</p>\\n\\n<h2>Subtítulo real</h2>\\n<p>Hechos verificables de las fuentes...</p>\\n\\n<blockquote>\\n\\"Cita textual de la fuente\\"\\n<cite>— Nombre real, contexto</cite>\\n</blockquote>\\n\\n<h2>Otro subtítulo</h2>\\n<p>Más hechos, enlaces reales a Bandcamp/Discogs/sellos...</p>"
  }}
}}"""
    else:
        return f"""TOPIC: {topic}

AVAILABLE SOURCES (use as basis, DO NOT invent):
{source_info}

Generate an ORIGINAL article in English for SOLO PUNK ROCK.

MANDATORY RULES:
1. ONLY valid JSON. No markdown, no extra text, no triple quotes.
2. Escape quotes: \\" | Newlines: \\n | Body as single line.
3. BASE ON SOURCES. If no confirmed data, DO NOT INVENT.
4. NEVER invent: future dates, fake venues, bands not playing there, imaginary tours.
5. Real quote: only if source provides it verbatim.
6. Slug: unique, descriptive, max 80 chars, alphanumeric/hyphens only.
7. Category: EXACTLY one of [Latest, The Scene, Archive, DIY Culture, Interview, Review].
8. Tags: 3-5, relevant, lowercase.
9. readTime: approx_words / 200 (min 3).
10. heroImage: path /assets/articles/... (placeholder if no real image).

JSON STRUCTURE (copy exactly, fill values):
{{
  "slug": "unique-descriptive-slug",
  "en": {{
    "title": "Real specific title",
    "excerpt": "1-2 line summary, max 160 chars",
    "category": "The Scene",
    "tags": ["tag1", "tag2", "tag3"],
    "author": "SOLO PUNK ROCK",
    "published": "2026-01-15T10:00:00-03:00",
    "modified": "2026-01-15T10:00:00-03:00",
    "readTime": 6,
    "heroImage": "/assets/articles/placeholder.jpg",
    "heroAlt": "Accessible description",
    "heroCredit": "Source or SOLO PUNK ROCK Archive",
    "body": "<p class=\\"lead\\">Lead based on facts...</p>\\n\\n<h2>Real subtitle</h2>\\n<p>Verifiable facts from sources...</p>\\n\\n<blockquote>\\n\\"Verbatim quote from source\\"\\n<cite>— Real name, context</cite>\\n</blockquote>\\n\\n<h2>Another subtitle</h2>\\n<p>More facts, real links to Bandcamp/Discogs/labels...</p>"
  }}
}}"""

def generate_article_draft(topic: str, source_info: str, lang: str) -> Optional[Dict]:
    """Genera un borrador de artículo usando Ollama."""
    system = SYSTEM_PROMPT_ES if lang == "es" else SYSTEM_PROMPT_EN
    prompt = build_generation_prompt(topic, source_info, lang)
    
    print(f"🤖 Generando artículo ({lang})... ", end="", flush=True)
    response = ollama_generate(prompt, system=system, max_tokens=3000, temp=0.7)
    
    # Extraer JSON de la respuesta (a veces el modelo añade texto extra)
    json_match = re.search(r'\{.*\}', response, re.DOTALL)
    if not json_match:
        print("❌ No se encontró JSON válido en respuesta")
        return None
    
    try:
        article = json.loads(json_match.group())
        # Validar estructura mínima
        required = ["slug", lang]
        for r in required:
            if r not in article:
                print(f"❌ Falta campo requerido: {r}")
                return None
        
        # Añadir campos faltantes con defaults
        article[lang].setdefault("author", "SOLO PUNK ROCK")
        article[lang].setdefault("published", now_iso())
        article[lang].setdefault("modified", now_iso())
        article[lang].setdefault("readTime", max(3, len(article[lang].get("body", "")) // 1000))
        
        print("✅")
        return article
    except json.JSONDecodeError as e:
        print(f"❌ JSON inválido: {e}")
        return None

def translate_article(article: Dict, source_lang: str, target_lang: str) -> Optional[Dict]:
    """Traduce un artículo existente al otro idioma usando Ollama."""
    source_data = article[source_lang]
    
    # Prompt ultra-estricto para traducción
    prompt = f"""Translate this punk rock article to {'English' if target_lang == 'en' else 'Spanish'}.

RULES:
- Output ONLY valid JSON object (no markdown, no extra text)
- Keep HTML structure exactly (tags, attributes, entities)
- Translate visible text only, keep URLs, slugs, tag names as-is
- Escape quotes as \\", newlines as \\n
- Single line JSON output
- No comments

SOURCE ({source_lang}):
{json.dumps(source_data, ensure_ascii=False, separators=(',', ':'))}"""
    
    system = SYSTEM_PROMPT_EN if target_lang == "en" else SYSTEM_PROMPT_ES
    print(f"🌐 Traduciendo a {target_lang}... ", end="", flush=True)
    response = ollama_generate(prompt, system=system, max_tokens=3000, temp=0.3)
    
    json_match = re.search(r'\{.*\}', response, re.DOTALL)
    if not json_match:
        print("❌ No se encontró JSON válido")
        return None
    
    try:
        translated = json.loads(json_match.group())
        article[target_lang] = translated
        print("✅")
        return article
    except json.JSONDecodeError as e:
        print(f"❌ JSON inválido en traducción: {e}")
        # Debug: guardar respuesta para inspección
        debug_file = DRAFTS_DIR / f"translation_error_{target_lang}.txt"
        DRAFTS_DIR.mkdir(parents=True, exist_ok=True)
        with open(debug_file, 'w', encoding='utf-8') as f:
            f.write(response)
        print(f"   Respuesta guardada en {debug_file}")
        return None

# ============================================================
# FLUJO PRINCIPAL
# ============================================================

def generate_from_topic(topic: str, lang: str, auto_translate: bool = True) -> Optional[Dict]:
    """Genera artículo a partir de un tema, buscando fuentes primero."""
    print(f"\n🔍 Buscando fuentes para: '{topic}' ({lang})")
    
    # 1. Buscar en RSS
    rss_entries = fetch_rss_entries(lang, limit=5)
    rss_text = "\n".join([f"- {e['title']}: {e['summary'][:200]}" for e in rss_entries[:3]])
    
    # 2. Buscar en web
    web_results = search_web_punk(topic, lang, max_results=3)
    web_text = "\n".join([f"- {r['title']}: {r['url']}" for r in web_results])
    
    source_info = f"RSS reciente:\n{rss_text}\n\nBúsqueda web:\n{web_text}"
    
    # 3. Generar borrador
    article = generate_article_draft(topic, source_info, lang)
    if not article:
        return None
    
    # 4. Traducir si se pide
    if auto_translate:
        target = "en" if lang == "es" else "es"
        article = translate_article(article, lang, target)
        if not article:
            return None
    
    return article

def generate_from_rss(lang: str, max_articles: int = 3) -> List[Dict]:
    """Genera artículos a partir de entradas RSS recientes."""
    entries = fetch_rss_entries(lang, limit=10)
    articles = []
    
    for entry in entries[:max_articles]:
        topic = entry['title']
        source_info = f"Fuente RSS: {entry['link']}\nTítulo: {entry['title']}\nResumen: {entry['summary'][:500]}"
        
        article = generate_article_draft(topic, source_info, lang)
        if article:
            # Traducir
            target = "en" if lang == "es" else "es"
            article = translate_article(article, lang, target)
            if article:
                articles.append(article)
    
    return articles

def interactive_mode():
    """Modo interactivo para generar y revisar artículos."""
    print("\n" + "="*60)
    print("  SOLO PUNK ROCK - Generador Automático (Modo Interactivo)")
    print("="*60)
    print("Comandos: tema | rss | drafts | approve <n> | reject <n> | salir")
    
    while True:
        try:
            cmd = input("\n🤘 > ").strip()
            
            if cmd in ("salir", "exit", "quit", "q"):
                break
            
            elif cmd == "drafts":
                drafts = list_drafts()
                if not drafts:
                    print("📭 No hay borradores pendientes")
                else:
                    print(f"\n📋 {len(drafts)} borradores pendientes:")
                    for i, d in enumerate(drafts):
                        data = load_draft(d)
                        title = data.get('es', {}).get('title') or data.get('en', {}).get('title', 'Sin título')
                        lang = 'es' if 'es' in data else 'en'
                        print(f"  [{i}] {title} ({lang}) - {d.name}")
            
            elif cmd.startswith("approve "):
                idx = int(cmd.split()[1])
                drafts = list_drafts()
                if 0 <= idx < len(drafts):
                    draft = load_draft(drafts[idx])
                    approve_draft(draft)
                    drafts[idx].unlink()  # Borrar borrador aprobado
                else:
                    print("❌ Índice inválido")
            
            elif cmd.startswith("reject "):
                idx = int(cmd.split()[1])
                drafts = list_drafts()
                if 0 <= idx < len(drafts):
                    drafts[idx].unlink()
                    print("🗑️ Borrador rechazado y eliminado")
                else:
                    print("❌ Índice inválido")
            
            elif cmd == "rss":
                lang = input("Idioma (es/en) [es]: ").strip() or "es"
                max_a = int(input("Máx artículos [3]: ").strip() or "3")
                articles = generate_from_rss(lang, max_a)
                for a in articles:
                    save_draft(a, 'es' if 'es' in a else 'en')
                print(f"💾 {len(articles)} borradores guardados. Usa 'drafts' para verlos.")
            
            else:
                # Tratar como tema
                topic = cmd
                lang = input("Idioma principal (es/en) [es]: ").strip() or "es"
                article = generate_from_topic(topic, lang)
                if article:
                    save_draft(article, lang)
                    print(f"💾 Borrador guardado. Usa 'drafts' para verlo y 'approve 0' para publicar.")
        
        except KeyboardInterrupt:
            print("\n👋 Saliendo...")
            break
        except Exception as e:
            print(f"❌ Error: {e}")

def approve_draft(article: Dict) -> bool:
    """Aprueba un borrador y lo añade a articles.json."""
    # Verificar slug único
    data = read_articles()
    slug = article["slug"]
    if any(a["slug"] == slug for a in data["articles"]):
        print(f"❌ Slug ya existe: {slug}")
        return False
    
    # Añadir al inicio (más reciente primero)
    data["articles"].insert(0, article)
    save_articles(data)
    print(f"✅ Artículo publicado: {slug}")
    
    # Regenerar HTML
    print("🔨 Regenerando sitio...")
    os.system("node scripts/build.js")
    return True

def main():
    parser = argparse.ArgumentParser(description="SOLO PUNK ROCK - Generador automático con Ollama")
    parser.add_argument("--topic", "-t", help="Tema para generar artículo")
    parser.add_argument("--lang", "-l", default="es", choices=["es", "en"], help="Idioma principal")
    parser.add_argument("--rss", action="store_true", help="Generar desde feeds RSS")
    parser.add_argument("--max", type=int, default=3, help="Máx artículos (modo RSS)")
    parser.add_argument("--interactive", "-i", action="store_true", help="Modo interactivo")
    parser.add_argument("--list-drafts", action="store_true", help="Listar borradores pendientes")
    parser.add_argument("--approve", type=int, help="Aprobar borrador por índice")
    parser.add_argument("--translate", help="Traducir artículo existente (dar slug)")
    
    args = parser.parse_args()
    
    # Verificar Ollama
    try:
        requests.get(f"{OLLAMA_URL}/api/tags", timeout=5)
    except:
        print("❌ Ollama no responde en http://localhost:11434")
        print("   Ejecuta: ollama serve")
        print("   Y asegúrate de tener el modelo: ollama pull qwen2.5:3b")
        sys.exit(1)
    
    if args.interactive:
        interactive_mode()
        return
    
    if args.list_drafts:
        drafts = list_drafts()
        if not drafts:
            print("📭 No hay borradores")
        else:
            for i, d in enumerate(drafts):
                data = load_draft(d)
                title = data.get('es', {}).get('title') or data.get('en', {}).get('title', 'Sin título')
                print(f"  [{i}] {title} - {d.name}")
        return
    
    if args.approve is not None:
        drafts = list_drafts()
        if 0 <= args.approve < len(drafts):
            draft = load_draft(drafts[args.approve])
            if approve_draft(draft):
                drafts[args.approve].unlink()
        else:
            print("❌ Índice inválido")
        return
    
    if args.translate:
        data = read_articles()
        article = next((a for a in data["articles"] if a["slug"] == args.translate), None)
        if not article:
            print(f"❌ Artículo no encontrado: {args.translate}")
            return
        target = "en" if "es" in article and "en" not in article else "es"
        article = translate_article(article, "es" if target == "en" else "en", target)
        if article:
            save_articles(data)
            print("✅ Traducción completada y guardada")
            os.system("node scripts/build.js")
        return
    
    if args.rss:
        articles = generate_from_rss(args.lang, args.max)
        for a in articles:
            save_draft(a, args.lang)
        print(f"\n💾 {len(articles)} borradores guardados en content/drafts/")
        print("   Revisa con: python scripts/auto_generate.py --list-drafts")
        print("   Aprueba con: python scripts/auto_generate.py --approve 0")
        return
    
    if args.topic:
        article = generate_from_topic(args.topic, args.lang)
        if article:
            save_draft(article, args.lang)
            print(f"\n💾 Borrador guardado. Revisa con --list-drafts y aprueba con --approve")
        return
    
    # Sin args -> modo interactivo
    interactive_mode()

if __name__ == "__main__":
    main()