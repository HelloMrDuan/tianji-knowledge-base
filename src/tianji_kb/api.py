"""Unified HTTP transport for the existing six-domain deterministic engine."""
import copy,os,hashlib,secrets
from typing import Any,Literal
from fastapi import FastAPI,HTTPException,Header,Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel,ConfigDict,Field,StrictBool,StrictStr
from starlette.concurrency import run_in_threadpool
from .engine import execute,PROVIDERS
from .fengshui_public import compass_inputs,compass_facts
from .resolver import EvidenceResolver
from .runtime_catalog import RuntimeUnavailable
from .explanation import ExplanationService,ExplanationFailure
from .ai_providers import provider_from_environment,provider_configured,timeout_from_environment,DRIVERS
from .runtime_catalog import load_catalog
from .resolver import ROOT
from .prompts import DEFAULT_PROMPT,PROMPTS
from .scenario_engine import execute_dayun_scenario, execute_scenario,execute_true_solar_scenario,registry as scenario_registry
from .public_projection import project_execution,PUBLIC_EXECUTION_DOMAINS,PUBLIC_SCENARIO_STATES,calendar_local_year,scenario_birth_instants,scenario_unverified_period_years,unverified_period_year,UNVERIFIED_PERIOD_CODE,UNVERIFIED_PERIOD_MESSAGE
from .calendar_tz import precision_note_for
from .operations.dream_knowledge import (retrieve as retrieve_dream_culture,
                                          public_source_title as dream_public_source_title)
from .dream_ai_service import explain_dream
from .dream_model_adapter import DreamAdapterError
from .dream_review import (
    DREAM_REVIEW_MARKER,
    DreamReviewError,
    build_dream_review_draft,
    extract_dream_review_result,
    validate_result_against_retrieval,
    validate_review_reason,
)
from .rag_context import RetrievalUnavailable
from .governance import school_conflicts,reviewed_rules,reviewed_evidence,reviewed_classics,reviewed_chapters,reviewed_terms,reviewed_sources,reviewed_layers,reviewed_algorithms,provider_configuration,prompt_registry
from .admin_scopes import ADMIN_READ_SCOPES,parse_admin_scopes,resolve_admin_access
from .admin_roles import parse_admin_role_tokens,resolve_role_access
from .admin_audit import AuditLog
from .admin_drafts import DraftStore,DraftNotFoundError,InvalidTransitionError,InvalidDraftInputError,DRAFT_ACTION_OPERATION
from .admin_storage import DEFAULT_DB_PATH,SqliteAuditLog,SqliteDraftStore

Domain=Literal['liuyao','qimen','liuren','ziwei','fengshui','yijing','bazi']
Mode=Literal['production','research']
EXAMPLES={
 'liuyao':{'value':'2000-01-07T12:00:00+08:00','yao_values':[7]*6},
 'qimen':{'value':'2000-01-07T12:00:00+08:00'},
 'liuren':{'value':'2000-01-07T12:00:00+08:00'},
 'ziwei':{'value':'1999-02-16T00:00:00+08:00','year_boundary':'lunar-new-year'},
 'fengshui':{'degrees':37.5},'yijing':{'bits':'111000','changing_lines':[1]},
 'bazi':{'value':'2000-01-07T12:00:00+08:00'},
}

class PublicDreamCultureRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    dream_text: StrictStr = Field(min_length=2, max_length=500)

class PublicDreamCultureMatch(BaseModel):
    model_config = ConfigDict(extra='forbid')
    scene: str
    matched_texts: list[str]
    cultural_reading: str
    short_quote: str
    source_title: str
    evidence_level: str

class PublicDreamInputTopic(BaseModel):
    model_config = ConfigDict(extra='forbid')
    label: Literal['考试', '怀孕', '结婚', '工作', '被追', '故人']
    matched_texts: list[str]


class PublicDreamCultureResponse(BaseModel):
    model_config = ConfigDict(extra='forbid')
    api_version: Literal['v1'] = 'v1'
    status: Literal['reviewed_cultural_matches', 'no_reviewed_interpretation']
    public_release: Literal[True] = True
    cultural_reference_only: Literal[True] = True
    ai_enabled: Literal[False] = False
    personal_prediction: Literal[False] = False
    matches: list[PublicDreamCultureMatch]
    unreviewed_topics: list[PublicDreamInputTopic] = Field(default_factory=list)
    notice: str = '仅展示已审核传统占梦条目，不代表个人运势、健康或未来事件。'

class PublicDreamInterpretSymbol(BaseModel):
    model_config = ConfigDict(extra='forbid')
    symbol: str
    scene: str
    matched_texts: list[str]
    cultural_reading: str
    short_quote: str
    source_title: str
    evidence_level: str

class PublicDreamRelation(BaseModel):
    model_config = ConfigDict(extra='forbid')
    kind: Literal['same_source']
    source_title: str
    scenes: list[str]
    note: str

class PublicDreamAiInterpretation(BaseModel):
    model_config = ConfigDict(extra='forbid')
    status: Literal['not_enabled']
    enabled: Literal[False] = False
    message: str = 'AI 解读尚未启用。本页展示的是已审传统梦文化检索结果，不是 AI 生成；待公开 AI 获批后才会在此呈现受控 AI 解读。'

class AiInterpretRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    scene: StrictStr = Field(min_length=1, max_length=32)
    input: dict[str, Any] | None = None
    dream_text: StrictStr | None = Field(default=None, min_length=2, max_length=500)

class AiInterpretCitation(BaseModel):
    model_config = ConfigDict(extra='forbid')
    quote: str
    source_title: str

class AiInterpretResponse(BaseModel):
    model_config = ConfigDict(extra='forbid')
    api_version: Literal['v1'] = 'v1'
    scene: str
    status: Literal['not_enabled', 'interpreted', 'degraded']
    enabled: bool
    text: str | None = None
    citations: list[AiInterpretCitation] = Field(default_factory=list)
    notice: str
    model_calls: int
    reason: str | None = None
    basis: dict[str, Any] = Field(default_factory=dict)

class AiVendorStatusResponse(BaseModel):
    model_config = ConfigDict(extra='forbid')
    api_version: Literal['v1'] = 'v1'
    ai_enabled: bool
    vendor_available: bool
    vendors: list[dict[str, Any]] = Field(default_factory=list)
    message: str

class PublicDreamInterpretResponse(BaseModel):
    model_config = ConfigDict(extra='forbid')
    api_version: Literal['v1'] = 'v1'
    status: Literal['reviewed_cultural_matches', 'no_reviewed_interpretation']
    public_release: Literal[True] = True
    cultural_reference_only: Literal[True] = True
    ai_enabled: Literal[False] = False
    personal_prediction: Literal[False] = False
    symbols: list[PublicDreamInterpretSymbol]
    relations: list[PublicDreamRelation]
    unreviewed_topics: list[PublicDreamInputTopic] = Field(default_factory=list)
    boundaries: list[str]
    notice: str = '仅展示已审核传统占梦条目，不代表个人运势、健康或未来事件。'
    ai_interpretation: PublicDreamAiInterpretation = PublicDreamAiInterpretation(status='not_enabled')

class AdminDreamResearchRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    dream_text: StrictStr = Field(min_length=2, max_length=500)

class ExecuteRequest(BaseModel):
    model_config=ConfigDict(extra='forbid')
    domain:Domain
    variant:StrictStr|None=Field(default=None,min_length=1,max_length=160)
    input:dict[str,Any]
    explain:StrictBool=False
    mode:Mode='production'

class ScenarioExecuteRequest(BaseModel):
    model_config=ConfigDict(extra='forbid')
    scenario_id:StrictStr=Field(min_length=1,max_length=120)
    input:dict[str,Any]

class ScenarioExecuteResponse(BaseModel):
    model_config=ConfigDict(extra='forbid')
    scenario_id:str
    status:str
    public_release:bool
    deterministic:bool
    result:dict[str,Any]
    rule_matches:list[dict[str,Any]]
    trace:list[dict[str,Any]]
    evidence:dict[str,dict[str,Any]]
    warnings:list[str]
    limitations:list[str]

class AdminWriteProbeRequest(BaseModel):
    model_config=ConfigDict(extra='forbid')
    operation:Literal['draft','approve','publish']

class AdminDraftCreateRequest(BaseModel):
    model_config=ConfigDict(extra='forbid')
    title:str
    body:str

class AdminDraftEditRequest(BaseModel):
    model_config=ConfigDict(extra='forbid')
    title:str|None=None
    body:str|None=None

class AdminDraftRollbackRequest(BaseModel):
    model_config=ConfigDict(extra='forbid')
    version:int

class AdminDraftActionRequest(BaseModel):
    # TJ-028.3: optional short human reason recorded on the
    # transition (and the audit record). Required for approve/reject
    # of dream review drafts; optional everywhere else.
    model_config=ConfigDict(extra='forbid')
    reason:str|None=None

class ExplanationQuote(BaseModel):
    model_config=ConfigDict(extra='forbid')
    evidence_id:str
    text:str

class ExplanationCitation(BaseModel):
    model_config=ConfigDict(extra='forbid')
    evidence_id:str
    source_ref:dict[str,Any]

class ExplanationClaim(BaseModel):
    model_config=ConfigDict(extra='forbid')
    fact_ref:str
    fact_value:Any
    text:str
    evidence_ids:list[str]
    quotes:list[ExplanationQuote]
    citations:list[ExplanationCitation]
    kind:Literal['deterministic_fact','rule_match','classical_evidence','synthesis','uncertainty']|None=None
    rule_ids:list[str]=Field(default_factory=list)
    strength:Literal['computed','conditional','unverified']|None=None
    uncertainty_refs:list[int]=Field(default_factory=list)

