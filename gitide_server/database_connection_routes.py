"""Authenticated management of project database connections."""
import hmac

from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse
from starlette.routing import Route

from gitide_server.database_cloud import CloudError
from gitide_server.database_connections import ConnectionError, SCHEMA_SQL


def routes(oauth, service):
    async def manage(request):
        headers = {"Cache-Control": "no-store"}
        def response(value, status=200):
            return JSONResponse(value, status, headers=headers)
        user = oauth.current_user(request)
        if not user or user.role != "root":
            return response({"detail": "Entre com a conta administradora para gerenciar bancos."}, 403 if user else 401)
        csrf = oauth.management_csrf(request, user)
        if request.method != "GET" and not hmac.compare_digest(request.headers.get("x-csrf-token", ""), csrf):
            return response({"detail": "Atualize a página antes de continuar."}, 403)
        project_id = request.path_params["project_id"]
        if project_id not in {p["id"] for p in oauth.list_projects()}:
            return response({"detail": "Projeto não encontrado."}, 404)
        key, action = request.path_params.get("identifier"), request.path_params.get("action")
        local = request.url.hostname in {"127.0.0.1", "localhost", "::1"} and request.client and request.client.host in {"127.0.0.1", "::1", "testclient"}
        try:
            if request.method == "GET":
                if key:
                    return response(service.cloud.status(key, user.id, project_id))
                return response(dict(items=service.list(user.id, project_id), csrf_token=csrf, browser_oauth=bool(local)))
            if len(await request.body()) > 40000:
                return response({"detail": "Formulário muito grande."}, 413)
            data = await request.json() if await request.body() else {}
            if not isinstance(data, dict):
                raise ConnectionError("Formulário inválido.")
            if action == "authorize":
                if not local:
                    raise ConnectionError("A autorização pelo navegador está disponível no Okestre Desktop local. Use conexão direta neste servidor.")
                return response(await service.cloud.start(data.get("provider"), user.id, project_id))
            if action == "cancel":
                service.cloud.cancel(key, user.id, project_id)
                return response({"status": "cancelled"})
            if action == "cloud":
                return response(await run_in_threadpool(service.save_cloud, data, user.id, project_id))
            if request.method == "DELETE":
                await run_in_threadpool(service.remove, key, user.id, project_id)
                return response({"status": "deleted"})
            if action == "ai":
                return response(await run_in_threadpool(service.toggle, key, user.id, project_id, data.get("enabled")))
            if action in {"test", "schema", "query"}:
                sql = "SELECT 1 AS connected" if action == "test" else SCHEMA_SQL if action == "schema" else data.get("query")
                return response(await run_in_threadpool(service.query, key, user.id, project_id, sql))
            if not key and not action:
                return response(await run_in_threadpool(service.save_direct, data, user.id, project_id))
            return response({"detail": "Operação desconhecida."}, 404)
        except (ConnectionError, CloudError) as error:
            return response({"detail": str(error)}, 400)
        except Exception:
            return response({"detail": "Não foi possível concluir a conexão. Tente novamente."}, 400)

    base = "/api/projects/{project_id:int}/database-connections"
    return [Route(base, manage, methods=["GET", "POST"]),
            Route(base + "/actions/{action}", manage, methods=["POST"]),
            Route(base + "/{identifier}", manage, methods=["GET", "DELETE"]),
            Route(base + "/{identifier}/{action}", manage, methods=["POST"])]
