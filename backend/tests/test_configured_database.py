"""The API and MCP must use the same dotenv-loaded, root-relative database."""

import importlib.util
import shutil
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import config
from app.config import get_settings
from app.db import connection, init_db, seed_guides
from app.main import create_app

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "mcp_guide_server.py"


@pytest.mark.parametrize("entrypoint", ["api", "mcp"])
def test_dotenv_only_relative_database_path_is_shared(
    tmp_path, monkeypatch, entrypoint
):
    project = tmp_path / "project"
    project.mkdir()
    (project / ".env").write_text(
        "MODEL_MODE=mock\nDATABASE_PATH=state/configured.sqlite\n"
    )
    conn = init_db(project / "state/configured.sqlite")
    seed_guides(conn)
    conn.close()
    monkeypatch.delenv("DATABASE_PATH", raising=False)
    monkeypatch.chdir(project)
    monkeypatch.setattr(config, "REPO_ROOT", project)
    monkeypatch.setattr(connection, "REPO_ROOT", project)
    get_settings.cache_clear()
    try:
        assert get_settings().database_path == "state/configured.sqlite"
        if entrypoint == "api":
            with TestClient(create_app(), raise_server_exceptions=False) as client:
                response = client.get("/api/v1/guides/banana")
                assert response.status_code == 200
                assert response.json()["points"]
        else:
            (project / "scripts").mkdir()
            target = project / "scripts" / SCRIPT.name
            shutil.copyfile(SCRIPT, target)
            spec = importlib.util.spec_from_file_location("dotenv_mcp", target)
            module = importlib.util.module_from_spec(spec)
            monkeypatch.setitem(sys.modules, spec.name, module)
            spec.loader.exec_module(module)
            assert module.get_produce_guide(produce="banana", stage="ripe")["points"]
        assert not (project / "backend/data/ripewise.db").exists()
    finally:
        get_settings.cache_clear()
