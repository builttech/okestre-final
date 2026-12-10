"""Profile-local AI credential protection, atomic migration, write-only UI.

Windows uses CurrentUser DPAPI. On POSIX, Fernet uses a dedicated 0600 key
in the private profile. Neither protects against arbitrary same-user code.
"""
import base64
import json
import os
from pathlib import Path
import tempfile
from threading import RLock

LOCK = RLock()
FIELD = "api_key_protected"


class CredentialError(ValueError):
    pass


def _dpapi(data, decrypt=False):
    import ctypes as c
    from ctypes import wintypes as w

    class Blob(c.Structure):
        _fields_ = [("cbData", w.DWORD), ("pbData", c.POINTER(c.c_ubyte))]

    buf = (c.c_ubyte * len(data)).from_buffer_copy(data)
    source = Blob(len(data), c.cast(buf, c.POINTER(c.c_ubyte)))
    target = Blob()
    crypt = c.WinDLL("crypt32", use_last_error=True)
    kernel = c.WinDLL("kernel32", use_last_error=True)
    function = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    function.argtypes = [c.POINTER(Blob), c.c_void_p, c.c_void_p, c.c_void_p,
                         c.c_void_p, w.DWORD, c.POINTER(Blob)]
    function.restype = w.BOOL
    kernel.LocalFree.argtypes = [c.c_void_p]
    kernel.LocalFree.restype = c.c_void_p
    if not function(c.byref(source), None, None, None, None, 1, c.byref(target)):
        raise CredentialError("Não foi possível acessar a credencial protegida deste usuário.")
    try:
        return c.string_at(target.pbData, target.cbData)
    finally:
        kernel.LocalFree(target.pbData)


def _fernet(directory, create=False):
    from cryptography.fernet import Fernet
    path = Path(directory) / "ai-credential.key"
    if create and not path.exists():
        try:
            with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
                f.write(Fernet.generate_key())
                f.flush()
                os.fsync(f.fileno())
        except FileExistsError:
            pass
    if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o077:
        raise CredentialError("Chave de proteção do perfil ausente ou com permissões inseguras.")
    return Fernet(path.read_bytes())


def protect(value, directory):
    if not isinstance(value, str) or len(value) > 4096 or any(ord(c) < 32 for c in value):
        raise CredentialError("Credencial inválida.")
    if not value:
        return ""
    raw = value.encode("utf-8")
    if os.name == "nt":
        return "dpapi:v1:" + base64.b64encode(_dpapi(raw)).decode("ascii")
    return "fernet:v1:" + _fernet(directory, create=True).encrypt(raw).decode("ascii")


def unprotect(value, directory):
    if not value:
        return ""
    try:
        if os.name == "nt" and value.startswith("dpapi:v1:"):
            return _dpapi(base64.b64decode(value[9:], validate=True), decrypt=True).decode("utf-8")
        if os.name != "nt" and value.startswith("fernet:v1:"):
            return _fernet(directory).decrypt(value[10:].encode("ascii")).decode("utf-8")
    except Exception:
        pass
    raise CredentialError("Credencial protegida indisponível. Restaure o perfil original ou substitua a chave.")


def read_config(path):
    path = Path(path)
    with LOCK:
        if not path.exists():
            return None
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(data, dict):
                raise ValueError()
        except (ValueError, OSError):
            raise CredentialError("Configuração de IA inválida. Preserve o arquivo e revise o perfil.") from None
        if FIELD in data:
            key = unprotect(data[FIELD], path.parent)
            if "api_key" in data:
                raise CredentialError("Configuração de credencial ambígua.")
        else:
            key = data.get("api_key", "")
            # Migrate atomically, without creating a plaintext backup.
            if "api_key" in data:
                _write(path, data, key)
        result = dict(data)
        result.pop(FIELD, None)
        result["api_key"] = key
        return result


def _write(path, data, key):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    stored = {k: v for k, v in data.items() if k not in {"api_key", FIELD, "clear_api_key"}}
    stored[FIELD] = protect(key, path.parent)
    fd, name = tempfile.mkstemp(prefix=".ai-config-", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(stored, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def save_config(path, data):
    with LOCK:
        key = data.get("api_key")
        if data.get("clear_api_key") is True:
            if key:
                raise CredentialError("Escolha remover ou substituir a chave, não ambos.")
            key = ""
        elif key is None or key == "":
            existing = read_config(path)
            key = existing.get("api_key", "") if existing else ""
        if data.get("execution_policies") is None:
            data = dict(data)
            try:
                previous = read_config(path) or {}
            except CredentialError:
                previous = {}
            data["execution_policies"] = previous.get("execution_policies", {})
        _write(path, data, key)


def public_config(config):
    return {**{k: v for k, v in config.items() if k in {"provider", "model", "enabled_tools", "timeout_seconds", "max_turns", "max_tool_calls"}},
            "api_key_configured": bool(config.get("api_key"))}
