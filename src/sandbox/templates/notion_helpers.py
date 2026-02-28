"""
notion_helpers.py — Utilitaires Notion pour les scripts sandbox.
Disponible dans tous les scripts Python via : from notion_helpers import ...

NOTION_API_KEY est injecté automatiquement via les variables d'environnement.
"""

import os
import json
import urllib.request
import urllib.error

NOTION_API_KEY = os.environ.get("NOTION_API_KEY", "")
NOTION_VERSION = "2022-06-28"


def _notion_headers():
    return {
        "Authorization": f"Bearer {NOTION_API_KEY}",
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
    }


def notion_get(url: str) -> dict:
    """GET sur l'API Notion, retourne le JSON parsé."""
    req = urllib.request.Request(url, headers=_notion_headers())
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read())


def notion_post(url: str, payload: dict) -> dict:
    """POST sur l'API Notion, retourne le JSON parsé."""
    data = json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, headers=_notion_headers(), method="POST")
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read())


def notion_patch(url: str, payload: dict) -> dict:
    """PATCH sur l'API Notion, retourne le JSON parsé."""
    data = json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, headers=_notion_headers(), method="PATCH")
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read())


# ─── Fichiers ────────────────────────────────────────────────────────────────

def get_fresh_file_url(block_id: str) -> tuple[str, str]:
    """
    Récupère une URL S3 fraîche pour un bloc fichier/PDF Notion.
    Les URLs Notion expirent ~1h — toujours appeler cette fonction au moment
    de l'exécution, jamais stocker l'URL.

    Retourne (url, filename).
    """
    block = notion_get(f"https://api.notion.com/v1/blocks/{block_id}")
    btype = block.get("type", "")

    file_data = block.get(btype, {})

    # Notion stocke les fichiers uploadés sous .file.url, les externes sous .external.url
    if "file" in file_data:
        url = file_data["file"]["url"]
    elif "external" in file_data:
        url = file_data["external"]["url"]
    else:
        raise ValueError(f"Bloc {block_id} de type '{btype}' ne contient pas de fichier")

    # Nom du fichier
    name = file_data.get("name", f"{btype}_{block_id}.bin")
    return url, name


def download_notion_file(block_id: str, dest_path: str) -> str:
    """
    Télécharge un fichier Notion (PDF, image, etc.) vers dest_path.
    Récupère une URL fraîche à chaque appel.

    Retourne dest_path.
    """
    url, name = get_fresh_file_url(block_id)
    urllib.request.urlretrieve(url, dest_path)
    return dest_path


def list_page_files(page_id: str) -> list[dict]:
    """
    Liste tous les blocs fichiers/PDF d'une page Notion.
    Retourne une liste de dicts : {block_id, type, name, url_fresh}
    """
    result = notion_get(f"https://api.notion.com/v1/blocks/{page_id}/children?page_size=100")
    files = []
    for block in result.get("results", []):
        btype = block.get("type", "")
        if btype not in ("file", "pdf", "image", "video", "audio"):
            continue
        file_data = block.get(btype, {})
        url = file_data.get("file", {}).get("url") or file_data.get("external", {}).get("url", "")
        name = file_data.get("name", f"{btype}.bin")
        files.append({
            "block_id": block["id"],
            "type": btype,
            "name": name,
            "url_fresh": url,
        })
    return files


# ─── Pages et recherche ──────────────────────────────────────────────────────

def search_pages(query: str, limit: int = 10) -> list[dict]:
    """
    Recherche des pages Notion par titre.
    Retourne une liste de dicts : {id, title, url}
    """
    payload = {
        "query": query,
        "filter": {"value": "page", "property": "object"},
        "page_size": limit,
    }
    result = notion_post("https://api.notion.com/v1/search", payload)
    pages = []
    for r in result.get("results", []):
        title = _extract_title(r)
        pages.append({"id": r["id"], "title": title, "url": r.get("url", "")})
    return pages


def get_page_text(page_id: str, max_depth: int = 2) -> str:
    """
    Extrait le texte lisible d'une page Notion (blocs récursifs jusqu'à max_depth).
    Retourne une string multi-lignes.
    """
    lines = []
    _collect_text(page_id, lines, depth=0, max_depth=max_depth)
    return "\n".join(lines)


def _collect_text(block_id: str, lines: list, depth: int, max_depth: int):
    result = notion_get(f"https://api.notion.com/v1/blocks/{block_id}/children?page_size=100")
    for block in result.get("results", []):
        btype = block.get("type", "")
        block_data = block.get(btype, {})
        text = _rich_text_to_str(block_data.get("rich_text", []))
        if btype == "child_page":
            title = block_data.get("title", "")
            lines.append(f"{'  ' * depth}📄 {title}")
            if depth < max_depth:
                _collect_text(block["id"], lines, depth + 1, max_depth)
        elif text:
            prefix = "  " * depth
            lines.append(f"{prefix}{text}")
        elif btype in ("file", "pdf", "image"):
            name = block_data.get("name", btype)
            lines.append(f"{'  ' * depth}[{btype.upper()}] {name} (block_id={block['id']})")


def _extract_title(page: dict) -> str:
    for prop in page.get("properties", {}).values():
        if prop.get("type") == "title":
            return _rich_text_to_str(prop.get("title", []))
    return page.get("id", "")


def _rich_text_to_str(rich_text) -> str:
    if isinstance(rich_text, list):
        return "".join(rt.get("plain_text", "") for rt in rich_text)
    return str(rich_text)
