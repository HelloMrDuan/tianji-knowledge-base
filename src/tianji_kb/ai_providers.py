"""Replaceable HTTP providers; credentials come exclusively from process environment."""
import json,math,os
from urllib.parse import urlsplit
import httpx
from .explanation import ExplanationFailure
from .model_client import MAX_ATTEMPTS,MAX_RESPONSE_BYTES,ControlledModelClient,ModelClientError,classify_status

DRIVERS=('disabled','json-http','openai-compatible')


def timeout_from_environment():
    try:value=float(os.environ.get('TIANJI_AI_TIMEOUT_SECONDS','20'))
    except ValueError as error:raise ExplanationFailure('provider_configuration_invalid') from error
    if not math.isfinite(value) or not 0<value<=120:raise ExplanationFailure('provider_configuration_invalid')
    return value


def settings_from_environment(*,require_model=True):
    driver=os.environ.get('TIANJI_AI_PROVIDER','disabled')
    if driver=='disabled':return None
    if driver not in DRIVERS:raise ExplanationFailure('provider_configuration_invalid')
    endpoint=os.environ.get('TIANJI_AI_BASE_URL','')
    key=os.environ.get('TIANJI_AI_API_KEY','')
    model=os.environ.get('TIANJI_AI_MODEL','')
    try:max_tokens=int(os.environ.get('TIANJI_AI_MAX_OUTPUT_TOKENS','4096'))
    except ValueError as error:raise ExplanationFailure('provider_configuration_invalid') from error
    if not 256<=max_tokens<=16384:raise ExplanationFailure('provider_configuration_invalid')
    parsed=urlsplit(endpoint)
    if not endpoint or not key or (driver=='openai-compatible' and require_model and not model):
        raise ExplanationFailure('provider_not_configured')
    if parsed.scheme not in ('http','https') or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ExplanationFailure('provider_configuration_invalid')
    if parsed.scheme=='http' and parsed.hostname not in ('127.0.0.1','localhost','::1'):
        raise ExplanationFailure('provider_configuration_invalid')
    return {'driver':driver,'endpoint':endpoint,'key':key,'model':model,'timeout':timeout_from_environment(),'max_tokens':max_tokens}


def provider_configured():
    try:return settings_from_environment() is not None
    except (ExplanationFailure,ValueError):return False

class HttpProvider:
    # max_attempts defaults to 1 (no retry): model discovery already bounds
    # its own attempts and must stop after one list/probe failure. The
    # explanation path opts into bounded retry via provider_from_environment.
    def __init__(self,settings,*,transport=None,max_attempts=1):
        self.settings=settings;self.transport=transport;self.max_attempts=max_attempts
    async def request(self,method,url,body=None):
        # Controlled transport: bounded retry for transient failures only,
        # typed errors, redacted logs. The key is sent only as a header.
        client=ControlledModelClient(self.settings,transport=self.transport,max_attempts=self.max_attempts)
        return await client.request(method,url,body)

    async def post(self,url,body):return await self.request('POST',url,body)
    async def get(self,url):return await self.request('GET',url)

class JsonHttpProvider(HttpProvider):
    async def explain(self,context):
        return await self.post(self.settings['endpoint'],{'context':context,'instruction':context['instructions'],
            'response_schema':context['response_schema'],'model':self.settings['model']})