class ExplanationResponse(BaseModel):
    model_config=ConfigDict(extra='forbid')
    domain:Domain
    variant:str
    mode:Mode
    chart_digest:str
    claims:list[ExplanationClaim]
    rag:list[dict[str,Any]]
    prompt_version:str
    prompt_sha256:str
    quality_status:Literal['legacy_requires_review','degraded_requires_review','requires_semantic_review']
    semantic_review_required:bool
    automatic_release_allowed:bool
    uncertainty_notes:list[str]
    sections:dict[str,list[int]]

class ExecuteResponse(BaseModel):
    model_config=ConfigDict(extra='forbid')
    domain:Domain
    variant:str
    mode:Mode
    deterministic:bool
    chart:dict[str,Any]
    rule_matches:list[dict[str,Any]]
    trace:list[dict[str,Any]]
    evidence:dict[str,dict[str,Any]]
    warnings:list[str]
    limitations:list[str]
    explanation:ExplanationResponse|None=None
    explanation_status:Literal['disabled','succeeded','failed']='disabled'
    explanation_error:str|None=None
    calendar:dict[str,Any]|None=None


def _scenario_precision_notes(inputs,scenario_id):
    # TJ-031.7: scenario results do not carry the input calendar, so
    # the solar-term precision note is recomputed for the birth inputs
    # (deterministic; the inputs already executed successfully, and
    # any failure here must never break a successful response).
    notes=[]
    for value,zone in scenario_birth_instants(inputs,scenario_id):
        try:note=precision_note_for(value,zone)
        except Exception:continue
        if note and note not in notes:notes.append(note)
    return notes


def _true_solar_unverified_period_years(inputs):
    # TJ-031.7 (true-solar, TJ-031.19/E0427): the same 1900-1948
    # public boundary as the registered scenarios, for the
    # true-solar input shape. scenario_birth_instants does not
    # cover it (the input carries tz_name/tz_offset, not the
    # registered birth-field pairs), so the local civil year is
    # computed here in the request's own time-zone frame: the IANA
    # zone when tz_name is given, else the explicit fixed offset.
    # Inputs that cannot be parsed are skipped: this runs only
    # after a successful execution, whose own validation already
    # rejected any incoherent birth input.
    from datetime import datetime as _datetime
    from zoneinfo import ZoneInfo as _ZoneInfo
    value=inputs.get('value')
    if not isinstance(value,str):
        return []
    try:instant=_datetime.fromisoformat(value)
    except ValueError:return []
    if instant.tzinfo is None:
        return []
    zone=inputs.get('tz_name')
    try:
        if isinstance(zone,str) and zone:
            frame=_ZoneInfo(zone)
        elif isinstance(inputs.get('tz_offset'),(int,float)):
            from datetime import timedelta as _timedelta
            from datetime import timezone as _timezone
            frame=_timezone(_timedelta(
                hours=float(inputs['tz_offset'])))
        else:
            frame=_ZoneInfo('Asia/Shanghai')
        year=instant.astimezone(frame).year
    except Exception:return []
    return [year] if unverified_period_year(year) else []


def response_for(raw):
    warnings=[]
    if raw['mode']=='research':warnings.append('研究模式：实验或待核约定不代表已审 Canonical，不得自动晋级。')
    warnings.extend(dict.fromkeys(step['evidence_scope'] for step in raw['trace'] if 'D' in step.get('evidence_scope','')))
    return ExecuteResponse(domain=raw['domain'],variant=raw['variant'],mode=raw['mode'],deterministic=True,
        chart=raw['result'],rule_matches=raw['rule_matches'],
        trace=[{**step,'variant':raw['variant']} for step in raw['trace']],evidence=raw['evidence'],
        warnings=warnings,limitations=[raw['scope'],*raw['unresolved']],
        calendar=raw.get('input_calendar') or raw['result'].get('calendar'))


# TJ-031.19 (E0427 closing fix): the explicit, named admission
# point for public sub-functions of a registered scenario on POST
# /api/v1/scenarios/public. "true-solar" is a research sub-function
# of bazi-profile, NOT a 12th scenario: it has no page of its own
# and no SCENARIOS registry entry (B016 pins the registry to
# exactly 11 page-bearing scenarios). Only an id named here may
# bypass the registry check, and each id maps to exactly one
# executor; every other unregistered id is rejected with
# unsupported_public_scenario, so no arbitrary scenario_id can
# reach an executor. Admit a new sub-function here only by a
# reviewed admission decision -- never by adding another inline
# dispatch in the handler.
# TJ-031.25 R9 (E0433): "dayun" is the second admission, by user
# decision 2026-12-06 -- the independent interface that lets the
# yearly page obtain the dayun presentation directly, without the
# yearly scenario accepting traditional_role (G10 contract
# unchanged) and without depending on the bazi page's session cache.
# It returns exactly the already-adjudicated public dayun
# presentation (same gate, same validated shape); the yearly page
# calls it with a role selected on that page (the role is never
# stored). It is likewise NOT a 12th scenario and has no page of
# its own.
PUBLIC_SCENARIO_SUBFUNCTIONS = {
    "true-solar": execute_true_solar_scenario,
    "dayun": execute_dayun_scenario,
}


