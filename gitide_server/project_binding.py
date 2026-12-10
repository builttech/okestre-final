"""Server-owned project identity for long-running operations and tool results."""
import hashlib
import json
import os
from dataclasses import dataclass
from pathlib import Path

@dataclass(frozen=True)
class ProjectBinding:
    project_id: int
    project_name: str
    identity: str
    workspace: str | None

    @classmethod
    def capture(cls, project):
        if getattr(project,"storage_kind","server")=="device":
            device,root=getattr(project,"device_id",None),getattr(project,"root_id",None)
            if not device or not root:raise ValueError("Vínculo do dispositivo indisponível.")
            locator=["device",device,root]
            workspace=None
        else:
            path=Path(project.path).resolve(strict=True)
            if not path.is_dir():raise ValueError("Workspace indisponível.")
            info=path.stat()
            workspace=os.path.normcase(str(path))
            locator=["server",workspace,info.st_dev,info.st_ino]
        data=[project.id,project.name,locator]
        identity=hashlib.sha256(json.dumps(data,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
        return cls(project.id,project.name,identity,workspace)

    def verify(self, project):
        if self!=self.capture(project):
            raise ValueError("Identidade do projeto alterada durante a execução. Interrompa e reabra o projeto correto.")

    def public(self):
        return {"project_id":self.project_id,"project_name":self.project_name,"project_identity":self.identity}

def attach(result,binding):
    if not isinstance(result,dict):return result
    metadata=binding.public()
    for key,value in metadata.items():
        if key in result and result[key]!=value:
            raise ValueError("Resposta de ferramenta com identidade de projeto divergente.")
    return {**result,**metadata}
