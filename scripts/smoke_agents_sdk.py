"""Bounded live smoke: real SDK -> native read_file -> synthetic project.

Run: python -m scripts.smoke_agents_sdk --model <OpenAI model>
Uses OPENAI_API_KEY from the environment; never persists or prints it.
"""
import argparse
import asyncio
import json
import os
from pathlib import Path
import tempfile


async def smoke(model):
    # Import application only after isolating metadata storage from the user's database.
    Path("outputs").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="sdk-smoke-", dir="outputs") as folder:
        root = Path(folder).resolve()
        os.environ["GITIDE_DATA_DIR"] = str(root / "metadata")
        from gitide_server.database import Base, Project, SessionLocal, engine
        from gitide_server.agent import run_agent_loop
        Base.metadata.create_all(engine)
        (root / "proof.txt").write_text("OKE-SDK-READ-7391", encoding="utf-8")
        events = []
        try:
            with SessionLocal() as db:
                project = Project(name="sdk-smoke", path=str(root))
                db.add(project)
                db.commit()
                config = {"provider": "openai", "model": model, "enabled_tools": ["read_file"],
                          "max_turns": 4, "timeout_seconds": 60}
                async for chunk in run_agent_loop(db, project, config,
                        "Leia proof.txt com read_file e responda exatamente o conteúdo encontrado. Esta tarefa é somente leitura."):
                    events.append(json.loads(chunk.removeprefix("data: ")))
            errors = [e.get("code") for e in events if e["type"] == "error"]
            results = [e for e in events if e["type"] == "tool_result" and e["tool"] == "read_file"]
            passed = bool(results and "OKE-SDK-READ-7391" in str(results[-1]["result"])
                          and events[-1]["type"] == "final" and "OKE-SDK-READ-7391" in events[-1]["content"] and not errors)
            print(json.dumps({"passed": passed, "model": model,
                              "events": [e["type"] for e in events], "errors": errors}))
            return 0 if passed else 1
        finally:
            engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    args = parser.parse_args()
    raise SystemExit(asyncio.run(smoke(args.model)))
