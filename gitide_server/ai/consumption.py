"""Local bounds; token counters are provider observations, never billing estimates."""
import json
import re


def instruction_files(config, prompt, history):
    files = ['GPT_INSTRUCTIONS.md', 'SECURITY_RULES.md']
    context = prompt + '\n' + '\n'.join(str(m.get('content', '')) for m in (history or [])[-4:])
    enabled = config.get('enabled_tools', [])
    if any(name.startswith('ops_infra_') for name in enabled) or re.search(r'\b(deploy|infra\w*|vm|ssh|docker|caddy|dom[ií]nio|servidor|publicar)\b', context, re.I):
        files.append('OPS_INFRA_OPERATOR.md')
    if re.search(r'\b(prod\w*|production|deploy|publicar|release|lan[çc]amento|homologa\w*|pronto\s+para)\b', context, re.I):
        files.append('PROD_READINESS_VALIDATOR.md')
    return files


class BudgetExceeded(ValueError):
    pass


class ConsumptionBudget:
    history_chars = 16000
    prompt_chars = 24000
    result_chars = 8000
    total_result_chars = 48000
    read_lines = 200
    max_calls = 12
    detect_repeats = True
    observed_tokens = 60000
    timeout_seconds = 180

    def __init__(self):
        self.calls = 0
        self.returned_chars = 0
        self.previous = None
        self.repeats = 0

    def context(self, prompt, history):
        if len(prompt) > self.prompt_chars:
            raise BudgetExceeded('Pedido muito grande. Divida-o em etapas menores (máximo de 24.000 caracteres por pedido).')
        # Keep complete messages, the first user constraints and newest exchanges.
        # Never silently slice code, instructions or claim this is a summary.
        messages = [m for m in (history or []) if m.get('role') in ('user', 'assistant')]
        selected = {}
        used = 0
        first = next((i for i, m in enumerate(messages) if m['role'] == 'user'), None)
        order = ([first] if first is not None else []) + list(reversed(range(len(messages))))
        for i in dict.fromkeys(order):
            text = messages[i]['role'] + ': ' + str(messages[i].get('content', ''))
            if used + len(text) + 1 <= self.history_chars:
                selected[i] = text
                used += len(text) + 1
        omitted = len(messages) - len(selected)
        notice = ('[Contexto parcial: mensagens antigas foram omitidas. Não presuma autorizações ou decisões ausentes; confirme quando necessário.]\n' if omitted else '')
        text = notice + '\n'.join(selected[i] for i in sorted(selected)) + '\nuser: ' + prompt
        return text, {'history_messages': len(selected), 'omitted_messages': omitted,
                      'history_chars': used, 'prompt_chars': len(prompt)}

    def before_tool(self, name, args):
        if self.calls >= self.max_calls:
            raise BudgetExceeded(f'Limite de {self.max_calls} chamadas de ferramentas atingido.')
        if self.returned_chars >= self.total_result_chars:
            raise BudgetExceeded('Limite de contexto de resultados atingido.')
        key = (name, json.dumps(args, sort_keys=True, ensure_ascii=False))
        self.repeats = self.repeats + 1 if key == self.previous else 1
        self.previous = key
        if self.detect_repeats and self.repeats >= 3:
            raise BudgetExceeded('A mesma chamada foi repetida sem progresso. Execução interrompida.')
        self.calls += 1

    def tool_arguments(self, name, args):
        # Applied only after schema validation by the dispatch wrapper.
        args = dict(args)
        if name == 'read_file':
            start = max(1, args.get('start_line') or 1)
            args.update(start_line=start, end_line=min(args.get('end_line') or start + self.read_lines - 1, start + self.read_lines - 1))
        return args

    def result(self, value):
        text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
        available = min(self.result_chars, self.total_result_chars - self.returned_chars)
        if len(text) > available:
            # Valid JSON envelope instead of corrupting a tool's JSON document.
            payload = {'truncated': True, 'original_chars': len(text),
                       'notice': 'Resultado parcial. Refine a busca ou leia uma faixa menor; não substitua um arquivo com este trecho.',
                       'excerpt': ''}
            room = max(0, available - len(json.dumps(payload, ensure_ascii=False)) - 100)
            payload['excerpt'] = text[:room]
            text = json.dumps(payload, ensure_ascii=False)
            while len(text) > available and payload['excerpt']:
                payload['excerpt'] = payload['excerpt'][:len(payload['excerpt']) // 2]
                text = json.dumps(payload, ensure_ascii=False)
            if len(text) > available:
                raise BudgetExceeded('Limite de contexto de resultados atingido; a última ferramenta já foi executada.')
        self.returned_chars += len(text)
        return text

    def snapshot(self):
        return {'tool_calls': self.calls, 'max_tool_calls': self.max_calls,
                'result_chars': self.returned_chars, 'max_result_chars': self.total_result_chars,
                'timeout_seconds': self.timeout_seconds, 'observed_token_limit': self.observed_tokens}


def token_usage(params):
    raw = params.get('tokenUsage', {}).get('total')
    if not isinstance(raw, dict):
        return None
    return {key: max(0, value) for key, value in raw.items()
            if key in {'inputTokens', 'cachedInputTokens', 'outputTokens', 'reasoningOutputTokens', 'totalTokens'}
            and isinstance(value, int) and not isinstance(value, bool)}


def rate_windows(params):
    raw = params.get('rateLimits') or {}
    return {key: {field: value for field, value in raw[key].items()
                  if field in {'usedPercent', 'windowDurationMins', 'resetsAt'} and isinstance(value, (int, float))}
            for key in ('primary', 'secondary') if isinstance(raw.get(key), dict)}
