import re
from pathlib import Path

from fastapi import HTTPException
from fastapi.responses import HTMLResponse
from starlette.responses import Response
from starlette.staticfiles import StaticFiles

_ASSET_RE = re.compile(
    r"(/static/(?:css|js)/[A-Za-z0-9_.-]+\.(?:css|js))(?:\?v=[^\"']*)?"
)


class NoCacheStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope) -> Response:
        response = await super().get_response(path, scope)
        if response.status_code < 400:
            response.headers["Cache-Control"] = "no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"
        return response


def render_index_html(static_dir: Path) -> HTMLResponse:
    index_path = static_dir / "index.html"
    if not index_path.is_file():
        raise HTTPException(status_code=404, detail="UI index.html not found.")

    html = index_path.read_text(encoding="utf-8")

    def _version_asset(match: re.Match[str]) -> str:
        asset_url = match.group(1)
        rel_path = asset_url.removeprefix("/static/")
        asset_file = static_dir / rel_path
        try:
            mtime = int(asset_file.stat().st_mtime)
        except OSError:
            return asset_url
        return f"{asset_url}?v={mtime}"

    html = _ASSET_RE.sub(_version_asset, html)

    return HTMLResponse(
        content=html,
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
        },
    )