class OpenAICompatibleProvider(HttpProvider):
    async def explain(self,context):
        endpoint=self.settings['endpoint'].rstrip('/')
        if not endpoint.endswith('/chat/completions'):endpoint+='/chat/completions'
        response=await self.post(endpoint,{'model':self.settings['model'],'temperature':0,'max_tokens':self.settings['max_tokens'],
            'response_format':{'type':'json_object'},'messages':[{'role':'system','content':context['instructions']},
                {'role':'user','content':json.dumps(context,ensure_ascii=False)}]})
        message=response['choices'][0]['message']
        if message.get('tool_calls'):raise ValueError('Provider tool calls are not supported')
        return json.loads(message['content'])

    def _chat_url(self):
        endpoint=self.settings['endpoint'].rstrip('/')
        if not endpoint.endswith('/chat/completions'):endpoint+='/chat/completions'
        return endpoint

    async def chat(self,messages,*,max_tokens,temperature=0):
        """One plain chat completion (TJ-031.20).

        Returns ``{'text': str, 'model': str, 'usage': dict}``.
        Transport is the same controlled client as ``explain``:
        transient failures retry (at most ``max_attempts`` attempts
        in total), auth / malformed replies never retry, the key is
        sent only as a Bearer header. Tool calls and non-string
        content are contract failures, never returned as text.
        """
        response=await self.post(self._chat_url(),{'model':self.settings['model'],'temperature':temperature,
            'max_tokens':max_tokens,'messages':messages})
        message=response['choices'][0]['message']
        if message.get('tool_calls'):raise ValueError('Provider tool calls are not supported')
        content=message.get('content')
        if not isinstance(content,str):raise ValueError('Provider reply content is not text')
        usage=response.get('usage')
        return {'text':content,'model':response.get('model') or self.settings['model'],
            'usage':usage if isinstance(usage,dict) else {}}

    async def chat_stream(self,messages,*,max_tokens,temperature=0,usage=None):
        """Stream a chat completion as text chunks (TJ-031.20).

        Yields content-delta strings. When the gateway sends a final
        usage payload (``stream_options.include_usage``), it is
        written into the caller-supplied ``usage`` dict in place, so
        the caller can meter the streamed call without a second
        request. Single attempt only: a stream cannot be safely
        replayed once chunks have been yielded, so a mid-stream
        failure ends the stream instead of retrying. Total streamed
        bytes are capped at ``MAX_RESPONSE_BYTES``.
        """
        body={'model':self.settings['model'],'temperature':temperature,'max_tokens':max_tokens,
            'stream':True,'stream_options':{'include_usage':True},'messages':messages}
        size=0
        async with httpx.AsyncClient(timeout=self.settings['timeout'],trust_env=True,
                transport=self.transport,follow_redirects=False) as client:
            async with client.stream('POST',self._chat_url(),json=body,headers={
                    'Authorization':'Bearer '+self.settings['key'],'Accept':'application/json'}) as response:
                code=classify_status(response.status_code)
                if code is not None:raise ModelClientError(code,f'HTTP {response.status_code}')
                async for line in response.aiter_lines():
                    size+=len(line.encode('utf-8'))
                    if size>MAX_RESPONSE_BYTES:raise ModelClientError('invalid_response','response exceeds allowed size')
                    if not line.startswith('data:'):continue
                    data=line[len('data:'):].strip()
                    if not data or data=='[DONE]':continue
                    try:payload=json.loads(data)
                    except (json.JSONDecodeError,UnicodeDecodeError) as error:raise ModelClientError('invalid_response','stream chunk is not valid JSON') from error
                    if isinstance(payload.get('usage'),dict) and usage is not None:
                        usage.clear();usage.update(payload['usage'])
                    for choice in payload.get('choices') or []:
                        delta=(choice.get('delta') or {}).get('content')
                        if isinstance(delta,str) and delta:yield delta


def provider_from_environment():
    settings=settings_from_environment()
    if settings is None:return None
    factory=JsonHttpProvider if settings['driver']=='json-http' else OpenAICompatibleProvider
    # Explanation path only: bounded retry (transient failures, max 3 attempts).
    return factory(settings,max_attempts=MAX_ATTEMPTS)


def provider_from_vendor(name,*,transport=None,max_attempts=MAX_ATTEMPTS):
    """Build a provider for a registered vendor.

    Settings come from ``ai_vendor_config.load_vendor_settings``
    (server-side environment only, key never logged). Most vendors
    are OpenAI-compatible and use ``OpenAICompatibleProvider``; a
    vendor whose registry ``driver`` is ``"simular"`` builds the
    async-agent ``SimularProvider`` instead (same ``chat`` /
    ``chat_stream`` contract). The chat path is the one
    ``ai_call_manager`` uses for plain and streamed calls.
    """
    from .ai_vendor_config import load_vendor_settings
    settings=load_vendor_settings(name)
    if settings.get("driver")=="simular":
        from .ai_simular import SimularProvider
        return SimularProvider(settings,transport=transport)
    return OpenAICompatibleProvider(settings,transport=transport,max_attempts=max_attempts)