class BazhaiCultureLookupRequest(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    trigram: StrictStr = Field(min_length=1, max_length=1)


class BaziCultureLookupRequest(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    ganzhi: StrictStr


class BaziGanzhiGlossRequest(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    kind: StrictStr
    symbol: StrictStr


class BaziFourNameCultureRequest(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True)
    name: StrictStr


class LiurenMonthGeneralCultureRequest(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    kind: StrictStr
    name: StrictStr
    branch: StrictStr


class LiurenHeavenlyGeneralsCultureRequest(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    term: StrictStr


def create_app(provider=None,*,explanation_timeout=None,admin_read_token=None,admin_read_scopes=None,admin_role_tokens=None,admin_audit_log=None,admin_draft_store=None,admin_db_path=None):
    app=FastAPI(title='Tianji deterministic knowledge API',version='1.0.0',
        description='Canonical calculation → RuleMatch → trace → Evidence; AI may explain but may not compute charts.')
    app.state.provider=provider
    app.state.admin_read_token=admin_read_token if admin_read_token is not None else os.environ.get('TIANJI_ADMIN_READ_TOKEN')
    # Scope model (TJ-026.3): server-side configuration of the read token.
    # None means all scopes (backward compatible single-token deployments).
    # Explicit param wins; otherwise TIANJI_ADMIN_READ_SCOPES (comma list).
    app.state.admin_read_scopes=(parse_admin_scopes(os.environ.get('TIANJI_ADMIN_READ_SCOPES')) if admin_read_scopes is None else frozenset(s for s in admin_read_scopes if s in ADMIN_READ_SCOPES))
    # Role model (TJ-026.4 batch 1): server-side token-to-role mapping.
    # None means fall back to TIANJI_ADMIN_ROLE_TOKENS (comma list of
    # token:role pairs); an empty mapping means roles are not configured.
    app.state.admin_role_tokens = (parse_admin_role_tokens(os.environ.get('TIANJI_ADMIN_ROLE_TOKENS')) if admin_role_tokens is None else dict(admin_role_tokens))
    # Durable admin storage (TJ-026.5): one SQLite file backs both
    # the append-only audit log and the draft store. Explicit stores
    # win (tests / embedding); otherwise the path resolves as
    # explicit param, then TIANJI_ADMIN_DB_PATH, then the default
    # file. The default is durable — module-level app=create_app()
    # must persist. If only one explicit store is given, the other
    # falls back to memory (no surprise file creation for callers
    # that pass a single store).
    if admin_audit_log is None and admin_draft_store is None:
        db_path = admin_db_path or os.environ.get('TIANJI_ADMIN_DB_PATH') or DEFAULT_DB_PATH
        app.state.audit_log = SqliteAuditLog(db_path)
        app.state.draft_store = SqliteDraftStore(db_path)
    else:
        app.state.audit_log = admin_audit_log if admin_audit_log is not None else AuditLog()
        app.state.draft_store = admin_draft_store if admin_draft_store is not None else DraftStore()
    origins=[origin.strip() for origin in os.environ.get('TIANJI_CORS_ORIGINS','').split(',') if origin.strip()]
    if origins:app.add_middleware(CORSMiddleware,allow_origins=origins,allow_methods=['GET','POST'],allow_headers=['Content-Type','Authorization'])

    # TJ-031.51: baseline security response headers on every API
    # response (audit P2: none were set). App layer is the minimal
    # layer this repo controls -- the web tier's nginx lives in the
    # private deploy compose. No CSP/HSTS here: CSP needs the web
    # tier's asset policy and HSTS belongs to the TLS terminator;
    # setting either blind at this layer could break pages.
    _SECURITY_HEADERS={'X-Content-Type-Options':'nosniff',
        'X-Frame-Options':'SAMEORIGIN',
        'Referrer-Policy':'strict-origin-when-cross-origin',
        'Permissions-Policy':'camera=(), microphone=(), geolocation=()'}
    @app.middleware('http')
    async def security_headers(request,call_next):
        response=await call_next(request)
        for name,value in _SECURITY_HEADERS.items():
            response.headers.setdefault(name,value)
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request,error):
        # Never echo submitted values (including accidental keys/secrets) in error bodies.
        return JSONResponse(status_code=422,content={'detail':[{'loc':list(e['loc']),'type':e['type'],'msg':e['msg']} for e in error.errors()]})

    @app.exception_handler(RuntimeUnavailable)
    async def unavailable(request,error):
        return JSONResponse(status_code=503,content={'detail':{'code':'runtime_unavailable','message':str(error)}})

    @app.get('/health',tags=['system'])
    def health():
        resolver=EvidenceResolver()
        payload=load_catalog(ROOT);path=ROOT/'build/production_rag.jsonl'
        rag_ready=path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest()==payload['retrieval_index_sha256']
        return {'status':'ok','engine':'ready','domains':list(PROVIDERS),
                'production_runtime':'reviewed','rag_ready':rag_ready,
                'explanation_configured':app.state.provider is not None or provider_configured()}

    @app.get('/api/v1/capabilities',tags=['system'])
    def capabilities():
        resolver=EvidenceResolver()
        return {'api_version':'v1','default_mode':'production','ai_may_compute_chart':False,
            'explanation':{'provider_drivers':list(DRIVERS),'configured':app.state.provider is not None or provider_configured(),'keys_in_request':False,'prompt_versions':list(PROMPTS),'default_prompt':os.environ.get('TIANJI_EXPLANATION_PROMPT_VERSION',DEFAULT_PROMPT),'automatic_release_allowed':False,'production_prompt_versions':[DEFAULT_PROMPT]},
            'domains':[{'domain':domain,'variants':[c['variant']],'default_variant':c['variant'],
                        'scope':c.get('scope',''),'limitations':c.get('unresolved',[]),
                        'example':{'domain':domain,'variant':c['variant'],'input':EXAMPLES[domain],'explain':False,'mode':'production'}}
                       for domain,c in sorted(resolver.contracts.items())]}

    @app.get('/api/v1/scenarios',tags=['scenarios'])
    def scenarios():
        return {'api_version':'v1','scenarios':scenario_registry()}

    def require_admin_read_token(authorization,scope=None):
        outcome,detail=resolve_admin_access(app.state.admin_read_token,app.state.admin_read_scopes,authorization,scope)
        if outcome=='not_configured':
            raise HTTPException(503,detail={'code':'admin_auth_not_configured','message':'Admin read access is not configured'})
        if outcome=='unauthorized':
            if detail=='missing':
                raise HTTPException(401,detail={'code':'admin_unauthorized','message':'Admin bearer token required'},headers={'WWW-Authenticate':'Bearer'})
            raise HTTPException(401,detail={'code':'admin_unauthorized','message':'Invalid admin bearer token'},headers={'WWW-Authenticate':'Bearer'})
        if outcome=='forbidden':
            raise HTTPException(403,detail={'code':'admin_forbidden','message':f'Admin token scope does not include {detail}'})

    def require_role(authorization, operation):
        # TJ-026.4 batch 1: role-gated write checkpoint. Every attempt is
        # audited (allowed or denied); `who` is a role name or 'unknown',
        # never a raw token. 403 reuses the admin_forbidden semantics.
        outcome, detail = resolve_role_access(app.state.admin_role_tokens, authorization, operation)
        what = f'write_probe:{operation}'
        if outcome == 'not_configured':
            app.state.audit_log.record('unknown', what, 'denied', 'not_configured')
            raise HTTPException(503, detail={'code': 'admin_role_not_configured', 'message': 'Admin role access is not configured'})
        if outcome == 'unauthorized':
            app.state.audit_log.record('unknown', what, 'denied', detail)
            if detail == 'missing':
                raise HTTPException(401, detail={'code': 'admin_unauthorized', 'message': 'Admin bearer token required'}, headers={'WWW-Authenticate': 'Bearer'})
            raise HTTPException(401, detail={'code': 'admin_unauthorized', 'message': 'Invalid admin bearer token'}, headers={'WWW-Authenticate': 'Bearer'})
        if outcome == 'forbidden':
            app.state.audit_log.record(_role_name_for(authorization), what, 'denied', 'forbidden')
            raise HTTPException(403, detail={'code': 'admin_forbidden', 'message': f'Admin role does not allow {operation}'})
        app.state.audit_log.record(detail, what, 'allowed')
        return detail

    def _role_name_for(authorization):
        # Best-effort role lookup for audit records of denied attempts
        # (the credential was valid, only the operation was forbidden).
        if not authorization or not authorization.startswith('Bearer '):
            return 'unknown'
        supplied = authorization[len('Bearer '):]
        for token, role in app.state.admin_role_tokens.items():
            if secrets.compare_digest(supplied, token):
                return role
        return 'unknown'

    def check_draft_role(authorization, operation, what):
        # TJ-026.4 batch 2: like require_role, but the caller records
        # the 'allowed' entry only after the business step succeeds, so
        # one draft attempt leaves exactly one audit record whether it
        # succeeds (allowed) or fails at the business step (denied).
        # Denied auth attempts are recorded here, as in batch 1.
        outcome, detail = resolve_role_access(app.state.admin_role_tokens, authorization, operation)
        if outcome == 'not_configured':
            app.state.audit_log.record('unknown', what, 'denied', 'not_configured')
            raise HTTPException(503, detail={'code': 'admin_role_not_configured', 'message': 'Admin role access is not configured'})
        if outcome == 'unauthorized':
            app.state.audit_log.record('unknown', what, 'denied', detail)
            if detail == 'missing':
                raise HTTPException(401, detail={'code': 'admin_unauthorized', 'message': 'Admin bearer <redacted> required'}, headers={'WWW-Authenticate': 'Bearer'})
            raise HTTPException(401, detail={'code': 'admin_unauthorized', 'message': 'Invalid admin bearer <redacted>'}, headers={'WWW-Authenticate': 'Bearer'})
        if outcome == 'forbidden':
            app.state.audit_log.record(_role_name_for(authorization), what, 'denied', 'forbidden')
            raise HTTPException(403, detail={'code': 'admin_forbidden', 'message': f'Admin role does not allow {operation}'})
        return detail

    def require_valid_role(authorization):
        # TJ-026.4 batch 2: draft reads (list/get) need a valid role
        # token but no write operation, and are not audited: only write
        # attempts leave audit traces (batch-1 rule).
        if not app.state.admin_role_tokens:
            raise HTTPException(503, detail={'code': 'admin_role_not_configured', 'message': 'Admin role access is not configured'})
        role = _role_name_for(authorization)
        if role == 'unknown':
            if not authorization or not authorization.startswith('Bearer ') or not authorization[len('Bearer '):]:
                raise HTTPException(401, detail={'code': 'admin_unauthorized', 'message': 'Admin bearer <redacted> required'}, headers={'WWW-Authenticate': 'Bearer'})
            raise HTTPException(401, detail={'code': 'admin_unauthorized', 'message': 'Invalid admin bearer <redacted>'}, headers={'WWW-Authenticate': 'Bearer'})
        return role

    def require_internal_execution(authorization):
        # Detailed Evidence / internal trace is only callable with a separate
        # server-held credential in the sealed backend deployment.
        if os.environ.get('TIANJI_RUNTIME_MODE') != 'sealed':
            return
        configured=os.environ.get('TIANJI_INTERNAL_EXECUTE_TOKEN')
        if not configured:
            raise HTTPException(503,detail={'code':'internal_execution_not_configured'})
        if (not authorization or not authorization.startswith('Bearer ')
                or not secrets.compare_digest(authorization[7:],configured)):
            raise HTTPException(401,detail={'code':'internal_execution_unauthorized'},
                                headers={'WWW-Authenticate':'Bearer'})

    @app.post('/api/v1/fengshui/bazhai-culture',tags=['public-culture'])
    def fengshui_bazhai_culture(request: BazhaiCultureLookupRequest):
        # Independent historical vocabulary lookup, never a compass calculation.
        from .fengshui_bazhai_culture import lookup, TRIGRAMS
        if request.trigram not in TRIGRAMS:
            raise HTTPException(422,detail='请选择八个卦名之一')
        result=lookup(request.trigram,load_catalog(ROOT)['model'])
        return JSONResponse(content=result,headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/bazi/cultural-lookup',tags=['public-culture'])
    def bazi_cultural_lookup(request: BaziCultureLookupRequest):
        # No natal input and no chart/AI provider interaction. Runtime
        # catalog verifies the independently pinned private source release.
        from .bazi_cultural_lookup import lookup
        from .foundations import CYCLE
        if request.ganzhi not in CYCLE:
            raise HTTPException(422,detail='请选择一个合法的六十干支')
        result=lookup(request.ganzhi,load_catalog(ROOT)['model'])
        return JSONResponse(content=result,headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/bazi/ganzhi-name-culture',tags=['public-culture'])
    def bazi_ganzhi_name_culture(request: BaziGanzhiGlossRequest):
        from .bazi_ganzhi_gloss import lookup, valid
        if not valid(request.kind,request.symbol):
            raise HTTPException(422,detail='请选择一个合法的单字天干或地支')
        return JSONResponse(content=lookup(request.kind,request.symbol,load_catalog(ROOT)['model']),
                            headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/bazi/four-name-culture',tags=['public-culture'])
    def bazi_four_name_culture(request: BaziFourNameCultureRequest):
        # Four historic names, not a chart or interpretation; source-verified catalog only.
        from .bazi_four_name_culture import lookup, valid
        if not valid(request.name):
            raise HTTPException(422,detail='请选择印、食、官、财四类之一')
        return JSONResponse(content=lookup(request.name,load_catalog(ROOT)['model']),
                            headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/bazi/officer-wealth-culture',tags=['public-culture'])
    def bazi_officer_wealth_culture(request: BaziFourNameCultureRequest):
        from .bazi_officer_wealth_culture import lookup, valid
        if not valid(request.name):
            raise HTTPException(422,detail='请选择正官、偏官、正财、偏财之一')
        return JSONResponse(content=lookup(request.name,load_catalog(ROOT)['model']),
                            headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/bazi/shishang-culture',tags=['public-culture'])
    def bazi_shishang_culture(request: BaziFourNameCultureRequest):
        from .bazi_shishang_culture import lookup, valid
        if not valid(request.name):
            raise HTTPException(422,detail='请选择伤官或食神')
        return JSONResponse(content=lookup(request.name,load_catalog(ROOT)['model']),
                            headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/bazi/yin-daoshi-culture',tags=['public-culture'])
    def bazi_yin_daoshi_culture(request: BaziFourNameCultureRequest):
        from .bazi_yin_daoshi_culture import lookup, valid
        if not valid(request.name):
            raise HTTPException(422,detail='请选择印绶或倒食')
        return JSONResponse(content=lookup(request.name,load_catalog(ROOT)['model']),
                            headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/liuren/month-general-culture',tags=['public-culture'])
    def liuren_month_general_culture(request: LiurenMonthGeneralCultureRequest):
        from .liuren_month_general_culture import lookup, is_valid_pair
        if not is_valid_pair(request.kind, request.name, request.branch):
            raise HTTPException(422,detail='请选择名称和地支均严格匹配的月将文化名目')
        result=lookup(request.kind,request.name,request.branch,load_catalog(ROOT)['model'])
        return JSONResponse(content=result,headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/liuren/heavenly-generals-culture',tags=['public-culture'])
    def liuren_heavenly_generals_culture(request: LiurenHeavenlyGeneralsCultureRequest):
        from .liuren_heavenly_generals_culture import lookup, TERMS
        if request.term not in TERMS:
            raise HTTPException(422,detail='请选择一个审定天将名目')
        result=lookup(request.term,load_catalog(ROOT)['model'])
        return JSONResponse(content=result,headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/dream/culture',response_model=PublicDreamCultureResponse,
              tags=['public-dream'])
    async def public_dream_culture(request: PublicDreamCultureRequest):
        # This is a distinct public projection, not an alias to the internal research API.
        # Never expose source refs, canonical paths, entity/rule IDs, raw text or trace.
        if len(request.dream_text.strip()) < 2:
            raise HTTPException(422,detail={'code':'invalid_dream_input',
                                            'message':'Describe the dream in 2–500 characters'})
        try:
            reviewed = await run_in_threadpool(retrieve_dream_culture, request.dream_text.strip())
        except RetrievalUnavailable:
            raise HTTPException(503,detail={'code':'reviewed_retrieval_unavailable',
                                            'message':'Reviewed dream lookup temporarily unavailable'})
        except RuntimeUnavailable:
            # Let the existing runtime-unavailable handler return HTTP 503.
            # RuntimeUnavailable is a ValueError subclass, not bad dream input.
            raise
        except (ValueError,TypeError):
            raise HTTPException(422,detail={'code':'invalid_dream_input',
                                            'message':'Invalid dream narrative'})
        if (reviewed.get('mode') != 'research' or reviewed.get('public_enabled') is not False
                or reviewed.get('ai_enabled') is not False or reviewed.get('chart_generated') is not False):
            raise HTTPException(503,detail={'code':'dream_review_contract_mismatch',
                                            'message':'Reviewed cultural lookup unavailable'})
        matches=[]
        for candidate in reviewed['matched_interpretations']:
            if (candidate.get('match_kind') != 'reviewed_cultural_scene_retrieval'
                    or candidate.get('personal_prediction') is not False
                    or not candidate.get('evidence_ids')
                    or not all(eid in reviewed['evidence'] for eid in candidate['evidence_ids'])):
                raise HTTPException(503,detail={'code':'dream_evidence_contract_mismatch',
                                                'message':'Reviewed cultural lookup unavailable'})
            # Only echo exact portions of this caller's narrative that the
            # reviewed scene matcher actually marked as input evidence.
            # Reject malformed positions rather than claiming an unmatched scene.
            matched_texts = []
            for hit in candidate.get('input_matches', []):
                for span in hit.get('input_spans', []):
                    start, end, quote = span.get('start'), span.get('end'), span.get('text')
                    if (type(start) is not int or type(end) is not int
                            or not isinstance(quote, str) or not quote
                            or start < 0 or end > len(request.dream_text.strip())
                            or end <= start or request.dream_text.strip()[start:end] != quote):
                        raise HTTPException(503,detail={'code':'dream_input_evidence_mismatch',
                                                        'message':'Reviewed cultural lookup unavailable'})
                    if quote not in matched_texts:
                        matched_texts.append(quote)
            if not matched_texts:
                raise HTTPException(503,detail={'code':'dream_input_evidence_missing',
                                                'message':'Reviewed cultural lookup unavailable'})
            matches.append(PublicDreamCultureMatch(
                scene=candidate['scene'],
                matched_texts=matched_texts,
                cultural_reading=candidate['interpretation'],
                short_quote=candidate['original_text_short_quote'],
                source_title=dream_public_source_title(reviewed['evidence'], candidate),
                evidence_level=candidate['evidence_level'],
            ))
        # A mention is never a review or interpretation. Only project fixed
        # topic labels and exact caller-owned substrings; no pending sources,
        # source IDs, internal evidence, or raw source bodies enter the response.
        input_topics = []
        for item in reviewed.get('unreviewed_input_topics', []):
            if (not isinstance(item, dict)
                    or item.get('label') not in ('考试', '怀孕', '结婚', '工作', '被追', '故人')
                    or item.get('status') != 'input_observation_only'
                    or item.get('reviewed_interpretation_available') is not False
                    or item.get('evidence_ids') != []):
                raise HTTPException(503, detail={'code':'unreviewed_topic_contract_mismatch'})
            original = request.dream_text.strip()
            texts = []
            for span in item.get('input_spans', []):
                start, end, quote = span.get('start'), span.get('end'), span.get('text')
                if (type(start) is not int or type(end) is not int
                        or not isinstance(quote, str) or not quote or
                        start < 0 or end <= start or end > len(original)
                        or original[start:end] != quote):
                    raise HTTPException(503, detail={'code':'unreviewed_topic_input_mismatch'})
                if quote not in texts:
                    texts.append(quote)
            if not texts:
                raise HTTPException(503, detail={'code':'unreviewed_topic_input_missing'})
            input_topics.append(PublicDreamInputTopic(label=item['label'], matched_texts=texts))
        response=PublicDreamCultureResponse(
            status='reviewed_cultural_matches' if matches else 'no_reviewed_interpretation',
            matches=matches, unreviewed_topics=input_topics)
        return JSONResponse(content=response.model_dump(),headers={'Cache-Control':'no-store'})

    @app.post('/api/v1/dream/interpret',response_model=PublicDreamInterpretResponse,
              tags=['public-dream'])
    async def public_dream_interpret(request: PublicDreamCultureRequest):
        # User-facing dream interpretation (TJ-028.1 user slice). Same
        # reviewed retrieval and the same fail-closed contract as the
        # public cultural lookup above, projected for the new user page:
        # typed symbols, deterministic same-source relations, explicit
        # boundaries, and a typed AI-interpretation slot that stays
        # not_enabled while ai_enabled is False. The caller's narrative
        # is never echoed back and never stored.
        if len(request.dream_text.strip()) < 2:
            raise HTTPException(422,detail={'code':'invalid_dream_input',
                                            'message':'Describe the dream in 2–500 characters'})
        try:
            reviewed = await run_in_threadpool(retrieve_dream_culture, request.dream_text.strip())
        except RetrievalUnavailable:
            raise HTTPException(503,detail={'code':'reviewed_retrieval_unavailable',
                                            'message':'Reviewed dream lookup temporarily unavailable'})
        except RuntimeUnavailable:
            # Let the existing runtime-unavailable handler return HTTP 503.
            # RuntimeUnavailable is a ValueError subclass, not bad dream input.
            raise
        except (ValueError,TypeError):
            raise HTTPException(422,detail={'code':'invalid_dream_input',
                                            'message':'Invalid dream narrative'})
        if (reviewed.get('mode') != 'research' or reviewed.get('public_enabled') is not False
                or reviewed.get('ai_enabled') is not False or reviewed.get('chart_generated') is not False):
            raise HTTPException(503,detail={'code':'dream_review_contract_mismatch',
                                            'message':'Reviewed cultural lookup unavailable'})
        symbols=[]
        for candidate in reviewed['matched_interpretations']:
            if (candidate.get('match_kind') != 'reviewed_cultural_scene_retrieval'
                    or candidate.get('personal_prediction') is not False
                    or not candidate.get('evidence_ids')
                    or not all(eid in reviewed['evidence'] for eid in candidate['evidence_ids'])
                    or not isinstance(candidate.get('symbol'), str) or not candidate['symbol']):
                raise HTTPException(503,detail={'code':'dream_evidence_contract_mismatch',
                                                'message':'Reviewed cultural lookup unavailable'})
            # Only echo exact portions of this caller's narrative that the
            # reviewed scene matcher actually marked as input evidence.
            matched_texts = []
            for hit in candidate.get('input_matches', []):
                for span in hit.get('input_spans', []):
                    start, end, quote = span.get('start'), span.get('end'), span.get('text')
                    if (type(start) is not int or type(end) is not int
                            or not isinstance(quote, str) or not quote
                            or start < 0 or end > len(request.dream_text.strip())
                            or end <= start or request.dream_text.strip()[start:end] != quote):
                        raise HTTPException(503,detail={'code':'dream_input_evidence_mismatch',
                                                        'message':'Reviewed cultural lookup unavailable'})
                    if quote not in matched_texts:
                        matched_texts.append(quote)
            if not matched_texts:
                raise HTTPException(503,detail={'code':'dream_input_evidence_missing',
                                                'message':'Reviewed cultural lookup unavailable'})
            symbols.append(PublicDreamInterpretSymbol(
                symbol=candidate['symbol'],
                scene=candidate['scene'],
                matched_texts=matched_texts,
                cultural_reading=candidate['interpretation'],
                short_quote=candidate['original_text_short_quote'],
                source_title=dream_public_source_title(reviewed['evidence'], candidate),
                evidence_level=candidate['evidence_level'],
            ))
        # Relations are provenance only: symbols sharing one reviewed
        # source title are grouped; nothing else is linked. A shared
        # source never implies a shared meaning.
        grouped: dict[str, list[str]] = {}
        for symbol in symbols:
            if symbol.source_title:
                grouped.setdefault(symbol.source_title, []).append(symbol.scene)
        relations = [
            PublicDreamRelation(
                kind='same_source', source_title=title, scenes=scenes,
                note=f'以下梦象均出自同一典籍“{title}”，出处相同，含义各自独立。')
            for title, scenes in grouped.items() if len(scenes) >= 2
        ]
        input_topics = []
        for item in reviewed.get('unreviewed_input_topics', []):
            if (not isinstance(item, dict)
                    or item.get('label') not in ('考试', '怀孕', '结婚', '工作', '被追', '故人')
                    or item.get('status') != 'input_observation_only'
                    or item.get('reviewed_interpretation_available') is not False
                    or item.get('evidence_ids') != []):
                raise HTTPException(503, detail={'code':'unreviewed_topic_contract_mismatch'})
            original = request.dream_text.strip()
            texts = []
            for span in item.get('input_spans', []):
                start, end, quote = span.get('start'), span.get('end'), span.get('text')
                if (type(start) is not int or type(end) is not int
                        or not isinstance(quote, str) or not quote or
                        start < 0 or end <= start or end > len(original)
                        or original[start:end] != quote):
                    raise HTTPException(503, detail={'code':'unreviewed_topic_input_mismatch'})
                if quote not in texts:
                    texts.append(quote)
            if not texts:
                raise HTTPException(503, detail={'code':'unreviewed_topic_input_missing'})
            input_topics.append(PublicDreamInputTopic(label=item['label'], matched_texts=texts))
        boundaries = reviewed.get('limitations')
        if (not isinstance(boundaries, list) or not boundaries
                or not all(isinstance(line, str) and line for line in boundaries)):
            raise HTTPException(503,detail={'code':'dream_review_contract_mismatch',
                                            'message':'Reviewed cultural lookup unavailable'})
        response=PublicDreamInterpretResponse(
            status='reviewed_cultural_matches' if symbols else 'no_reviewed_interpretation',
            symbols=symbols, relations=relations, unreviewed_topics=input_topics,
            boundaries=list(boundaries))
        return JSONResponse(content=response.model_dump(),headers={'Cache-Control':'no-store'})

    def _enforce_ai_rate_limit(store, *, token, scene):
        # D4 (E0449): map the limiter's refusal onto HTTP. Missing
        # identity is a client-input problem (422); an exhausted
        # quota -- per-user, per-scene, or the global daily cap --
        # is a rate limit (429); the cumulative hard budget being
        # spent is a service outage until the operator raises it
        # (503); a counter-store or configuration failure fails
        # closed (503) -- no model call is made in any of these
        # cases.
        from .ai_rate_limit import RateLimitError
        try:
            store.check_and_reserve(user_token=token, scene=scene)
        except RateLimitError as error:
            if error.code == 'rate_limit_identity_missing':
                raise HTTPException(422, detail={
                    'code': error.code,
                    'message': 'AI 解读需要匿名标识：请提供 X-Tianji-Anon 请求头。'})
            if error.code in ('rate_limit_daily_exceeded',
                              'rate_limit_scene_exceeded'):
                raise HTTPException(429, detail={
                    'code': error.code,
                    'message': '今日 AI 解读次数已用完，请明天再试。'})
            if error.code == 'rate_limit_global_daily_exceeded':
                raise HTTPException(429, detail={
                    'code': error.code,
                    'message': '今日 AI 解读总次数已用完，请明天再试。'})
            if error.code == 'rate_limit_hard_budget_exceeded':
                raise HTTPException(503, detail={
                    'code': error.code,
                    'message': 'AI 解读总额度已用完，请联系管理员。'})
            raise HTTPException(503, detail={
                'code': 'rate_limit_unavailable',
                'message': 'AI 解读限流暂不可用，请稍后再试。'})

    @app.get('/api/v1/ai/status', response_model=AiVendorStatusResponse,
              tags=['ai-interpretation'])
    def ai_vendor_status():
        # TJ-031.20 (E0428, Lane B): read-only AI vendor status for the
        # admin AI config page and the public AI sections. Lane A's
        # manager is read lazily; when it is absent the response says
        # so honestly instead of inventing values. No secrets, no
        # keys, no model calls: this endpoint never calls a model.
        from .ai_interpretation import get_vendor_status, is_ai_enabled
        vendor = get_vendor_status()
        enabled = is_ai_enabled()
        if vendor is None:
            return AiVendorStatusResponse(
                ai_enabled=False, vendor_available=False, vendors=[],
                message='AI 供应商状态暂不可用：供应商配置尚未就绪。')
        vendors = vendor.get('vendors') or []
        return AiVendorStatusResponse(
            ai_enabled=enabled, vendor_available=bool(vendors),
            vendors=vendors,
            message='AI 解读已启用。' if enabled else 'AI 解读尚未启用。')

    @app.post('/api/v1/ai/interpret', response_model=AiInterpretResponse,
              tags=['ai-interpretation'])
    async def ai_interpret(request: AiInterpretRequest,
                           anon_token: str | None = Header(
                               default=None, alias='X-Tianji-Anon')):
        # TJ-031.20 (E0428, Lane B): AI INTERPRETS ONLY. The
        # deterministic payload is re-executed server-side from the
        # scene + input (never trusted from the client); the model is
        # called only when Lane A's gate reports enabled, and only
        # through the injected call_fn. With the gate closed the
        # response is the honest not_enabled shape with zero model
        # calls. The deterministic result is never modified.
        from .ai_interpretation import (
            interpret_scene, is_ai_enabled, resolve_call_fn,
            to_public_ai_interpretation)
        from .ai_xiyong_refusal import A_SCENES
        from .ai_interpret_prompts import SCENES
        scene = request.scene
        if scene not in SCENES:
            raise HTTPException(422, detail={'code': 'unsupported_ai_scene',
                                             'message': 'Unsupported AI scene'})
        spec = SCENES[scene]
        deterministic = None
        evidence = None
        dream_text = None
        if spec['kind'] == 'dream':
            if not request.dream_text or len(request.dream_text.strip()) < 2:
                raise HTTPException(422, detail={'code': 'invalid_dream_input',
                                                 'message': 'Describe the dream in 2–500 characters'})
            dream_text = request.dream_text.strip()
            try:
                deterministic = await run_in_threadpool(
                    retrieve_dream_culture, dream_text)
            except RetrievalUnavailable:
                raise HTTPException(503, detail={'code': 'reviewed_retrieval_unavailable',
                                                 'message': 'Reviewed dream lookup temporarily unavailable'})
            except RuntimeUnavailable:
                raise
            except (ValueError, TypeError):
                raise HTTPException(422, detail={'code': 'invalid_dream_input',
                                                 'message': 'Invalid dream narrative'})
            if (deterministic.get('mode') != 'research'
                    or deterministic.get('public_enabled') is not False
                    or deterministic.get('ai_enabled') is not False
                    or deterministic.get('chart_generated') is not False):
                raise HTTPException(503, detail={'code': 'dream_review_contract_mismatch',
                                                 'message': 'Reviewed cultural lookup unavailable'})
            evidence = deterministic.get('evidence') or {}
        elif spec['kind'] == 'scenario':
            if not isinstance(request.input, dict):
                raise HTTPException(422, detail={'code': 'invalid_scenario_input',
                                                 'message': 'Scenario input is required'})
            try:
                raw = await run_in_threadpool(
                    execute_scenario, spec['scenario_id'], dict(request.input))
            except RuntimeUnavailable:
                raise
            except (ValueError, TypeError) as error:
                raise HTTPException(422, detail={'code': 'invalid_scenario_input',
                                                 'message': str(error)}) from error
            if scenario_unverified_period_years(
                    dict(request.input), spec['scenario_id']):
                raise HTTPException(422, detail={'code': UNVERIFIED_PERIOD_CODE,
                                                 'message': UNVERIFIED_PERIOD_MESSAGE})
            deterministic = raw.get('result') or {}
            evidence = raw.get('evidence') or {}
        else:  # domain scenes (liuyao / yijing)
            if not isinstance(request.input, dict):
                raise HTTPException(422, detail={'code': 'invalid_input',
                                                 'message': 'Domain input is required'})
            try:
                raw = await run_in_threadpool(
                    execute, spec['domain'], dict(request.input),
                    spec['variant'], allow_research=False)
            except RuntimeUnavailable:
                raise
            except (ValueError, TypeError) as error:
                raise HTTPException(422, detail={'code': 'invalid_input',
                                                 'message': str(error)}) from error
            deterministic = {'chart': raw.get('result') or {}}
            evidence = raw.get('evidence') or {}
        enabled = is_ai_enabled()
        call_fn = resolve_call_fn() if enabled else None
        rate_store = None
        if enabled:
            # D4 (E0449): per-user daily rate limit, enforced before
            # any model call and only when a call would actually be
            # made (AI off means no reservation, no store touch).
            # The limiter is a layer on top of the manager: it does
            # not touch the authorization budget ledger. A denied
            # request never reaches the model; a reserved request
            # whose judgement refuses with zero model calls is
            # refunded below (TJ-031.53), while one that actually
            # called the model stays charged even if it failed.
            from .ai_rate_limit import RateLimitStore
            rate_store = RateLimitStore.from_environment()
            _enforce_ai_rate_limit(
                rate_store,
                token=anon_token, scene=scene)

        def _run():
            import asyncio as _asyncio
            return _asyncio.run(interpret_scene(
                scene, deterministic, call_fn=call_fn, ai_enabled=enabled,
                evidence=evidence, dream_text=dream_text))
        try:
            result = await run_in_threadpool(_run)
        except Exception:
            # TJ-031.53: a judgement that raised before any model
            # call must not consume the D4 reservation.
            if rate_store is not None:
                try:
                    rate_store.refund(user_token=anon_token, scene=scene)
                except Exception:
                    pass
            raise
        if rate_store is not None and not result.get('model_calls'):
            # TJ-031.53 (D4 judge-before-charge): the reservation
            # is refunded when the interpretation judgement
            # refused without calling the model; a request that
            # actually called the model (model_calls >= 1, even
            # degraded) stays charged exactly once.
            try:
                rate_store.refund(user_token=anon_token, scene=scene)
            except Exception:
                pass
        # The HTTP handler returns one complete, validated result,
        # never raw provider chunks. Guard this final boundary as well
        # as the service; a future malformed caller cannot bypass A.
        if scene in A_SCENES:
            try:
                result = to_public_ai_interpretation(
                    result, expected_scene=scene, deterministic=deterministic,
                    evidence=evidence)
            except ValueError:
                raise HTTPException(503, detail={
                    'code': 'invalid_ai_interpretation',
                    'message': 'AI interpretation unavailable'}) from None
        response = AiInterpretResponse.model_validate(result)
        return JSONResponse(content=response.model_dump(),
                            headers={'Cache-Control': 'no-store'})

    @app.post('/api/v1/admin/research/dream',tags=['admin'])
    async def admin_research_dream(request: AdminDreamResearchRequest,
                                   authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='research')
        try:
            result = await run_in_threadpool(retrieve_dream_culture, request.dream_text)
        except RetrievalUnavailable:
            raise HTTPException(
                503,
                detail={'code':'reviewed_retrieval_unavailable',
                        'message':'Reviewed dream evidence index is unavailable'},
            )
        except (ValueError, TypeError):
            raise HTTPException(
                422,
                detail={'code':'invalid_dream_input',
                        'message':'Dream narrative is not valid for this research variant'},
            )
        if (result.get('mode') != 'research' or result.get('public_enabled') is not False
                or result.get('ai_enabled') is not False):
            raise HTTPException(503,detail={'code':'dream_research_contract_mismatch',
                                           'message':'Dream release restrictions not satisfied'})
        return {'api_version':'v1','read_only':True,'public_release':False,
                'research_only':True,'result':result}

    @app.post('/api/v1/admin/research/dream/ai-explain',tags=['admin'])
    async def admin_research_dream_ai_explain(request: AdminDreamResearchRequest,
                                              authorization: str | None = Header(default=None)):
        # Research-only AI dream explanation (TJ-028.1 sub-slice). The
        # audited lookup runs first, exactly as in the retrieval-only
        # endpoint; the controlled adapter then drafts an explanation
        # over the audited evidence. The result is a research draft for
        # later human review (TJ-028.3), never a public answer:
        # ai_enabled is False in every response, and with no provider
        # configured the adapter refuses without any model call.
        require_admin_read_token(authorization,scope='research')
        try:
            retrieval = await run_in_threadpool(retrieve_dream_culture, request.dream_text)
        except RetrievalUnavailable:
            raise HTTPException(
                503,
                detail={'code':'reviewed_retrieval_unavailable',
                        'message':'Reviewed dream evidence index is unavailable'},
            )
        except (ValueError, TypeError):
            raise HTTPException(
                422,
                detail={'code':'invalid_dream_input',
                        'message':'Dream narrative is not valid for this research variant'},
            )
        if (retrieval.get('mode') != 'research' or retrieval.get('public_enabled') is not False
                or retrieval.get('ai_enabled') is not False):
            raise HTTPException(503,detail={'code':'dream_research_contract_mismatch',
                                           'message':'Dream release restrictions not satisfied'})
        try:
            result = await explain_dream(request.dream_text, retrieval)
        except DreamAdapterError:
            raise HTTPException(
                422,
                detail={'code':'invalid_dream_input',
                        'message':'Dream narrative is not valid for this research variant'},
            )
        return {'api_version':'v1','read_only':True,'public_release':False,
                'research_only':True,'ai_enabled':False,'result':result}

    @app.post('/api/v1/admin/research/dream/review-drafts',tags=['admin'])
    def admin_research_dream_review_draft(request: dict,
                                          authorization: str | None = Header(default=None)):
        # TJ-028.3: save an ai-explain result as a review draft in the
        # existing draft store. Only an explained result with valid
        # claims and evidence may enter review: refusals, incomplete
        # evidence and invalid citations are rejected here (422) and
        # can never reach the approval flow. Role operation 'draft'
        # (editor, reviewer, publisher); the audit record carries the
        # draft id only, never the dream content.
        #
        # ChatGPT final review (2026-11-21): client-submitted
        # evidence is never trusted on its own. The server re-runs
        # the audited retrieval for the submitted dream text and
        # verifies every element, evidence record and claim quote
        # against it; a fully forged but internally consistent
        # payload fails (422 untrusted_evidence / invalid_citation).
        # With no audited retrieval available the draft is refused
        # (503), never downgraded to client self-attestation. The
        # created draft carries the server-persisted immutable
        # DREAM_REVIEW_MARKER, so its AI type can never be edited
        # away later.
        what = 'dream-review-draft:create'
        role = check_draft_role(authorization, 'draft', what)
        dream_text = request.get('dream_text') if isinstance(request, dict) else None
        if not isinstance(dream_text, str) or not dream_text.strip():
            app.state.audit_log.record(role, what, 'denied', 'invalid_review_body')
            raise HTTPException(
                422,
                detail={'code': 'invalid_review_body',
                        'message': 'review draft needs an ai-explain result object'},
            )
        try:
            retrieval = retrieve_dream_culture(dream_text)
        except RetrievalUnavailable:
            app.state.audit_log.record(role, what, 'denied', 'reviewed_retrieval_unavailable')
            raise HTTPException(
                503,
                detail={'code': 'reviewed_retrieval_unavailable',
                        'message': 'Reviewed dream evidence index is unavailable'},
            )
        except (ValueError, TypeError):
            app.state.audit_log.record(role, what, 'denied', 'invalid_dream_input')
            raise HTTPException(
                422,
                detail={'code': 'invalid_dream_input',
                        'message': 'Dream narrative is not valid for this research variant'},
            )
        if (retrieval.get('mode') != 'research' or retrieval.get('public_enabled') is not False
                or retrieval.get('ai_enabled') is not False):
            app.state.audit_log.record(role, what, 'denied', 'dream_research_contract_mismatch')
            raise HTTPException(503, detail={'code': 'dream_research_contract_mismatch',
                                             'message': 'Dream release restrictions not satisfied'})
        try:
            title, body = build_dream_review_draft(request, retrieval=retrieval)
        except DreamReviewError as error:
            app.state.audit_log.record(role, what, 'denied', error.code)
            if error.code == 'trusted_retrieval_unavailable':
                raise HTTPException(
                    503,
                    detail={'code': 'reviewed_retrieval_unavailable',
                            'message': 'Reviewed dream evidence index is unavailable'},
                ) from error
            raise HTTPException(
                422,
                detail={'code': error.code, 'message': str(error)},
            ) from error
        draft = app.state.draft_store.create(title, body, role,
                                             review_kind=DREAM_REVIEW_MARKER)
        app.state.audit_log.record(role, what, 'allowed', draft['id'])
        return _draft_response(draft)

    @app.get('/api/v1/admin/governance/conflicts',tags=['admin'])
    def admin_governance_conflicts(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='governance')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':school_conflicts(),
        }

    @app.get('/api/v1/admin/governance/rules',tags=['admin'])
    def admin_governance_rules(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='governance')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':reviewed_rules(),
        }

    @app.get('/api/v1/admin/governance/evidence',tags=['admin'])
    def admin_governance_evidence(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='governance')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':reviewed_evidence(),
        }

    @app.get('/api/v1/admin/governance/classics',tags=['admin'])
    def admin_governance_classics(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='governance')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':reviewed_classics(),
        }

    @app.get('/api/v1/admin/governance/chapters',tags=['admin'])
    def admin_governance_chapters(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='governance')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':reviewed_chapters(),
        }

    @app.get('/api/v1/admin/governance/terms',tags=['admin'])
    def admin_governance_terms(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='governance')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':reviewed_terms(),
        }

    @app.get('/api/v1/admin/governance/sources',tags=['admin'])
    def admin_governance_sources(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='governance')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':reviewed_sources(),
        }

    @app.get('/api/v1/admin/governance/layers',tags=['admin'])
    def admin_governance_layers(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='governance')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':reviewed_layers(),
        }

    @app.get('/api/v1/admin/governance/algorithms',tags=['admin'])
    def admin_governance_algorithms(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='governance')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':reviewed_algorithms(),
        }

    @app.get('/api/v1/admin/system/provider',tags=['admin'])
    def admin_provider_configuration(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='system')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':provider_configuration(),
        }

    @app.get('/api/v1/admin/system/prompts',tags=['admin'])
    def admin_prompt_registry(authorization: str | None = Header(default=None)):
        require_admin_read_token(authorization,scope='system')
        return {
            'api_version':'v1',
            'read_only':True,
            'public_release':False,
            'records':prompt_registry(),
        }

    @app.post('/api/v1/admin/write/probe', tags=['admin'])
    def admin_write_probe(request: AdminWriteProbeRequest, authorization: str | None = Header(default=None)):
        # TJ-026.4 batch 1: controlled write CHECKPOINT, not a business
        # write. No draft/approval/publish business exists behind this
        # endpoint; the response always reports write_applied=False so
        # the probe can never be mistaken for an applied write.
        role = require_role(authorization, request.operation)
        return {
            'api_version': 'v1',
            'probe': True,
            'operation': request.operation,
            'role': role,
            'write_applied': False,
            'note': 'Batch 1 checkpoint only: no draft, approval, publish, or rollback business exists yet.',
        }

    @app.get('/api/v1/admin/system/audit', tags=['admin'])
    def admin_audit_log(authorization: str | None = Header(default=None)):
        # TJ-026.4 batch 1: audit reads are gated by the TJ-026.3 read
        # token's system scope — an ordinary read role cannot read audit.
        require_admin_read_token(authorization, scope='system')
        return {
            'api_version': 'v1',
            'read_only': True,
            'public_release': False,
            'entries': app.state.audit_log.entries(),
        }

    def _draft_response(draft):
        # Draft records never carry audit content; the storage note is
        # part of every draft response so clients see which store
        # actually backs the records (TJ-026.5: SQLite by default).
        return {'api_version': 'v1', 'draft': draft, 'storage': app.state.draft_store.storage, 'storage_note': app.state.draft_store.storage_note}

    @app.get('/api/v1/admin/drafts', tags=['admin'])
    def admin_draft_list(authorization: str | None = Header(default=None)):
        # TJ-026.4 batch 2: draft reads need a valid role token but no
        # write operation, and are not audited (batch-1 rule: only
        # write attempts leave traces).
        require_valid_role(authorization)
        return {'api_version': 'v1', 'drafts': app.state.draft_store.list(), 'storage': app.state.draft_store.storage, 'storage_note': app.state.draft_store.storage_note}

    @app.get('/api/v1/admin/drafts/{draft_id}', tags=['admin'])
    def admin_draft_get(draft_id: str, authorization: str | None = Header(default=None)):
        require_valid_role(authorization)
        draft = app.state.draft_store.get(draft_id)
        if draft is None:
            raise HTTPException(404, detail={'code': 'draft_not_found', 'message': f'No draft with id {draft_id}'})
        return _draft_response(draft)

    @app.post('/api/v1/admin/drafts', tags=['admin'])
    def admin_draft_create(request: AdminDraftCreateRequest, authorization: str | None = Header(default=None)):
        # TJ-026.4 batch 2: create a draft (role operation 'draft').
        role = check_draft_role(authorization, 'draft', 'draft:create')
        try:
            draft = app.state.draft_store.create(request.title, request.body, role)
        except InvalidDraftInputError as error:
            app.state.audit_log.record(role, 'draft:create', 'denied', 'invalid_input')
            raise HTTPException(422, detail={'code': 'invalid_draft_input', 'message': str(error)}) from error
        app.state.audit_log.record(role, 'draft:create', 'allowed', draft['id'])
        return _draft_response(draft)

    @app.patch('/api/v1/admin/drafts/{draft_id}', tags=['admin'])
    def admin_draft_edit(draft_id: str, request: AdminDraftEditRequest, authorization: str | None = Header(default=None)):
        # TJ-026.4 batch 2: edit in place, legal only in 'draft' status.
        what = f'draft:edit:{draft_id}'
        role = check_draft_role(authorization, 'draft', what)
        if request.title is None and request.body is None:
            app.state.audit_log.record(role, what, 'denied', 'invalid_input')
            raise HTTPException(422, detail={'code': 'invalid_draft_input', 'message': 'Nothing to edit: supply title and/or body'})
        try:
            draft = app.state.draft_store.edit(draft_id, title=request.title, body=request.body, role=role)
        except DraftNotFoundError:
            app.state.audit_log.record(role, what, 'denied', 'draft_not_found')
            raise HTTPException(404, detail={'code': 'draft_not_found', 'message': f'No draft with id {draft_id}'})
        except InvalidTransitionError as error:
            app.state.audit_log.record(role, what, 'denied', 'invalid_transition')
            raise HTTPException(422, detail={'code': 'invalid_draft_transition', 'message': str(error)}) from error
        except InvalidDraftInputError as error:
            app.state.audit_log.record(role, what, 'denied', 'invalid_input')
            raise HTTPException(422, detail={'code': 'invalid_draft_input', 'message': str(error)}) from error
        app.state.audit_log.record(role, what, 'allowed')
        return _draft_response(draft)

    @app.post('/api/v1/admin/drafts/{draft_id}/rollback', tags=['admin'])
    def admin_draft_rollback(draft_id: str, request: AdminDraftRollbackRequest, authorization: str | None = Header(default=None)):
        # TJ-026.4 batch 3: rollback to a version snapshot. This route
        # MUST stay registered before the generic /{action} route below:
        # otherwise 'rollback' would be captured as an action and rejected
        # as unknown (fail-closed, but the dedicated endpoint would be
        # unreachable). Role operation 'rollback' is publisher-only
        # (batch-1 WRITE_OPERATIONS); the store enforces the rest:
        # rejected stays terminal, unknown versions fail closed, and
        # every rollback lands in 'draft' status. The audit record here
        # is the compensating record: appended only, carrying the draft
        # id and restored version and no draft content, exactly like the
        # batch-1 rule that audit records never contain draft content.
        what = f'draft:rollback:{draft_id}'
        role = check_draft_role(authorization, 'rollback', what)
        try:
            draft = app.state.draft_store.rollback(draft_id, request.version, role)
        except DraftNotFoundError:
            app.state.audit_log.record(role, what, 'denied', 'draft_not_found')
            raise HTTPException(404, detail={'code': 'draft_not_found', 'message': f'No draft with id {draft_id}'})
        except InvalidTransitionError as error:
            app.state.audit_log.record(role, what, 'denied', 'invalid_transition')
            raise HTTPException(422, detail={'code': 'invalid_draft_transition', 'message': str(error)}) from error
        app.state.audit_log.record(role, what, 'allowed', f'version:{request.version}')
        return _draft_response(draft)

    @app.post('/api/v1/admin/drafts/{draft_id}/{action}', tags=['admin'])
    def admin_draft_act(draft_id: str, action: str,
                        request: AdminDraftActionRequest | None = None,
                        authorization: str | None = Header(default=None)):
        # TJ-026.4 batch 2: submit/approve/reject/publish. The action
        # maps to a batch-1 write operation (DRAFT_ACTION_OPERATION);
        # unknown actions are rejected before any state is touched
        # (fail-closed) and audited as denied attempts.
        # TJ-028.3: dream review drafts carry a gate here. A draft
        # is a dream draft exactly when its server-persisted record
        # carries the DREAM_REVIEW_MARKER (never the editable body's
        # kind field), so no PATCH or rollback can clear the AI
        # review constraints. At approve and publish the body is
        # re-verified against a fresh server-side audited retrieval
        # (elements, evidence records and claim quotes must match
        # the trusted retrieval; with no retrieval available the
        # draft is refused, never downgraded to client
        # self-attestation). Approve/reject of a dream draft also
        # require a human reason, recorded on the transition and the
        # audit record. Plain-text drafts keep the old behaviour.
        operation = DRAFT_ACTION_OPERATION.get(action)
        what = f'draft:{action}:{draft_id}'
        if operation is None:
            if not app.state.admin_role_tokens:
                app.state.audit_log.record('unknown', what, 'denied', 'not_configured')
                raise HTTPException(503, detail={'code': 'admin_role_not_configured', 'message': 'Admin role access is not configured'})
            app.state.audit_log.record(_role_name_for(authorization), what, 'denied', 'unknown_action')
            raise HTTPException(403, detail={'code': 'admin_forbidden', 'message': f'Unknown draft action {action}'})
        role = check_draft_role(authorization, operation, what)
        reason = request.reason if request is not None else None
        existing = app.state.draft_store.get(draft_id)
        is_dream_draft = bool(existing) and existing.get('review_kind') == DREAM_REVIEW_MARKER
        if is_dream_draft and action in ('approve', 'publish'):
            # A marker draft whose body no longer parses as a dream
            # review body (kind removed, plain text, other kind)
            # cannot take the ordinary approval path: it fails here.
            try:
                result = extract_dream_review_result(existing['body'])
            except DreamReviewError as error:
                app.state.audit_log.record(role, what, 'denied', error.code)
                raise HTTPException(422, detail={'code': 'invalid_dream_review_content', 'message': str(error)}) from error
            if result is None:
                app.state.audit_log.record(role, what, 'denied', 'invalid_dream_review_content')
                raise HTTPException(422, detail={'code': 'invalid_dream_review_content',
                                                 'message': 'AI dream draft body is not a dream review body'})
            try:
                retrieval = retrieve_dream_culture(result['dream_text'])
            except RetrievalUnavailable:
                app.state.audit_log.record(role, what, 'denied', 'reviewed_retrieval_unavailable')
                raise HTTPException(503, detail={'code': 'reviewed_retrieval_unavailable',
                                                 'message': 'Reviewed dream evidence index is unavailable'})
            except (ValueError, TypeError) as error:
                app.state.audit_log.record(role, what, 'denied', 'invalid_dream_review_content')
                raise HTTPException(422, detail={'code': 'invalid_dream_review_content', 'message': str(error)}) from error
            if (retrieval.get('mode') != 'research' or retrieval.get('public_enabled') is not False
                    or retrieval.get('ai_enabled') is not False):
                app.state.audit_log.record(role, what, 'denied', 'dream_research_contract_mismatch')
                raise HTTPException(503, detail={'code': 'dream_research_contract_mismatch',
                                                 'message': 'Dream release restrictions not satisfied'})
            try:
                validate_result_against_retrieval(result, retrieval)
            except DreamReviewError as error:
                app.state.audit_log.record(role, what, 'denied', error.code)
                raise HTTPException(422, detail={'code': 'invalid_dream_review_content', 'message': str(error)}) from error
        if is_dream_draft and action in ('approve', 'reject'):
            try:
                reason = validate_review_reason(reason)
            except DreamReviewError as error:
                app.state.audit_log.record(role, what, 'denied', error.code)
                raise HTTPException(422, detail={'code': 'missing_review_reason', 'message': str(error)}) from error
        try:
            draft = app.state.draft_store.transition(draft_id, action, role, reason=reason)
        except DraftNotFoundError:
            app.state.audit_log.record(role, what, 'denied', 'draft_not_found')
            raise HTTPException(404, detail={'code': 'draft_not_found', 'message': f'No draft with id {draft_id}'})
        except InvalidTransitionError as error:
            app.state.audit_log.record(role, what, 'denied', 'invalid_transition')
            raise HTTPException(422, detail={'code': 'invalid_draft_transition', 'message': str(error)}) from error
        app.state.audit_log.record(role, what, 'allowed', reason)
        return _draft_response(draft)

    @app.post('/api/v1/scenarios/public',response_model=ScenarioExecuteResponse,tags=['public-execution'])
    async def public_scenario_request(request:ScenarioExecuteRequest,response:Response):
        available={item['id']:item for item in scenario_registry()}
        scenario=available.get(request.scenario_id)
        subfunction=PUBLIC_SCENARIO_SUBFUNCTIONS.get(request.scenario_id)
        if subfunction is not None:
            # Admitted sub-function (see PUBLIC_SCENARIO_SUBFUNCTIONS):
            # dispatched to its one named executor, never to the
            # registry path. Everything below the dispatch -- the
            # unverified-period boundary, the public projection and
            # the response shape -- is shared with the registered
            # scenarios.
            try:
                raw=await run_in_threadpool(subfunction,dict(request.input))
            except RuntimeUnavailable:raise
            except (ValueError,TypeError) as error:
                raise HTTPException(422,detail={'code':'invalid_scenario_input','message':str(error)}) from error
        elif scenario is None or scenario['status'] not in PUBLIC_SCENARIO_STATES:
            raise HTTPException(422,detail={'code':'unsupported_public_scenario'})
        else:
            try:
                raw=await run_in_threadpool(execute_scenario,request.scenario_id,dict(request.input))
            except RuntimeUnavailable:raise
            except (ValueError,TypeError) as error:
                raise HTTPException(422,detail={'code':'invalid_scenario_input','message':str(error)}) from error
        # TJ-031.7: the 1900-1948 public boundary is enforced only
        # after a successful execution, so the tz audit and every
        # other pre-existing rejection keep their exact behaviour.
        if scenario_unverified_period_years(dict(request.input),request.scenario_id):
            raise HTTPException(422,detail={'code':UNVERIFIED_PERIOD_CODE,'message':UNVERIFIED_PERIOD_MESSAGE})
        # The boundary helper is true-solar-specific and the
        # allowlist currently holds exactly that one entry; a
        # second admission must bring its own boundary check.
        if request.scenario_id in PUBLIC_SCENARIO_SUBFUNCTIONS and _true_solar_unverified_period_years(dict(request.input)):
            raise HTTPException(422,detail={'code':UNVERIFIED_PERIOD_CODE,'message':UNVERIFIED_PERIOD_MESSAGE})
        result=ScenarioExecuteResponse.model_validate(project_execution(raw))
        for note in _scenario_precision_notes(dict(request.input),request.scenario_id):
            if note not in result.warnings:result.warnings.append(note)
        response.headers['Cache-Control']='no-store'
        return result

    @app.post('/api/v1/scenarios/execute',response_model=ScenarioExecuteResponse,tags=['scenarios'])
    async def execute_scenario_request(request:ScenarioExecuteRequest,
                                       authorization: str | None = Header(default=None)):
        require_internal_execution(authorization)
        try:
            return ScenarioExecuteResponse.model_validate(
                await run_in_threadpool(execute_scenario,request.scenario_id,dict(request.input))
            )
        except (ValueError,TypeError) as error:
            raise HTTPException(422,detail={'code':'invalid_scenario_input','message':str(error)}) from error

    @app.post('/api/v1/public/execute',response_model=ExecuteResponse,tags=['public-execution'])
    async def public_execute_request(request:ExecuteRequest,response:Response):
        if request.domain not in PUBLIC_EXECUTION_DOMAINS or request.mode!='production' or request.explain:
            raise HTTPException(422,detail={'code':'unsupported_public_execution'})
        if 'research' in request.input:
            raise HTTPException(422,detail={'code':'invalid_input'})
        try:
            inputs=dict(request.input)
            if request.domain=='fengshui':
                inputs=await run_in_threadpool(compass_inputs,inputs)
            raw=await run_in_threadpool(execute,request.domain,inputs,
                                        request.variant,allow_research=False)
            if request.domain=='fengshui':
                raw={**raw,'result':await run_in_threadpool(compass_facts,raw['result'])}
            if request.domain=='yijing':
                # Same already-released verbatim fields as the public Liuyao
                # response, from its validated selector. Do not call the
                # research reading layer or select special-use texts.
                from .operations.liuyao_chart import _classical_reading
                try:
                    excerpts=await run_in_threadpool(
                        _classical_reading, raw['result']['original'],
                        raw['result']['change'], sorted(inputs.get('changing_lines', [])),
                        include_special_use=False)
                except RuntimeUnavailable:
                    # An explicit integrity refusal is never downgraded.
                    raise
                except (OSError, KeyError, ValueError, TypeError, AttributeError):
                    # The reviewed structure already executed successfully.
                    # Withhold optional excerpts on known I/O/shape errors,
                    # but keep the original structural response intact. Never
                    # include an exception/path or substitute unreviewed text.
                    raw={**raw,'result':{k:v for k,v in raw['result'].items()
                                         if k!='zhouyi_classic'},
                         'unresolved':[*raw['unresolved'],'本次未返回可核验原典；仅展示已计算的卦象结构。']}
                else:
                    raw={**raw,'result':{**raw['result'],'zhouyi_classic':excerpts}}
        except RuntimeUnavailable:raise
        except (ValueError,TypeError) as error:
            raise HTTPException(422,detail={'code':'invalid_input','message':str(error)}) from error
        # TJ-031.7: same post-success public boundary as the scenario
        # path (see public_scenario_request). Executions that never
        # reach calendar_for_zone (qimen/fengshui/yijing) carry no
        # input calendar and are out of this boundary's scope.
        if unverified_period_year(calendar_local_year(raw.get('input_calendar'))):
            raise HTTPException(422,detail={'code':UNVERIFIED_PERIOD_CODE,'message':UNVERIFIED_PERIOD_MESSAGE})
        result=response_for(raw)
        note=(raw.get('input_calendar') or {}).get('solar_term_precision_note')
        if note:result.warnings.append(note)
        response.headers['Cache-Control']='no-store'
        return ExecuteResponse.model_validate(project_execution(result.model_dump()))

    @app.post('/api/v1/execute',response_model=ExecuteResponse,tags=['execution'])
    async def execute_request(request:ExecuteRequest,
                              authorization: str | None = Header(default=None)):
        require_internal_execution(authorization)
        inputs=dict(request.input)
        # The API mode is authoritative; clients cannot bypass it with an engine-only flag.
        if 'research' in inputs:raise HTTPException(422,detail={'code':'invalid_input','message':'Use request.mode to select research, not input.research'})
        if request.domain=='fengshui' and request.mode=='research' and inputs.get('year') is not None:
            inputs['research']=True
        try:
            raw=await run_in_threadpool(execute,request.domain,inputs,request.variant,allow_research=request.mode=='research')
        except RuntimeUnavailable:raise
        except (ValueError,TypeError) as error:
            raise HTTPException(422,detail={'code':'invalid_input','message':str(error)}) from error
        result=response_for(raw)
        if request.explain:
            try:
                if raw.get('interpretation_contract', {}).get('ai_may_explain') is False:
                    raise ExplanationFailure('interpretation_not_authorized')
                selected_provider=app.state.provider if app.state.provider is not None else provider_from_environment()
                if selected_provider is None:raise ExplanationFailure('provider_not_configured')
                timeout=explanation_timeout if explanation_timeout is not None else timeout_from_environment()
                selected_prompt=os.environ.get('TIANJI_EXPLANATION_PROMPT_VERSION',DEFAULT_PROMPT)
                if request.mode=='production' and selected_prompt in ('explanation-prompt-v1','explanation-prompt-v3'):raise ExplanationFailure('prompt_not_production_eligible')
                service=ExplanationService(selected_provider,timeout=timeout,prompt_version=selected_prompt)
                result.explanation=ExplanationResponse.model_validate(await service.explain(copy.deepcopy(raw)))
                result.explanation_status='succeeded'
            except Exception as error:
                result.explanation_status='failed'
                result.explanation_error=error.code if isinstance(error,ExplanationFailure) else 'explanation_failed'
                result.warnings.append('解释暂不可用或未通过引用校验；确定性盘面、规则与证据仍正常返回。')
        return result

    return app

app=create_app()
