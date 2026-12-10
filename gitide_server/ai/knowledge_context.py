"""Bounded, source-attributed retrieval preview.

Evidence is data. Lexical retrieval stays local; vector retrieval requires
explicit project opt-in and configured credentials. This module does not
grant tools or override the existing inference authorization gates.
"""
import json
from hashlib import sha256

from .knowledge import Knowledge
from . import policy

MAX_CONTEXT_BYTES = 8192
MAX_CITATIONS = 5


from .observability import observe_knowledge


@observe_knowledge('context')
def build_context(bind, project_id, query, *, secrets=(), config=None):
    retrieval = {"mode": "lexical", "provider_called": False}
    if config is None:
        hits = Knowledge(bind).search(project_id, query, limit=10, secrets=secrets)
    else:
        from .knowledge_vectors import VectorKnowledge, OpenAIEmbeddings
        hits, retrieval = VectorKnowledge(bind).search(
            project_id, query, OpenAIEmbeddings(config), limit=10, secrets=secrets)
    evidence = []
    references = []
    for hit in hits:
        source = {key: hit[key] for key in (
            "source_id", "relative_path", "kind", "format", "revision", "content_hash",
            "ordinal", "start_line", "end_line", "chunk_hash", "parser_version")}
        citation = "K-" + sha256(
            json.dumps([project_id, source["source_id"], source["revision"],
                        source["ordinal"], source["chunk_hash"]]).encode("utf-8")
        ).hexdigest()[:24]
        reference = {"citation": citation, **source,
                     "location_kind": "extracted_lines" if source["format"] in {"tiptap", "pdf", "docx", "xlsx", "pptx"} else "file_lines"}
        entry = {"citation": citation, "path": source["relative_path"],
                 "location_kind": reference["location_kind"], "start_line": source["start_line"],
                 "end_line": source["end_line"], "text": hit["body"]}
        candidate = json.dumps(evidence + [entry], ensure_ascii=False, separators=(",", ":"))
        if len(candidate.encode("utf-8")) > MAX_CONTEXT_BYTES:
            continue
        if policy.redact(candidate, secrets) != candidate:
            continue
        evidence.append(entry)
        references.append(reference)
        if len(evidence) == MAX_CITATIONS:
            break
    context = json.dumps(evidence, ensure_ascii=False, separators=(",", ":"))
    return {"context": context, "references": references, "context_bytes": len(context.encode("utf-8")),
            "max_context_bytes": MAX_CONTEXT_BYTES, "provider_called": retrieval["provider_called"],
            **({"retrieval": retrieval} if retrieval["mode"] != "lexical" or "fallback" in retrieval else {})}


class KnowledgeSession:
    """One execution/stage, with a fixed project and a cumulative evidence budget."""
    def __init__(self, bind, project_id, config):
        from threading import Lock
        self.bind = bind
        self.project_id = project_id
        self.secrets = policy.credential_values(config)
        self.config = dict(config or {})
        self.lock = Lock()
        self.calls = 0
        self.remaining = MAX_CONTEXT_BYTES
        self.citations = set()

    def query(self, query):
        from .knowledge import KnowledgeError
        from .policy import PolicyError
        with self.lock:
            if self.calls >= 2:
                raise PolicyError("knowledge_limit", "Limite de duas consultas de conhecimento por execução/etapa.")
            self.calls += 1
            try:
                preview = build_context(self.bind, self.project_id, query, secrets=self.secrets, config=self.config)
            except KnowledgeError as exc:
                raise PolicyError(exc.code, str(exc)) from None
            except Exception:
                raise PolicyError("knowledge_unavailable", "Não foi possível consultar o índice local.") from None
            entries = []
            metadata = {"retrieval": preview["retrieval"]} if "retrieval" in preview else {}
            for item in json.loads(preview["context"]):
                candidate = json.dumps({"status": "ok", "evidence": entries + [item], **metadata},
                                       ensure_ascii=False, separators=(",", ":"))
                if len(candidate.encode("utf-8")) <= min(4096, self.remaining):
                    entries.append(item)
            result = json.dumps({"status": "ok" if entries else "no_evidence", "evidence": entries, **metadata},
                                ensure_ascii=False, separators=(",", ":"))
            if policy.redact(result, self.secrets) != result:
                raise PolicyError("knowledge_sensitive", "Evidência protegida; consulta recusada.")
            self.citations.update(item['citation'] for item in entries)
            self.remaining -= len(result.encode("utf-8"))
            return result


    def validate_answer(self, answer):
        """Validate citation identity, not factual entailment or source accuracy."""
        import re
        if not isinstance(answer, str):
            return answer
        with self.lock:
            used = set(re.findall(r"(?<![A-Za-z0-9_-])K-[a-fA-F0-9]{24}(?![A-Za-z0-9_-])", answer))
            unknown = used - self.citations
            if unknown:
                answer = re.sub(r"(?<![A-Za-z0-9_-])K-[a-fA-F0-9]{24}(?![A-Za-z0-9_-])",
                                lambda match: "[referência não verificada]" if match.group() in unknown else match.group(), answer)
                answer += "\n\n**Referências:** identificadores não recuperados nesta execução foram marcados como não verificados."
            elif self.citations and not used:
                answer += "\n\n**Referências:** a resposta não identificou as evidências recuperadas nesta execução."
            return answer
