FROM python:3.11-slim

# Instala o Git, necessário para as operações do agente no repositório
RUN apt-get update && apt-get install -y git && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copia dependências e instala
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copia somente o Connect e os contratos necessários ao relay
COPY gitide_server/ ./gitide_server/
COPY okestre_local/__init__.py okestre_local/protocol.py ./okestre_local/

# Validate imports and migrations with disposable data, never the production volume.
RUN GITIDE_DATA_DIR=/tmp/okestre-build-check python -c "import gitide_server.connect" && rm -rf /tmp/okestre-build-check

# Expõe a porta interna do servidor
EXPOSE 8000

# Inicia exclusivamente o painel Connect e a comunicação com os agentes
CMD ["uvicorn", "gitide_server.connect:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--ws-max-size", "8388608"]
